const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const databasePath = require.resolve('../config/database');
const controllerPath = require.resolve('../controllers/ordensServicoController');
const originalDatabaseModule = require.cache[databasePath];
const estado = { chaves: new Map(), cenarios: {}, proximoId: 100 };

const databaseMock = {
    async getConnection() {
        const eventos = estado.cenarios.eventos;
        const dono = Symbol('transacao');
        let chaveReservada;
        let idCriado;
        return {
            async beginTransaction() { eventos.push('begin'); },
            async query(sql, parametros = []) {
                const consulta = sql.trim().replace(/\s+/g, ' ');
                if (consulta.startsWith('INSERT INTO idempotencia_ordem')) {
                    eventos.push('reserve');
                    if (estado.cenarios.falharReserva) throw estado.cenarios.falharReserva;
                    const [chave, fingerprint] = parametros;
                    if (estado.chaves.has(chave)) {
                        const erro = new Error('Duplicate key');
                        erro.code = 'ER_DUP_ENTRY';
                        throw erro;
                    }
                    chaveReservada = chave;
                    estado.chaves.set(chave, { fingerprint: Buffer.from(fingerprint), id_os: null, dono });
                    return [{ affectedRows: 1 }, []];
                }
                if (consulta.startsWith('SELECT id_equipamento FROM equipamentos')) {
                    eventos.push('select-equipamento');
                    return [[{ id_equipamento: parametros[0] }], []];
                }
                if (consulta.startsWith('SELECT id_tecnico FROM tecnicos')) {
                    eventos.push('select-tecnico');
                    return [[{ id_tecnico: parametros[0] }], []];
                }
                if (consulta.startsWith('INSERT INTO ordens_servico')) {
                    eventos.push('insert-os');
                    idCriado = estado.proximoId++;
                    return [{ insertId: idCriado }, []];
                }
                if (consulta.startsWith('INSERT INTO historico_ordem')) {
                    eventos.push('insert-historico');
                    if (estado.cenarios.falharHistorico) throw new Error('History failure');
                    return [{ insertId: 1 }, []];
                }
                if (consulta.startsWith('UPDATE idempotencia_ordem')) {
                    eventos.push('update-id-os');
                    if (estado.cenarios.falharUpdateId) throw new Error('Idempotency update failure');
                    const registro = estado.chaves.get(parametros[1]);
                    if (!registro || registro.dono !== dono) return [{ affectedRows: 0 }, []];
                    registro.id_os = parametros[0];
                    return [{ affectedRows: 1 }, []];
                }
                throw new Error(`Unexpected SQL: ${consulta}`);
            },
            async commit() {
                eventos.push('commit');
                if (estado.cenarios.falharCommit) throw new Error('Uncertain commit');
                const registro = estado.chaves.get(chaveReservada);
                if (registro) delete registro.dono;
            },
            async rollback() {
                eventos.push('rollback');
                if (chaveReservada && estado.chaves.get(chaveReservada)?.dono === dono) {
                    estado.chaves.delete(chaveReservada);
                }
            },
            release() { eventos.push('release'); },
            destroy() { eventos.push('destroy'); }
        };
    },
    async query(sql, parametros = []) {
        const consulta = sql.trim().replace(/\s+/g, ' ');
        estado.cenarios.eventos.push('pool-lookup');
        if (!consulta.startsWith('SELECT fingerprint, id_os FROM idempotencia_ordem')) {
            throw new Error(`Unexpected pool SQL: ${consulta}`);
        }
        const registro = estado.chaves.get(parametros[0]);
        return [registro ? [{ fingerprint: registro.fingerprint, id_os: registro.id_os }] : [], []];
    }
};

require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: databaseMock
};

const { cadastrarOrdemServico } = require('../controllers/ordensServicoController');

after(() => {
    delete require.cache[controllerPath];
    if (originalDatabaseModule) require.cache[databasePath] = originalDatabaseModule;
    else delete require.cache[databasePath];
});

function configurar(cenarios = {}) {
    estado.chaves = new Map();
    estado.cenarios = { eventos: [], ...cenarios };
    estado.proximoId = 100;
}

function criarResposta() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

const bodyBase = {
    id_equipamento: 7,
    id_tecnico: null,
    descricao_problema: '  NÃ£o inicia  ',
    status: 'Aberta',
    valor_estimado: 50,
    observacao: 'Abertura'
};

async function cadastrar(chave, body = bodyBase) {
    const res = criarResposta();
    await cadastrarOrdemServico({
        headers: chave === undefined ? {} : { 'idempotency-key': chave },
        body
    }, res);
    return res;
}

test('rejeita header Idempotency-Key ausente ou vazio', async () => {
    configurar();
    const ausente = await cadastrar(undefined);
    const vazio = await cadastrar('   ');
    assert.equal(ausente.statusCode, 400);
    assert.equal(vazio.statusCode, 400);
    assert.deepEqual(estado.cenarios.eventos, []);
});

