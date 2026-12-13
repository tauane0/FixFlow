const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { setTimeout: aguardar } = require('node:timers/promises');

function exigirVariavel(nome) {
    const valor = process.env[nome];
    if (typeof valor !== 'string' || valor.length === 0) {
        throw new Error(`Testes de integração bloqueados: configure explicitamente ${nome}.`);
    }
    return valor;
}

if (process.env.FIXFLOW_INTEGRATION !== '1') {
    throw new Error('Testes de integração bloqueados: defina FIXFLOW_INTEGRATION=1 explicitamente.');
}

const configuracao = {
    host: exigirVariavel('FIXFLOW_TEST_DB_HOST'),
    port: exigirVariavel('FIXFLOW_TEST_DB_PORT'),
    database: exigirVariavel('FIXFLOW_TEST_DB_NAME'),
    user: exigirVariavel('FIXFLOW_TEST_DB_USER'),
    password: exigirVariavel('FIXFLOW_TEST_DB_PASSWORD')
};

if (configuracao.host !== '127.0.0.1') {
    throw new Error('Testes de integração bloqueados: FIXFLOW_TEST_DB_HOST deve ser 127.0.0.1.');
}
if (configuracao.port !== '3307') {
    throw new Error('Testes de integração bloqueados: FIXFLOW_TEST_DB_PORT deve ser 3307.');
}
if (configuracao.database !== 'system_training_test') {
    throw new Error('Testes de integração bloqueados: FIXFLOW_TEST_DB_NAME deve ser system_training_test.');
}
if (/^(root|fixflow_api)$/i.test(configuracao.user)) {
    throw new Error('Testes de integração bloqueados: use uma conta exclusiva e restrita ao schema de teste.');
}

const mapeamentoDb = {
    DB_HOST: configuracao.host,
    DB_PORT: configuracao.port,
    DB_NAME: configuracao.database,
    DB_USER: configuracao.user,
    DB_PASSWORD: configuracao.password
};

for (const [nome, valor] of Object.entries(mapeamentoDb)) {
    const herdado = process.env[nome];
    if (herdado !== undefined && herdado !== valor) {
        throw new Error(`Testes de integração bloqueados: ${nome} existente conflita com a configuração explícita de teste.`);
    }
}

// Define todos os DB_* antes de qualquer import de controller ou database.js.
Object.assign(process.env, mapeamentoDb);

const mysql = require('mysql2/promise');

function criarPoolTeste() {
    return mysql.createPool({
        ...configuracao,
        port: Number(configuracao.port),
        waitForConnections: true,
        connectionLimit: 5,
        queueLimit: 0
    });
}

async function confirmarSchemaDeTeste(pool) {
    const [[resultado]] = await pool.query('SELECT DATABASE() AS banco');
    if (resultado?.banco !== 'system_training_test') {
        throw new Error('Conexão de integração recusada: o schema ativo não é system_training_test.');
    }

    const [grants] = await pool.query('SHOW GRANTS');
    let grantNoSchemaTeste = false;
    for (const linha of grants) {
        const grant = String(Object.values(linha)[0] || '')
            .toLowerCase()
            .replaceAll('`', '')
            .replace(/\s+/g, ' ');
        const correspondencia = grant.match(/\bon\s+([^\s]+)/);
        if (!correspondencia) {
            throw new Error('Conta de integração recusada: não foi possível validar o escopo dos privilégios.');
        }

        const escopo = correspondencia[1].replace(/;$/, '');
        if (escopo === '*.*') {
            if (!grant.startsWith('grant usage ')) {
                throw new Error('Conta de integração recusada: há privilégios globais fora do schema de teste.');
            }
            continue;
        }
        if (escopo !== 'system_training_test.*') {
            throw new Error('Conta de integração recusada: há privilégios em outro schema.');
        }
        grantNoSchemaTeste = true;
    }

    if (!grantNoSchemaTeste) {
        throw new Error('Conta de integração recusada: conceda os privilégios necessários somente em system_training_test.*.');
    }
}

async function obterPortaLocalLivre() {
    const servidor = net.createServer();
    await new Promise((resolve, reject) => {
        servidor.once('error', reject);
        servidor.listen(0, '127.0.0.1', resolve);
    });
    const porta = servidor.address().port;
    await new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve()));
    return porta;
}

