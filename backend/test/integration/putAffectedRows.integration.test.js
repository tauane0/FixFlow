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

async function solicitarPut(caminho, id, body) {
    const resposta = await fetch(`${baseUrl}${caminho}/${id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });
    return { status: resposta.status, body: await resposta.json() };
}

async function obterIdInexistente(tabela, coluna) {
    for (let id = 2147483647; id > 2147483600; id -= 1) {
        const [linhas] = await pool.query(
            `SELECT ${coluna} FROM ${tabela} WHERE ${coluna} = ?`,
            [id]
        );
        if (linhas.length === 0) return id;
    }
    throw new Error(`Não foi possível selecionar ID inexistente para ${tabela} no schema de teste.`);
}

test('PUT de clientes diferencia atualização efetiva, sem alterações e ID inexistente', async () => {
    const token = crypto.randomUUID();
    const [insert] = await pool.execute(
        'INSERT INTO clientes (nome, telefone, email) VALUES (?, ?, ?)',
        [`Cliente ${token}`, '11900000001', `cliente-${token}@example.test`]
    );
    const id = insert.insertId;
    const corpoAtualizado = {
        nome: `Cliente atualizado ${token}`,
        telefone: '11900000002',
        email: `cliente-atualizado-${token}@example.test`
    };

    try {
        const efetivo = await solicitarPut('/api/clientes', id, corpoAtualizado);
        const semAlteracao = await solicitarPut('/api/clientes', id, corpoAtualizado);
        const inexistente = await solicitarPut(
            '/api/clientes',
            await obterIdInexistente('clientes', 'id_cliente'),
            corpoAtualizado
        );

        assert.equal(efetivo.status, 200);
        assert.equal(semAlteracao.status, 200);
        assert.equal(inexistente.status, 404);
    } finally {
        await pool.execute('DELETE FROM clientes WHERE id_cliente = ?', [id]);
    }
});

test('PUT de técnicos diferencia atualização efetiva, sem alterações e ID inexistente', async () => {
    const token = crypto.randomUUID();
    const [insert] = await pool.execute(
        'INSERT INTO tecnicos (nome, especialidade, telefone, email, ativo) VALUES (?, ?, ?, ?, ?)',
        [`Técnico ${token}`, 'Suporte', '11900000003', `tecnico-${token}@example.test`, 1]
    );
    const id = insert.insertId;
    const corpoAtualizado = {
        nome: `Técnico atualizado ${token}`,
        especialidade: 'Hardware',
        telefone: '11900000004',
        email: `tecnico-atualizado-${token}@example.test`,
        ativo: 1
    };

    try {
        const efetivo = await solicitarPut('/api/tecnicos', id, corpoAtualizado);
        const semAlteracao = await solicitarPut('/api/tecnicos', id, corpoAtualizado);
        const inexistente = await solicitarPut(
            '/api/tecnicos',
            await obterIdInexistente('tecnicos', 'id_tecnico'),
            corpoAtualizado
        );

        assert.equal(efetivo.status, 200);
        assert.equal(semAlteracao.status, 200);
        assert.equal(inexistente.status, 404);
    } finally {
        await pool.execute('DELETE FROM tecnicos WHERE id_tecnico = ?', [id]);
    }
});

test('PUT de serviços diferencia atualização efetiva, sem alterações e ID inexistente', async () => {
    const token = crypto.randomUUID();
    const [insert] = await pool.execute(
        'INSERT INTO servicos (nome, descricao, preco_base, ativo) VALUES (?, ?, ?, ?)',
        [`Serviço ${token}`, 'Fixture de integração', 12.50, 1]
    );
    const id = insert.insertId;
    const corpoAtualizado = {
        nome: `Serviço atualizado ${token}`,
        descricao: 'Fixture atualizada',
        preco_base: 18.75,
        ativo: 1
    };

    try {
        const efetivo = await solicitarPut('/api/servicos', id, corpoAtualizado);
        const semAlteracao = await solicitarPut('/api/servicos', id, corpoAtualizado);
        const inexistente = await solicitarPut(
            '/api/servicos',
            await obterIdInexistente('servicos', 'id_servico'),
            corpoAtualizado
        );

        assert.equal(efetivo.status, 200);
        assert.equal(semAlteracao.status, 200);
        assert.equal(inexistente.status, 404);
    } finally {
        await pool.execute('DELETE FROM servicos WHERE id_servico = ?', [id]);
    }
});