test('rejeita chave com mais de 128 bytes UTF-8', async () => {
    configurar();
    const res = await cadastrar('Ã§'.repeat(65));
    assert.equal(res.statusCode, 400);
    assert.deepEqual(estado.cenarios.eventos, []);
});

test('primeiro cadastro reserva chave, cria OS e histÃ³rico e atualiza id_os antes do COMMIT', async () => {
    configurar();
    const res = await cadastrar('chave-1');
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.id_os, 100);
    assert.deepEqual(estado.cenarios.eventos, [
        'begin', 'reserve', 'select-equipamento', 'insert-os',
        'insert-historico', 'update-id-os', 'commit', 'release'
    ]);
    assert.equal(estado.chaves.get('chave-1').fingerprint.length, 32);
    assert.equal(estado.chaves.get('chave-1').id_os, 100);
});

test('mesma chave e payload devolve o resultado original sem inserir OS ou histÃ³rico', async () => {
    configurar();
    const primeira = await cadastrar('chave-replay');
    estado.cenarios.eventos.length = 0;
    const replay = await cadastrar('chave-replay', {
        ...bodyBase,
        descricao_problema: 'NÃ£o inicia'
    });
    assert.equal(replay.statusCode, 201);
    assert.deepEqual(replay.body, primeira.body);
    assert.deepEqual(estado.cenarios.eventos, ['begin', 'reserve', 'rollback', 'release', 'pool-lookup']);
    assert.equal(estado.cenarios.eventos.includes('insert-os'), false);
    assert.equal(estado.cenarios.eventos.includes('insert-historico'), false);
});

test('mesma chave com payload diferente retorna HTTP 409 sem novas inserÃ§Ãµes', async () => {
    configurar();
    await cadastrar('chave-conflito');
    estado.cenarios.eventos.length = 0;
    const res = await cadastrar('chave-conflito', { ...bodyBase, descricao_problema: 'Outra falha' });
    assert.equal(res.statusCode, 409);
    assert.deepEqual(estado.cenarios.eventos, ['begin', 'reserve', 'rollback', 'release', 'pool-lookup']);
});

test('payload igual com chaves diferentes cria ordens distintas', async () => {
    configurar();
    const primeira = await cadastrar('chave-A');
    const segunda = await cadastrar('chave-B');
    assert.equal(primeira.statusCode, 201);
    assert.equal(segunda.statusCode, 201);
    assert.notEqual(primeira.body.id_os, segunda.body.id_os);
    assert.equal(estado.cenarios.eventos.filter(evento => evento === 'insert-os').length, 2);
});

for (const [nome, cenarios] of [
    ['falha no histÃ³rico', { falharHistorico: true }],
    ['falha ao atualizar id_os', { falharUpdateId: true }]
]) {
    test(`${nome} reverte toda a transaÃ§Ã£o`, async () => {
        configurar(cenarios);
        const consoleOriginal = console.error;
        let res;
        try {
            console.error = () => {};
            res = await cadastrar(`chave-${nome}`);
        } finally {
            console.error = consoleOriginal;
        }
        assert.equal(res.statusCode, 500);
        assert.ok(estado.cenarios.eventos.includes('rollback'));
        assert.equal(estado.cenarios.eventos.at(-1), 'release');
        assert.equal(estado.chaves.has(`chave-${nome}`), false);
    });
}

test('falha de COMMIT descarta a conexÃ£o e retorna erro controlado', async () => {
    configurar({ falharCommit: true });
    const logOriginal = console.error;
    console.error = () => {};
    let res;
    try { res = await cadastrar('chave-commit'); } finally { console.error = logOriginal; }
    assert.equal(res.statusCode, 500);
    assert.equal(estado.cenarios.eventos.at(-1), 'destroy');
    assert.equal(estado.cenarios.eventos.includes('release'), false);
});

test('registro confirmado com id_os NULL retorna HTTP 500 sem criar OS', async () => {
    configurar();
    await cadastrar('chave-inconsistente');
    estado.chaves.get('chave-inconsistente').id_os = null;
    estado.cenarios.eventos.length = 0;
    const logOriginal = console.error;
    console.error = () => {};
    let res;
    try { res = await cadastrar('chave-inconsistente'); } finally { console.error = logOriginal; }
    assert.equal(res.statusCode, 500);
    assert.equal(estado.cenarios.eventos.includes('insert-os'), false);
});

test('erro SQL diferente de ER_DUP_ENTRY nÃ£o Ã© tratado como replay', async () => {
    configurar({ falharReserva: Object.assign(new Error('SQL failure'), { code: 'ER_LOCK_DEADLOCK' }) });
    const logOriginal = console.error;
    console.error = () => {};
    let res;
    try { res = await cadastrar('chave-sql'); } finally { console.error = logOriginal; }
    assert.equal(res.statusCode, 500);
    assert.equal(estado.cenarios.eventos.includes('pool-lookup'), false);
    assert.equal(estado.cenarios.eventos.includes('insert-os'), false);
});