async function iniciarServidorHttpTeste() {
    const porta = await obterPortaLocalLivre();
    const diretorioBackend = path.resolve(__dirname, '../..');
    const ambienteFilho = {
        ...process.env,
        ...mapeamentoDb,
        PORT: String(porta),
        FIXFLOW_INTEGRATION: '1'
    };
    const processo = spawn(process.execPath, ['server.js'], {
        cwd: diretorioBackend,
        env: ambienteFilho,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
    });
    let erroProcesso;
    let saidaStdout = '';
    let saidaStderr = '';
    processo.on('error', erro => {
        erroProcesso = erro;
    });
    processo.stdout?.on('data', dados => {
        saidaStdout = `${saidaStdout}${dados}`.slice(-4000);
    });
    processo.stderr?.on('data', dados => {
        saidaStderr = `${saidaStderr}${dados}`.slice(-4000);
    });

    function detalhesProcesso() {
        return [
            erroProcesso ? `Erro ao iniciar o processo: ${erroProcesso.message}` : '',
            saidaStderr.trim() ? `stderr: ${saidaStderr.trim()}` : '',
            saidaStdout.trim() ? `stdout: ${saidaStdout.trim()}` : ''
        ].filter(Boolean).join('\n');
    }

    const baseUrl = `http://127.0.0.1:${porta}`;
    const limite = Date.now() + 10000;
    let ultimoProblema = 'nenhuma resposta HTTP de sucesso';

    while (Date.now() < limite) {
        if (erroProcesso) {
            throw new Error(`Falha ao iniciar o servidor HTTP de teste: ${erroProcesso.message}`);
        }
        if (processo.exitCode !== null) {
            throw new Error([
                `Servidor de teste encerrou antes de ficar pronto (código ${processo.exitCode}, sinal ${processo.signalCode || 'nenhum'}).`,
                detalhesProcesso()
            ].filter(Boolean).join('\n'));
        }
        try {
            const resposta = await fetch(`${baseUrl}/api/status`);
            await resposta.arrayBuffer();
            if (resposta.ok) {
                return {
                    processo,
                    baseUrl,
                    obterLogs: detalhesProcesso
                };
            }
            ultimoProblema = `endpoint /api/status respondeu HTTP ${resposta.status}`;
        } catch (erro) {
            ultimoProblema = `aguardando /api/status: ${erro.message}`;
        }
        await aguardar(100);
    }

    const erroTimeout = new Error([
        `Servidor HTTP de teste não iniciou dentro de 10 segundos (${ultimoProblema}).`,
        detalhesProcesso()
    ].filter(Boolean).join('\n'));
    try {
        await pararServidorHttpTeste(processo);
    } catch (erroEncerramento) {
        throw new Error(`${erroTimeout.message}\nFalha ao confirmar encerramento do processo filho: ${erroEncerramento.message}`, {
            cause: erroTimeout
        });
    }
    throw erroTimeout;
}

function aguardarSaida(processo, timeoutMs) {
    if (processo.exitCode !== null || processo.signalCode !== null) {
        return Promise.resolve({ code: processo.exitCode, signal: processo.signalCode });
    }

    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            limpar();
            reject(new Error(`o processo ${processo.pid} não encerrou em ${timeoutMs} ms`));
        }, timeoutMs);
        const aoSair = (code, signal) => {
            limpar();
            resolve({ code, signal });
        };
        const aoFalhar = erro => {
            limpar();
            reject(new Error(`erro aguardando saída do processo ${processo.pid}: ${erro.message}`, { cause: erro }));
        };
        const limpar = () => {
            clearTimeout(timer);
            processo.removeListener('exit', aoSair);
            processo.removeListener('error', aoFalhar);
        };

        processo.once('exit', aoSair);
        processo.once('error', aoFalhar);
    });
}

async function pararServidorHttpTeste(processo) {
    if (!processo || processo.exitCode !== null || processo.signalCode !== null) return;

    if (!processo.kill()) {
        try {
            await aguardarSaida(processo, 5000);
            return;
        } catch (erro) {
            throw new Error(`Não foi possível solicitar o encerramento do servidor de teste: ${erro.message}`, { cause: erro });
        }
    }

    try {
        await aguardarSaida(processo, 5000);
    } catch (erroInicial) {
        try {
            processo.kill('SIGKILL');
            await aguardarSaida(processo, 5000);
        } catch (erroFinal) {
            throw new Error(
                `Servidor de teste não encerrou após os sinais de término (PID ${processo.pid}). ` +
                `Primeira espera: ${erroInicial.message}. Última tentativa: ${erroFinal.message}`,
                { cause: erroFinal }
            );
        }
    }
}

module.exports = {
    configuracao: { ...configuracao, password: undefined },
    criarPoolTeste,
    confirmarSchemaDeTeste,
    iniciarServidorHttpTeste,
    pararServidorHttpTeste
};
