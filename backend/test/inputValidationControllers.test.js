const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const databasePath = require.resolve('../config/database');
const modulePaths = [
    '../controllers/clientesController',
    '../controllers/tecnicosController',
    '../controllers/equipamentosController',
    '../controllers/servicosController',
    '../controllers/ordensServicoController'
].map(caminho => require.resolve(caminho));
const originalDatabase = require.cache[databasePath];
const originalModules = new Map(modulePaths.map(caminho => [caminho, require.cache[caminho]]));
let consultas = 0;
let conexoes = 0;

require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: {
        async query() { consultas += 1; throw new Error('O banco mock não deveria ser consultado'); },
        async getConnection() { conexoes += 1; throw new Error('A conexão mock não deveria ser aberta'); }
    }
};

const clientes = require('../controllers/clientesController');
const tecnicos = require('../controllers/tecnicosController');
const equipamentos = require('../controllers/equipamentosController');
const servicos = require('../controllers/servicosController');
const ordens = require('../controllers/ordensServicoController');

after(() => {
    for (const caminho of modulePaths) {
        delete require.cache[caminho];
        const original = originalModules.get(caminho);
        if (original) require.cache[caminho] = original;
    }
    if (originalDatabase) require.cache[databasePath] = originalDatabase;
    else delete require.cache[databasePath];
});

function criarResposta() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

const casos = [
    {
        nome: 'cliente rejeita nome não textual',
        executar: res => clientes.cadastrarCliente({ body: { nome: {}, telefone: '5551234' } }, res)
    },
    {
        nome: 'cliente rejeita nome acima do limite do schema',
        executar: res => clientes.cadastrarCliente({ body: { nome: 'a'.repeat(121), telefone: '5551234' } }, res)
    },
    {
        nome: 'cliente rejeita e-mail inválido',
        executar: res => clientes.cadastrarCliente({
            body: { nome: 'Ana', telefone: '5551234', email: 'email-invalido' }
        }, res)
    },
    {
        nome: 'técnico rejeita especialidade em branco',
        executar: res => tecnicos.cadastrarTecnico({ body: { nome: 'Ana', especialidade: '  ', telefone: '5551234' } }, res)
    },
    {
        nome: 'técnico rejeita especialidade acima do limite do schema',
        executar: res => tecnicos.cadastrarTecnico({ body: {
            nome: 'Ana', especialidade: 'a'.repeat(101), telefone: '5551234'
        } }, res)
    },
    {
        nome: 'técnico rejeita e-mail inválido',
        executar: res => tecnicos.cadastrarTecnico({
            body: { nome: 'Ana', especialidade: 'Redes', telefone: '5551234', email: 'email-invalido' }
        }, res)
    },
    {
        nome: 'técnico rejeita flag ativo fora de 0/1',
        executar: res => tecnicos.atualizarTecnico({
            params: { id: '1' },
            body: { nome: 'Ana', especialidade: 'Redes', telefone: '5551234', ativo: 2 }
        }, res)
    },
    {
        nome: 'equipamento rejeita tipo não textual',
        executar: res => equipamentos.cadastrarEquipamento({ body: {
            id_cliente: 1, tipo: [], marca: 'Marca', modelo: 'Modelo'
        } }, res)
    },
    {
        nome: 'equipamento rejeita tipo acima do limite do schema',
        executar: res => equipamentos.cadastrarEquipamento({ body: {
            id_cliente: 1, tipo: 'a'.repeat(81), marca: 'Marca', modelo: 'Modelo'
        } }, res)
    },
    {
        nome: 'serviço rejeita nome não textual',
        executar: res => servicos.cadastrarServico({ body: { nome: { valor: 'x' }, preco_base: 0 } }, res)
    },
    {
        nome: 'serviço rejeita nome acima do limite do schema',
        executar: res => servicos.cadastrarServico({ body: { nome: 'a'.repeat(121), preco_base: 0 } }, res)
    },
    {
        nome: 'serviço rejeita flag ativo fora de 0/1',
        executar: res => servicos.cadastrarServico({ body: { nome: 'Limpeza', preco_base: 0, ativo: 2 } }, res)
    },
    {
        nome: 'serviço rejeita preço acima da precisão do schema',
        executar: res => servicos.cadastrarServico({ body: { nome: 'Limpeza', preco_base: 100000000 } }, res)
    },
    {
        nome: 'OS rejeita ID de equipamento booleano',
        executar: res => ordens.cadastrarOrdemServico({
            headers: { 'idempotency-key': 'invalid-input-test-key' },
            body: { id_equipamento: true, descricao_problema: 'Não inicia' }
        }, res)
    },
    {
        nome: 'OS rejeita valor estimado em branco',
        executar: res => ordens.cadastrarOrdemServico({
            headers: { 'idempotency-key': 'invalid-input-test-key-2' },
            body: { id_equipamento: 7, descricao_problema: 'Não inicia', valor_estimado: ' ' }
        }, res)
    },
    {
        nome: 'OS rejeita descrição acima do limite TEXT do schema',
        executar: res => ordens.cadastrarOrdemServico({
            headers: { 'idempotency-key': 'invalid-input-test-key-3' },
            body: { id_equipamento: 7, descricao_problema: 'a'.repeat(65536) }
        }, res)
    },
    {
        nome: 'OS rejeita valor acima da precisão DECIMAL do schema',
        executar: res => ordens.cadastrarOrdemServico({
            headers: { 'idempotency-key': 'invalid-input-test-key-4' },
            body: { id_equipamento: 7, descricao_problema: 'Não inicia', valor_estimado: 100000000 }
        }, res)
    }
];

for (const caso of casos) {
    test(`${caso.nome} com HTTP 400 antes do acesso ao banco`, async () => {
        consultas = 0;
        conexoes = 0;
        const res = criarResposta();
        await caso.executar(res);
        assert.equal(res.statusCode, 400);
        assert.equal(consultas, 0);
        assert.equal(conexoes, 0);
    });
}
