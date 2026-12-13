const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const databasePath = require.resolve('../config/database');
const controllerPath = require.resolve('../controllers/clientesController');
const originalDatabaseModule = require.cache[databasePath];

let queryHandler;
const consultas = [];

const databaseMock = {
    async query(sql, parametros) {
        consultas.push({ sql: sql.trim().replace(/\s+/g, ' '), parametros });
        return queryHandler(sql, parametros);
    }
};

require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: databaseMock
};

const { cadastrarCliente, atualizarCliente } = require('../controllers/clientesController');

after(() => {
    delete require.cache[controllerPath];
    if (originalDatabaseModule) {
        require.cache[databasePath] = originalDatabaseModule;
    } else {
        delete require.cache[databasePath];
    }
});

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

async function cadastrar(body) {
    consultas.length = 0;
    const response = criarResposta();
    await cadastrarCliente({ body }, response);
    return response;
}

async function atualizar(id, body) {
    consultas.length = 0;
    const response = criarResposta();
    await atualizarCliente({ params: { id }, body }, response);
    return response;
}

test('cadastro válido insere cliente e responde HTTP 201', async () => {
    queryHandler = async () => [{ insertId: 27 }, []];

    const response = await cadastrar({
        nome: 'Ana Souza',
        telefone: '71999990000',
        email: 'ana@example.com'
    });

    assert.equal(response.statusCode, 201);
    assert.deepEqual(response.body, {
        mensagem: 'Cliente cadastrado com sucesso!',
        id_cliente: 27
    });
    assert.deepEqual(consultas, [{
        sql: 'INSERT INTO clientes (nome, telefone, email) VALUES (?, ?, ?)',
        parametros: ['Ana Souza', '71999990000', 'ana@example.com']
    }]);
});

test('email duplicado responde HTTP 409 com mensagem clara', async () => {
    queryHandler = async () => {
        const erro = new Error('unique constraint detail');
        erro.code = 'ER_DUP_ENTRY';
        throw erro;
    };

    const response = await cadastrar({
        nome: 'Ana Souza',
        telefone: '71999990000',
        email: 'ana@example.com'
    });

    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body, {
        erro: 'Este e-mail já está cadastrado.'
    });
    assert.equal(consultas.length, 1);
    assert.deepEqual(consultas[0].parametros, [
        'Ana Souza',
        '71999990000',
        'ana@example.com'
    ]);
});

test('outro erro de banco permanece HTTP 500 e não é convertido em conflito', async () => {
    queryHandler = async () => {
        const erro = new Error('database internal detail');
        erro.code = 'ER_BAD_DB_ERROR';
        throw erro;
    };

    const consoleError = console.error;
    let response;
    try {
        console.error = () => {};
        response = await cadastrar({
            nome: 'Ana Souza',
            telefone: '71999990000',
            email: 'ana@example.com'
        });
    } finally {
        console.error = consoleError;
    }

    assert.equal(response.statusCode, 500);
    assert.deepEqual(response.body, {
        erro: 'Erro interno ao cadastrar cliente'
    });
    assert.notEqual(response.statusCode, 409);
    assert.equal(JSON.stringify(response.body).includes('database internal detail'), false);
    assert.equal(consultas.length, 1);
});

test('email duplicado na atualizacao responde HTTP 409', async () => {
    queryHandler = async () => {
        const erro = new Error('unique constraint detail');
        erro.code = 'ER_DUP_ENTRY';
        throw erro;
    };

    const consoleError = console.error;
    let response;
    try {
        console.error = () => {};
        response = await atualizar('8', {
            nome: 'Ana Souza',
            telefone: '71999990000',
            email: 'ana@example.com'
        });
    } finally {
        console.error = consoleError;
    }

    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body, {
        erro: 'Este email ja esta cadastrado por outro cliente.'
    });
    assert.equal(consultas.length, 1);
    assert.match(consultas[0].sql, /^UPDATE clientes/);
});
