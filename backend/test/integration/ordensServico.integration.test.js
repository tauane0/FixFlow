const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { after, before, test } = require('node:test');
const {
    criarPoolTeste,
    confirmarSchemaDeTeste,
    iniciarServidorHttpTeste,
    pararServidorHttpTeste
} = require('./integrationConfig');

let pool;
let servidor;
let baseUrl;

before(async () => {
    pool = criarPoolTeste();
    await confirmarSchemaDeTeste(pool);
    await pool.query('SELECT chave FROM idempotencia_ordem LIMIT 0');
    servidor = await iniciarServidorHttpTeste();
    baseUrl = servidor.baseUrl;
});

after(async () => {
    try {
        await pararServidorHttpTeste(servidor?.processo);
    } finally {
        if (pool) await pool.end();
    }
});

async function criarFixture() {
    const token = crypto.randomUUID();
    const fixture = {
        token,
        chaves: [],
        idCliente: null,
        idEquipamento: null,
        descricao: `Integração OS ${token}`
    };

    try {
        const [cliente] = await pool.execute(
            'INSERT INTO clientes (nome, telefone, email) VALUES (?, ?, ?)',
            [`Cliente teste ${token}`, '11900000000', `cliente-${token}@example.test`]
        );
        fixture.idCliente = cliente.insertId;

        const [equipamento] = await pool.execute(
            `INSERT INTO equipamentos
                (id_cliente, tipo, marca, modelo, numero_serie, observacoes)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [fixture.idCliente, 'Notebook', 'Teste', 'Modelo integração', `SN-${token}`, 'Fixture automatizada']
        );
        fixture.idEquipamento = equipamento.insertId;
        return fixture;
    } catch (erro) {
        await limparFixture(fixture);
        throw erro;
    }
}

async function limparFixture(fixture) {
    if (!pool || !fixture) return;

    for (const chave of fixture.chaves || []) {
        await pool.execute('DELETE FROM idempotencia_ordem WHERE chave = ?', [chave]);
    }

    if (fixture.idEquipamento) {
        const [ordens] = await pool.execute(
            'SELECT id_os FROM ordens_servico WHERE id_equipamento = ? AND descricao_problema = ?',
            [fixture.idEquipamento, fixture.descricao]
        );
        for (const ordem of ordens) {
            await pool.execute('DELETE FROM historico_ordem WHERE id_os = ?', [ordem.id_os]);
            await pool.execute('DELETE FROM ordem_servico_servicos WHERE id_os = ?', [ordem.id_os]);
            await pool.execute('DELETE FROM ordens_servico WHERE id_os = ?', [ordem.id_os]);
        }
        await pool.execute('DELETE FROM equipamentos WHERE id_equipamento = ?', [fixture.idEquipamento]);
    }

    if (fixture.idCliente) {
        await pool.execute('DELETE FROM clientes WHERE id_cliente = ?', [fixture.idCliente]);
    }
}

function payloadOS(fixture, overrides = {}) {
    return {
        id_equipamento: fixture.idEquipamento,
        id_tecnico: null,
        descricao_problema: fixture.descricao,
        status: 'Aberta',
        valor_estimado: 0,
        ...overrides
    };
}

async function requisitarCadastro(fixture, chave, payload) {
    fixture.chaves.push(chave);
    const resposta = await fetch(`${baseUrl}/api/ordens-servico`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'Idempotency-Key': chave
        },
        body: JSON.stringify(payload)
    });
    return { status: resposta.status, body: await resposta.json() };
}

async function requisitarAtualizacao(idOs, payload) {
    const resposta = await fetch(`${baseUrl}/api/ordens-servico/${idOs}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
    });
    return { status: resposta.status, body: await resposta.json() };
}

async function verificarUmaOSComHistorico(fixture, idOs) {
    const [ordens] = await pool.execute(
        'SELECT id_os FROM ordens_servico WHERE id_equipamento = ? AND descricao_problema = ?',
        [fixture.idEquipamento, fixture.descricao]
    );
    const [historicos] = await pool.execute(
        'SELECT id_historico FROM historico_ordem WHERE id_os = ?',
        [idOs]
    );
    assert.equal(ordens.length, 1);
    assert.equal(ordens[0].id_os, idOs);
    assert.equal(historicos.length, 1);
}

