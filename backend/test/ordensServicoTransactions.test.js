const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const databasePath = require.resolve('../config/database');
const controllerPath = require.resolve('../controllers/ordensServicoController');
const originalDatabaseModule = require.cache[databasePath];

let conexaoMock;
const databaseMock = {
    async getConnection() {
        return conexaoMock;
    },
    async query() {
        throw new Error('O pool não deve ser consultado diretamente neste teste.');
    }
};

require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: databaseMock
};

const {
    cadastrarOrdemServico,
    atualizarOrdemServico,
    cancelarOrdemServico
} = require('../controllers/ordensServicoController');

after(() => {
    delete require.cache[controllerPath];
    if (originalDatabaseModule) {
        require.cache[databasePath] = originalDatabaseModule;
    } else {
        delete require.cache[databasePath];
    }
});

const acoes = [
    {
        nome: 'cadastro',
        executar: async () => {
            const response = criarResposta();
            await cadastrarOrdemServico({
                headers: { 'idempotency-key': 'transaction-cadastro-test-key' },
                body: {
                    id_equipamento: 7,
                    id_tecnico: null,
                    descricao_problema: 'Não inicia',
                    status: 'Aberta'
                }
            }, response);
            return response;
        }
    },
    {
        nome: 'atualização',
        executar: async () => {
            const response = criarResposta();
            await atualizarOrdemServico({
                params: { id: '14' },
                body: {
                    id_equipamento: 7,
                    id_tecnico: null,
                    descricao_problema: 'Não inicia',
                    status: 'Em diagnóstico',
                    valor_estimado: 100
                }
            }, response);
            return response;
        }
    },
    {
        nome: 'cancelamento',
        executar: async () => {
            const response = criarResposta();
            await cancelarOrdemServico({
                params: { id: '14' },
                body: { motivo: 'Cliente desistiu do reparo' }
            }, response);
            return response;
        }
    }
];

function criarResposta() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

function configurarConexao({ falharEm, falharRollback = false } = {}) {
    const eventos = [];
    let chamadasRelease = 0;
    let chamadasDestroy = 0;

    conexaoMock = {
        async beginTransaction() {
            eventos.push('begin');
        },
        async query(sql) {
            const consulta = sql.trim().replace(/\s+/g, ' ');

            if (consulta.startsWith('INSERT INTO idempotencia_ordem')) {
                eventos.push('reserve-idempotency-key');
                return [{ affectedRows: 1 }, []];
            }
            if (consulta.startsWith('SELECT id_equipamento FROM equipamentos')) {
                eventos.push('select-equipamento');
                return [[{ id_equipamento: 7 }], []];
            }
            if (consulta.startsWith('SELECT status FROM ordens_servico')) {
                eventos.push('select-os-for-update');
                return [[{ status: 'Aberta' }], []];
            }
            if (consulta.startsWith('SELECT id_os, id_tecnico, status FROM ordens_servico')) {
                eventos.push('select-os-for-update');
                return [[{ id_os: 14, id_tecnico: null, status: 'Aberta' }], []];
            }
            if (consulta.startsWith('INSERT INTO ordens_servico')) {
                eventos.push('insert-os');
                return [{ insertId: 31 }, []];
            }
            if (consulta.startsWith('UPDATE ordens_servico')) {
                eventos.push('update-os');
                return [{ affectedRows: 1 }, []];
            }
            if (consulta.startsWith('INSERT INTO historico_ordem')) {
                eventos.push('insert-historico');
                if (falharEm === 'historico') throw new Error('Falha simulada ao inserir histórico');
                return [{ insertId: 51 }, []];
            }

            if (consulta.startsWith('UPDATE idempotencia_ordem')) {
                eventos.push('update-idempotency-order');
                return [{ affectedRows: 1 }, []];
            }

            throw new Error(`Consulta inesperada no mock: ${consulta}`);
        },
        async commit() {
            eventos.push('commit');
            if (falharEm === 'commit') throw new Error('Resultado simulado de COMMIT incerto');
        },
        async rollback() {
            eventos.push('rollback');
            if (falharRollback) throw new Error('Falha simulada no ROLLBACK');
        },
        release() {
            chamadasRelease += 1;
            eventos.push('release');
        },
        destroy() {
            chamadasDestroy += 1;
            eventos.push('destroy');
        }
    };

    return {
        eventos,
        contarFinalizacoes: () => ({ chamadasRelease, chamadasDestroy })
    };
}

async function executarSemLog(config, acao) {
    const conexaoConfigurada = configurarConexao(config);
    const consoleError = console.error;
    let response;
    try {
        console.error = () => {};
        response = await acao.executar();
    } finally {
        console.error = consoleError;
    }
    return { ...conexaoConfigurada, response };
}

for (const acao of acoes) {
    test(`${acao.nome}: ROLLBACK bem-sucedido libera a conexão`, async () => {
        const result = await executarSemLog({ falharEm: 'historico' }, acao);

        assert.equal(result.response.statusCode, 500);
        assert.ok(result.eventos.includes('rollback'));
        assert.deepEqual(result.contarFinalizacoes(), {
            chamadasRelease: 1,
            chamadasDestroy: 0
        });
    });

    test(`${acao.nome}: falha no ROLLBACK descarta, sem liberar, e responde controladamente`, async () => {
        const result = await executarSemLog(
            { falharEm: 'historico', falharRollback: true },
            acao
        );

        assert.equal(result.response.statusCode, 500);
        assert.ok(result.eventos.includes('rollback'));
        assert.deepEqual(result.contarFinalizacoes(), {
            chamadasRelease: 0,
            chamadasDestroy: 1
        });
    });

    test(`${acao.nome}: COMMIT incerto descarta a conexão sem tentar ROLLBACK`, async () => {
        const result = await executarSemLog({ falharEm: 'commit' }, acao);

        assert.equal(result.response.statusCode, 500);
        assert.ok(result.eventos.includes('commit'));
        assert.equal(result.eventos.includes('rollback'), false);
        assert.deepEqual(result.contarFinalizacoes(), {
            chamadasRelease: 0,
            chamadasDestroy: 1
        });
    });
}
