const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const databasePath = require.resolve('../config/database');
const originalDatabase = require.cache[databasePath];
const definitions = [
    {
        nome: 'cliente',
        caminho: '../controllers/clientesController',
        funcao: 'atualizarCliente',
        tabela: 'clientes',
        coluna: 'id_cliente',
        body: { nome: 'Ana Souza', telefone: '71999990000', email: null },
        resposta: { mensagem: 'Cliente atualizado com sucesso!' },
        parametro: 'id'
    },
    {
        nome: 'técnico',
        caminho: '../controllers/tecnicosController',
        funcao: 'atualizarTecnico',
        tabela: 'tecnicos',
        coluna: 'id_tecnico',
        body: { nome: 'Bruno', especialidade: 'Redes', telefone: '71999990000', email: null, ativo: 1 },
        resposta: { mensagem: 'Técnico atualizado com sucesso!' },
        parametro: 'id'
    },
    {
        nome: 'serviço',
        caminho: '../controllers/servicosController',
        funcao: 'atualizarServico',
        tabela: 'servicos',
        coluna: 'id_servico',
        body: { nome: 'Limpeza', descricao: 'Limpeza técnica', preco_base: 80, ativo: 1 },
        resposta: { mensagem: 'Serviço atualizado com sucesso' },
        parametro: 'id'
    }
];

const caminhoEquipamentos = require.resolve('../controllers/equipamentosController');
const caminhosControllers = [
    ...definitions.map(item => require.resolve(item.caminho)),
    caminhoEquipamentos
];
const originaisControllers = new Map(caminhosControllers.map(caminho => [caminho, require.cache[caminho]]));
let consultas = [];
let handlerConsulta;

require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: {
        async query(sql, parametros) {
            consultas.push({ sql: sql.trim().replace(/\s+/g, ' '), parametros });
            return handlerConsulta(sql, parametros);
        }
    }
};

for (const caminho of caminhosControllers) require(caminho);
const controllers = definitions.map(item => ({
    ...item,
    executar: require(item.caminho)[item.funcao]
}));
const atualizarEquipamento = require(caminhoEquipamentos).atualizarEquipamento;

after(() => {
    for (const caminho of caminhosControllers) {
        delete require.cache[caminho];
        const original = originaisControllers.get(caminho);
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

async function atualizar(controller) {
    consultas = [];
    const res = criarResposta();
    await controller.executar({
        params: { [controller.parametro]: '42' },
        body: controller.body
    }, res);
    return res;
}

async function atualizarEquipamentoCom(handler) {
    consultas = [];
    handlerConsulta = handler;
    const res = criarResposta();
    await atualizarEquipamento({
        params: { id: '42' },
        body: {
            id_cliente: 7,
            tipo: 'Notebook',
            marca: 'Marca',
            modelo: 'Modelo',
            numero_serie: null,
            observacoes: null
        }
    }, res);
    return res;
}

test('PUT de equipamento sem alterações retorna sucesso se o registro existe', async () => {
    let buscasEquipamento = 0;
    const res = await atualizarEquipamentoCom(async sql => {
        if (sql.includes('FROM equipamentos WHERE id_equipamento = ?')) {
            buscasEquipamento += 1;
            return [[{ id_equipamento: 42 }], []];
        }
        if (sql.includes('FROM clientes WHERE id_cliente = ?')) return [[{ id_cliente: 7 }], []];
        if (sql.startsWith('UPDATE equipamentos')) return [{ affectedRows: 0 }, []];
        throw new Error(`Consulta inesperada: ${sql}`);
    });

    assert.equal(res.statusCode, 200);
    assert.equal(buscasEquipamento, 2);
});

test('PUT de equipamento retorna 404 se o registro for removido antes da atualização', async () => {
    let buscasEquipamento = 0;
    const res = await atualizarEquipamentoCom(async sql => {
        if (sql.includes('FROM equipamentos WHERE id_equipamento = ?')) {
            buscasEquipamento += 1;
            return buscasEquipamento === 1 ? [[{ id_equipamento: 42 }], []] : [[], []];
        }
        if (sql.includes('FROM clientes WHERE id_cliente = ?')) return [[{ id_cliente: 7 }], []];
        if (sql.startsWith('UPDATE equipamentos')) return [{ affectedRows: 0 }, []];
        throw new Error(`Consulta inesperada: ${sql}`);
    });

    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.body, { mensagem: 'Equipamento não encontrado' });
});

for (const controller of controllers) {
    test(`PUT de ${controller.nome} com alteração efetiva mantém HTTP 200`, async () => {
        handlerConsulta = async () => [{ affectedRows: 1 }, []];
        const res = await atualizar(controller);

        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.body, controller.resposta);
        assert.equal(consultas.length, 1);
        assert.match(consultas[0].sql, /^UPDATE /);
        assert.match(consultas[0].sql, /\?/);
        assert.ok(consultas[0].parametros.includes('42'));
    });

    test(`PUT de ${controller.nome} sem mudanças retorna sucesso se o registro existe`, async () => {
        handlerConsulta = async sql => {
            if (sql.trim().startsWith('UPDATE ')) return [{ affectedRows: 0 }, []];
            return [[{ [controller.coluna]: 42 }], []];
        };
        const res = await atualizar(controller);

        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.body, controller.resposta);
        assert.equal(consultas.length, 2);
        assert.match(consultas[1].sql, new RegExp(`^SELECT ${controller.coluna} FROM ${controller.tabela} WHERE ${controller.coluna} = \\?$`));
        assert.deepEqual(consultas[1].parametros, ['42']);
    });

    test(`PUT de ${controller.nome} inexistente retorna HTTP 404`, async () => {
        handlerConsulta = async sql => sql.trim().startsWith('UPDATE ')
            ? [{ affectedRows: 0 }, []]
            : [[], []];
        const res = await atualizar(controller);

        assert.equal(res.statusCode, 404);
        assert.equal(consultas.length, 2);
        assert.deepEqual(consultas[1].parametros, ['42']);
    });

    test(`PUT de ${controller.nome} com erro inesperado do banco retorna HTTP 500`, async () => {
        handlerConsulta = async () => {
            const erro = new Error('internal database detail');
            erro.code = 'ER_TEST_FAILURE';
            throw erro;
        };
        const logOriginal = console.error;
        console.error = () => {};
        let res;
        try { res = await atualizar(controller); } finally { console.error = logOriginal; }

        assert.equal(res.statusCode, 500);
        assert.equal(JSON.stringify(res.body).includes('internal database detail'), false);
        assert.equal(consultas.length, 1);
    });
}