test('POST cadastra OS e histórico inicial no banco de teste', async () => {
    const fixture = await criarFixture();
    try {
        const resultado = await requisitarCadastro(
            fixture,
            `integration-${fixture.token}`,
            payloadOS(fixture)
        );

        assert.equal(resultado.status, 201);
        assert.ok(resultado.body.id_os);
        const [[historico]] = await pool.execute(
            'SELECT status_anterior, status_novo, observacao FROM historico_ordem WHERE id_os = ?',
            [resultado.body.id_os]
        );
        assert.equal(historico.status_anterior, null);
        assert.equal(historico.status_novo, 'Aberta');
        assert.equal(historico.observacao, 'Ordem de serviço criada.');
        await verificarUmaOSComHistorico(fixture, resultado.body.id_os);
    } finally {
        await limparFixture(fixture);
    }
});

test('PUT atualiza OS e registra a transição de status no histórico', async () => {
    const fixture = await criarFixture();
    try {
        const criada = await requisitarCadastro(
            fixture,
            `integration-update-${fixture.token}`,
            payloadOS(fixture)
        );
        assert.equal(criada.status, 201);

        const atualizada = await requisitarAtualizacao(criada.body.id_os, {
            id_equipamento: fixture.idEquipamento,
            id_tecnico: null,
            descricao_problema: fixture.descricao,
            diagnostico: 'Diagnóstico de integração',
            solucao: null,
            status: 'Em diagnóstico',
            valor_estimado: 0,
            observacao: 'Transição verificada pela integração.'
        });

        assert.equal(
            atualizada.status,
            200,
            [
                `Resposta do PUT: ${JSON.stringify(atualizada.body)}`,
                `Saída do processo HTTP:\n${servidor.obterLogs() || '(stdout/stderr sem saída)'}`
            ].join('\n')
        );
        const [[ordem]] = await pool.execute(
            'SELECT status, diagnostico FROM ordens_servico WHERE id_os = ?',
            [criada.body.id_os]
        );
        assert.equal(ordem.status, 'Em diagnóstico');
        assert.equal(ordem.diagnostico, 'Diagnóstico de integração');

        const [historicos] = await pool.execute(
            `SELECT status_anterior, status_novo, observacao
             FROM historico_ordem WHERE id_os = ? ORDER BY id_historico`,
            [criada.body.id_os]
        );
        assert.equal(historicos.length, 2);
        assert.equal(historicos[1].status_anterior, 'Aberta');
        assert.equal(historicos[1].status_novo, 'Em diagnóstico');
        assert.equal(historicos[1].observacao, 'Transição verificada pela integração.');
    } finally {
        await limparFixture(fixture);
    }
});

test('repetição da mesma chave e payload recupera a OS sem duplicar histórico', async () => {
    const fixture = await criarFixture();
    try {
        const chave = `integration-replay-${fixture.token}`;
        const payload = payloadOS(fixture);
        const primeira = await requisitarCadastro(fixture, chave, payload);
        const repetida = await requisitarCadastro(fixture, chave, payload);

        assert.equal(primeira.status, 201);
        assert.equal(repetida.status, 201);
        assert.equal(repetida.body.id_os, primeira.body.id_os);
        await verificarUmaOSComHistorico(fixture, primeira.body.id_os);
    } finally {
        await limparFixture(fixture);
    }
});

test('mesma chave com payload diferente retorna HTTP 409 e mantém uma única OS', async () => {
    const fixture = await criarFixture();
    try {
        const chave = `integration-conflict-${fixture.token}`;
        const primeira = await requisitarCadastro(fixture, chave, payloadOS(fixture));
        const conflito = await requisitarCadastro(fixture, chave, payloadOS(fixture, {
            diagnostico: 'Payload diferente'
        }));

        assert.equal(primeira.status, 201);
        assert.equal(conflito.status, 409);
        await verificarUmaOSComHistorico(fixture, primeira.body.id_os);
    } finally {
        await limparFixture(fixture);
    }
});

test('duas requisições HTTP simultâneas com a mesma chave criam apenas uma OS e um histórico', async () => {
    const fixture = await criarFixture();
    try {
        const chave = `integration-concurrent-${fixture.token}`;
        const payload = payloadOS(fixture);
        const [primeira, segunda] = await Promise.all([
            requisitarCadastro(fixture, chave, payload),
            requisitarCadastro(fixture, chave, payload)
        ]);

        assert.equal(primeira.status, 201);
        assert.equal(segunda.status, 201);
        assert.equal(primeira.body.id_os, segunda.body.id_os);
        await verificarUmaOSComHistorico(fixture, primeira.body.id_os);
    } finally {
        await limparFixture(fixture);
    }
});
