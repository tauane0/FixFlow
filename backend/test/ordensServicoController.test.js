const assert = require('node:assert/strict');
const path = require('node:path');
const { after, test } = require('node:test');

const databasePath = require.resolve('../config/database');
const controllerPath = require.resolve('../controllers/ordensServicoController');
const originalDatabaseModule = require.cache[databasePath];

let connection;
let connectionRequests = 0;

const databaseMock = {
    getConnection: async () => {
        connectionRequests += 1;
        return connection;
    },
    query: async () => {
        throw new Error('A consulta direta ao pool não deveria ser usada neste teste.');
    }
};

require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: databaseMock
};

const {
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

function configurarConexao({
    statusAtual = 'Aberta',
    osExiste = true,
    falharEm,
    dataConclusaoOriginal = new Date('2026-01-15T10:30:00.000Z')
} = {}) {
    const eventos = [];
    const consultas = [];
    const parametrosUpdate = [];
    const parametrosHistorico = [];

    connection = {
        async beginTransaction() {
            eventos.push('begin');
        },
        async query(sql, parametros) {
            const consulta = sql.trim().replace(/\s+/g, ' ');
            consultas.push(consulta);

            if (consulta.startsWith('SELECT status FROM ordens_servico')) {
                eventos.push('select-os-for-update');
                return [osExiste ? [{ status: statusAtual }] : [], []];
            }

            if (consulta.startsWith('SELECT data_conclusao FROM ordens_servico')) {
                eventos.push('select-data-conclusao');
                return [[{ data_conclusao: dataConclusaoOriginal }], []];
            }

            if (consulta.startsWith('SELECT id_equipamento FROM equipamentos')) {
                eventos.push('select-equipamento');
                return [[{ id_equipamento: 7 }], []];
            }

            if (consulta.startsWith('SELECT id_tecnico FROM tecnicos')) {
                eventos.push('select-tecnico');
                return [[{ id_tecnico: 3 }], []];
            }

            if (consulta.startsWith('UPDATE ordens_servico')) {
                eventos.push('update-os');
                parametrosUpdate.push(parametros);
                if (falharEm === 'update') throw new Error('Falha simulada no UPDATE');
                return [{ affectedRows: 1 }, []];
            }

            if (consulta.startsWith('INSERT INTO historico_ordem')) {
                eventos.push('insert-historico');
                parametrosHistorico.push(parametros);
                if (falharEm === 'historico') throw new Error('Falha simulada no histórico');
                return [{ insertId: 42 }, []];
            }

            throw new Error(`Consulta inesperada no mock: ${consulta}`);
        },
        async commit() {
            eventos.push('commit');
        },
        async rollback() {
            eventos.push('rollback');
        },
        release() {
            eventos.push('release');
        }
    };

    return { eventos, consultas, parametrosUpdate, parametrosHistorico };
}

async function executarPut({
    statusAtual = 'Aberta',
    body,
    osExiste = true,
    falharEm,
    dataConclusaoOriginal
} = {}) {
    connectionRequests = 0;
    const mock = configurarConexao({ statusAtual, osExiste, falharEm, dataConclusaoOriginal });
    const response = criarResposta();

    await atualizarOrdemServico({
        params: { id: '14' },
        body
    }, response);

    return { ...mock, response };
}

function bodyCompleto(overrides = {}) {
    return {
        id_equipamento: 7,
        id_tecnico: null,
        descricao_problema: 'Falha de inicialização',
        status: 'Em diagnóstico',
        valor_estimado: 125,
        ...overrides
    };
}

test('PUT de OS cancelada com apenas descrição retorna 409 sem escrita', async () => {
    const result = await executarPut({
        statusAtual: 'Cancelada',
        body: { descricao_problema: 'Nova descrição' }
    });

    assert.equal(result.response.statusCode, 409);
    assert.equal(result.response.body.mensagem, 'Ordens canceladas não podem ser alteradas.');
    assert.deepEqual(result.eventos, ['begin', 'select-os-for-update', 'rollback', 'release']);
    assert.equal(result.consultas.some(sql => /^(UPDATE|INSERT)/.test(sql)), false);
});

test('PUT de OS cancelada com alteração de status retorna 409 sem escrita', async () => {
    const result = await executarPut({
        statusAtual: 'Cancelada',
        body: bodyCompleto({ status: 'Aberta' })
    });

    assert.equal(result.response.statusCode, 409);
    assert.deepEqual(result.eventos, ['begin', 'select-os-for-update', 'rollback', 'release']);
    assert.equal(result.consultas.some(sql => /^(UPDATE|INSERT)/.test(sql)), false);
});

test('PUT de OS aberta atualiza, registra histórico e confirma a transação', async () => {
    const result = await executarPut({ statusAtual: 'Aberta', body: bodyCompleto() });

    assert.equal(result.response.statusCode, 200);
    assert.deepEqual(result.eventos, [
        'begin',
        'select-os-for-update',
        'select-equipamento',
        'update-os',
        'insert-historico',
        'commit',
        'release'
    ]);
});

test('PUT transiciona OS aberta para concluída com data atual, histórico e COMMIT', async () => {
    const inicio = new Date();
    const result = await executarPut({
        statusAtual: 'Aberta',
        body: bodyCompleto({ status: 'Concluída' })
    });
    const fim = new Date();
    const dataGravada = result.parametrosUpdate[0][7];

    assert.equal(result.response.statusCode, 200);
    assert.equal(result.parametrosUpdate.length, 1);
    assert.equal(result.parametrosUpdate[0][5], 'Concluída');
    assert.ok(dataGravada instanceof Date);
    assert.ok(dataGravada >= inicio && dataGravada <= fim);
    assert.equal(result.parametrosHistorico.length, 1);
    assert.equal(result.parametrosHistorico[0][1], 'Aberta');
    assert.equal(result.parametrosHistorico[0][2], 'Concluída');
    assert.deepEqual(result.eventos, [
        'begin',
        'select-os-for-update',
        'select-equipamento',
        'update-os',
        'insert-historico',
        'commit',
        'release'
    ]);
});

test('PUT edita descrição de OS concluída sem status e preserva status/data sem novo histórico', async () => {
    const dataOriginal = new Date('2025-08-10T14:25:00.000Z');
    const result = await executarPut({
        statusAtual: 'Concluída',
        dataConclusaoOriginal: dataOriginal,
        body: {
            id_equipamento: 7,
            id_tecnico: null,
            descricao_problema: 'Descrição revisada',
            valor_estimado: 125
        }
    });

    assert.equal(result.response.statusCode, 200);
    assert.equal(result.parametrosUpdate[0][2], 'Descrição revisada');
    assert.equal(result.parametrosUpdate[0][5], 'Concluída');
    assert.strictEqual(result.parametrosUpdate[0][7], dataOriginal);
    assert.equal(result.parametrosHistorico.length, 0);
    assert.deepEqual(result.eventos, [
        'begin',
        'select-os-for-update',
        'select-data-conclusao',
        'select-equipamento',
        'update-os',
        'commit',
        'release'
    ]);
});

test('PUT que envia novamente Concluída preserva a data original e não cria histórico', async () => {
    const dataOriginal = new Date('2025-08-10T14:25:00.000Z');
    const result = await executarPut({
        statusAtual: 'Concluída',
        dataConclusaoOriginal: dataOriginal,
        body: bodyCompleto({ status: 'Concluída' })
    });

    assert.equal(result.response.statusCode, 200);
    assert.equal(result.parametrosUpdate[0][5], 'Concluída');
    assert.strictEqual(result.parametrosUpdate[0][7], dataOriginal);
    assert.equal(result.parametrosHistorico.length, 0);
    assert.ok(!result.eventos.includes('insert-historico'));
    assert.ok(result.eventos.includes('commit'));
});

for (const novoStatus of ['Aberta', 'Em diagnóstico']) {
    test(`PUT não reabre OS concluída para ${novoStatus} e faz rollback sem escrita`, async () => {
        const result = await executarPut({
            statusAtual: 'Concluída',
            body: bodyCompleto({ status: novoStatus })
        });

        assert.equal(result.response.statusCode, 409);
        assert.equal(result.parametrosUpdate.length, 0);
        assert.equal(result.parametrosHistorico.length, 0);
        assert.deepEqual(result.eventos, [
            'begin',
            'select-os-for-update',
            'rollback',
            'release'
        ]);
    });
}

test('falha durante UPDATE executa ROLLBACK e libera conexão', async () => {
    const consoleError = console.error;
    let result;
    try {
        console.error = () => {};
        result = await executarPut({
            statusAtual: 'Aberta',
            body: bodyCompleto({ status: 'Aberta' }),
            falharEm: 'update'
        });
    } finally {
        console.error = consoleError;
    }

    assert.equal(result.response.statusCode, 500);
    assert.deepEqual(result.eventos, [
        'begin',
        'select-os-for-update',
        'select-equipamento',
        'update-os',
        'rollback',
        'release'
    ]);
});

test('falha ao inserir histórico reverte também a atualização da OS', async () => {
    const consoleError = console.error;
    let result;
    try {
        console.error = () => {};
        result = await executarPut({
            statusAtual: 'Aberta',
            body: bodyCompleto(),
            falharEm: 'historico'
        });
    } finally {
        console.error = consoleError;
    }

    assert.equal(result.response.statusCode, 500);
    assert.deepEqual(result.eventos, [
        'begin',
        'select-os-for-update',
        'select-equipamento',
        'update-os',
        'insert-historico',
        'rollback',
        'release'
    ]);
});

test('OS inexistente retorna 404 e encerra a transação', async () => {
    const result = await executarPut({
        osExiste: false,
        body: bodyCompleto()
    });

    assert.equal(result.response.statusCode, 404);
    assert.deepEqual(result.eventos, ['begin', 'select-os-for-update', 'rollback', 'release']);
});

test('PUT não pode definir status Cancelada diretamente', async () => {
    const result = await executarPut({
        statusAtual: 'Aberta',
        body: bodyCompleto({ status: 'Cancelada' })
    });

    assert.equal(result.response.statusCode, 400);
    assert.deepEqual(result.eventos, ['begin', 'select-os-for-update', 'rollback', 'release']);
    assert.equal(result.consultas.some(sql => /^(UPDATE|INSERT)/.test(sql)), false);
});

test('cancelamento sem motivo retorna 400 sem adquirir conexão', async () => {
    connectionRequests = 0;
    const response = criarResposta();

    await cancelarOrdemServico({
        params: { id: '14' },
        body: {}
    }, response);

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.mensagem, 'O motivo do cancelamento é obrigatório');
    assert.equal(connectionRequests, 0);
});

test('cancelamento rejeita motivo acima do limite TEXT sem adquirir conexão', async () => {
    connectionRequests = 0;
    const response = criarResposta();

    await cancelarOrdemServico({
        params: { id: '14' },
        body: { motivo: 'a'.repeat(65536) }
    }, response);

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.mensagem, 'O motivo do cancelamento deve ter até 65.535 bytes');
    assert.equal(connectionRequests, 0);
});
