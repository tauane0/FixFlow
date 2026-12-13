'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const session = require('express-session');
const { MysqlSessionStore } = require('../stores/mysqlSessionStore');

const AGORA = 1_800_000_000_000;
const TTL_PADRAO = 86_400_000;

function criarPoolMock(handler) {
    const consultas = [];
    return {
        consultas,
        async execute(sql, parametros) {
            consultas.push({ sql: sql.replace(/\s+/g, ' ').trim(), parametros });
            return handler(sql, parametros, consultas.length - 1);
        }
    };
}

function criarStore(handler, opcoes = {}) {
    const pool = criarPoolMock(handler);
    const store = new MysqlSessionStore({
        pool,
        defaultMaxAgeMs: TTL_PADRAO,
        now: () => AGORA,
        ...opcoes
    });
    return { store, pool };
}

function chamar(store, metodo, ...argumentos) {
    return new Promise(resolve => {
        let chamadas = 0;
        let resultado;
        store[metodo](...argumentos, (erro, valor) => {
            chamadas += 1;
            resultado = { erro, valor };
            setImmediate(() => resolve({ ...resultado, chamadas }));
        });
    });
}

test('Store herda de express-session.Store e get desserializa uma sessão válida', async () => {
    const sessao = { userId: 9, role: 'funcionario', cookie: { expires: new Date(AGORA + 1000).toISOString() } };
    const { store, pool } = criarStore(async () => [[{
        sess: JSON.stringify(sessao),
        expires_at: String(AGORA + 1000),
        revoked: 0
    }], []]);

    assert.ok(store instanceof session.Store);
    const resultado = await chamar(store, 'get', 'sid-valido');

    assert.equal(resultado.erro, null);
    assert.deepEqual(resultado.valor, sessao);
    assert.equal(resultado.chamadas, 1);
    assert.match(pool.consultas[0].sql, /WHERE `sid` = \? LIMIT 1/);
    assert.deepEqual(pool.consultas[0].parametros, ['sid-valido']);
});

test('get trata sessão inexistente como null sem executar exclusão', async () => {
    const { store, pool } = criarStore(async () => [[], []]);

    const resultado = await chamar(store, 'get', 'sid-ausente');

    assert.equal(resultado.erro, null);
    assert.equal(resultado.valor, null);
    assert.equal(resultado.chamadas, 1);
    assert.equal(pool.consultas.length, 1);
});

test('get revoga sessão expirada sem alterar sua expiração original', async () => {
    const linha = { sess: '{"userId":9,"cookie":{}}', expires_at: AGORA, revoked: 0 };
    const { store, pool } = criarStore(async (_sql, parametros, indice) => {
        if (indice === 0) return [[{ ...linha }], []];
        assert.deepEqual(parametros, ['sid-expirado', AGORA]);
        linha.sess = '{}';
        linha.revoked = 1;
        return [{ affectedRows: 1 }, []];
    });

    const resultado = await chamar(store, 'get', 'sid-expirado');

    assert.equal(resultado.erro, null);
    assert.equal(resultado.valor, null);
    assert.equal(resultado.chamadas, 1);
    assert.match(pool.consultas[1].sql, /SET `sess` = '\{\}', `revoked` = 1/);
    assert.doesNotMatch(pool.consultas[1].sql.split('WHERE')[0], /`expires_at`/);
    assert.match(pool.consultas[1].sql, /WHERE `sid` = \? AND `expires_at` = \? AND `revoked` = 0/);
    assert.deepEqual(pool.consultas[1].parametros, ['sid-expirado', AGORA]);
    assert.equal(linha.expires_at, AGORA);
    assert.equal(linha.revoked, 1);
});

test('set serializa JSON e prefere session.cookie.expires ao maxAge', async () => {
    const { store, pool } = criarStore(async () => [{ affectedRows: 1 }, []]);
    const expires = new Date(AGORA + 5000);
    const sessao = { userId: 4, cookie: { expires, maxAge: 1000 } };

    const resultado = await chamar(store, 'set', 'sid-novo', sessao);

    assert.equal(resultado.erro, null);
    assert.equal(resultado.chamadas, 1);
    assert.match(pool.consultas[0].sql, /INSERT INTO `fixflow_sessions`/);
    assert.match(pool.consultas[0].sql, /ON DUPLICATE KEY UPDATE/);
    assert.deepEqual(pool.consultas[0].parametros, ['sid-novo', JSON.stringify(sessao), AGORA + 5000]);
});

test('set calcula expiração usando maxAge quando expires está ausente', async () => {
    const { store, pool } = criarStore(async () => [{ affectedRows: 1 }, []]);

    const resultado = await chamar(store, 'set', 'sid-maxage', {
        userId: 5,
        cookie: { expires: null, maxAge: 6000 }
    });

    assert.equal(resultado.erro, null);
    assert.equal(pool.consultas[0].parametros[2], AGORA + 6000);
});

test('set usa o TTL padrão configurado quando o cookie não define expiração', async () => {
    const { store, pool } = criarStore(async () => [{ affectedRows: 1 }, []]);

    const resultado = await chamar(store, 'set', 'sid-ttl-padrao', {
        userId: 5,
        cookie: { expires: null, maxAge: null }
    });

    assert.equal(resultado.erro, null);
    assert.equal(pool.consultas[0].parametros[2], AGORA + TTL_PADRAO);
});

test('destroy cria marcador persistente de revogação para o SID recebido', async () => {
    const { store, pool } = criarStore(async () => [{ affectedRows: 1 }, []]);

    const resultado = await chamar(store, 'destroy', 'sid-logout');

    assert.equal(resultado.erro, null);
    assert.equal(resultado.chamadas, 1);
    assert.match(pool.consultas[0].sql, /^INSERT INTO `fixflow_sessions`/);
    assert.match(pool.consultas[0].sql, /ON DUPLICATE KEY UPDATE.*`revoked` = 1/);
    assert.deepEqual(pool.consultas[0].parametros, ['sid-logout', AGORA]);
    assert.doesNotMatch(pool.consultas[0].sql, /`expires_at`\s*=\s*VALUES/);
});

test('destroy preserva expires_at original ao revogar sessão existente', async () => {
    const original = AGORA + 12_345;
    const linha = { sess: '{"userId":2,"cookie":{}}', expires_at: original, revoked: 0 };
    const { store, pool } = criarStore(async (sql, parametros) => {
        assert.match(sql, /ON DUPLICATE KEY UPDATE.*`sess` = '\{\}', `revoked` = 1/);
        assert.doesNotMatch(sql, /`expires_at`\s*=/);
        assert.deepEqual(parametros, ['sid-existente', AGORA]);
        linha.sess = '{}';
        linha.revoked = 1;
        return [{ affectedRows: 1 }, []];
    });

    const resultado = await chamar(store, 'destroy', 'sid-existente');

    assert.equal(resultado.erro, null);
    assert.equal(linha.revoked, 1);
    assert.equal(linha.expires_at, original);
    assert.equal(pool.consultas.length, 1);
});

test('touch atualiza a expiração da sessão com parâmetros separados', async () => {
    const { store, pool } = criarStore(async () => [{ affectedRows: 1 }, []]);

    const resultado = await chamar(store, 'touch', 'sid-ativo', {
        cookie: { expires: null, maxAge: 7000 }
    });

    assert.equal(resultado.erro, null);
    assert.equal(resultado.chamadas, 1);
    assert.match(pool.consultas[0].sql, /^UPDATE `fixflow_sessions` SET `expires_at` = \? WHERE `sid` = \? AND `revoked` = 0$/);
    assert.deepEqual(pool.consultas[0].parametros, [AGORA + 7000, 'sid-ativo']);
});

test('touch não renova tombstone e preserva sua expiração', async () => {
    const expiracaoOriginal = AGORA + 4_000;
    const linha = { sess: '{}', expires_at: expiracaoOriginal, revoked: 1 };
    const { store, pool } = criarStore(async (sql, parametros) => {
        assert.match(sql, /WHERE `sid` = \? AND `revoked` = 0$/);
        assert.deepEqual(parametros, [AGORA + 70_000, 'sid-revogado']);
        if (linha.revoked === 0) linha.expires_at = parametros[0];
        return [{ affectedRows: 0 }, []];
    });

    const resultado = await chamar(store, 'touch', 'sid-revogado', {
        cookie: { expires: new Date(AGORA + 70_000) }
    });

    assert.equal(resultado.erro, null);
    assert.equal(linha.revoked, 1);
    assert.equal(linha.expires_at, expiracaoOriginal);
    assert.equal(pool.consultas.length, 1);
});

test('set não reativa tombstone nem altera seus dados ou expiração', async () => {
    const expiracaoOriginal = AGORA + 8_000;
    const linha = { sess: '{}', expires_at: expiracaoOriginal, revoked: 1 };
    const { store } = criarStore(async (sql, parametros) => {
        assert.match(sql, /`sess` = IF\(`revoked` = 0, VALUES\(`sess`\), `sess`\)/);
        assert.match(sql, /`expires_at` = IF\(`revoked` = 0, VALUES\(`expires_at`\), `expires_at`\)/);
        assert.deepEqual(parametros, ['sid-tombstone', JSON.stringify({ userId: 6, cookie: { maxAge: 20_000 } }), AGORA + 20_000]);
        if (linha.revoked === 0) {
            linha.sess = parametros[1];
            linha.expires_at = parametros[2];
        }
        return [{ affectedRows: 0 }, []];
    });

    const resultado = await chamar(store, 'set', 'sid-tombstone', {
        userId: 6,
        cookie: { maxAge: 20_000 }
    });

    assert.equal(resultado.erro, null);
    assert.equal(linha.revoked, 1);
    assert.equal(linha.sess, '{}');
    assert.equal(linha.expires_at, expiracaoOriginal);
});

test('get não entrega JSON estruturalmente inválido ao express-session', async () => {
    const { store, pool } = criarStore(async () => [[{
        sess: JSON.stringify({ userId: 3 }),
        expires_at: AGORA + 1000,
        revoked: 0
    }], []]);

    const resultado = await chamar(store, 'get', 'sid-corrompido');

    assert.equal(resultado.erro, null);
    assert.equal(resultado.valor, null);
    assert.equal(resultado.chamadas, 1);
    assert.equal(pool.consultas.length, 1);
});

test('get não apaga uma sessão renovada depois de ler uma linha expirada', async () => {
    let linha = {
        sess: JSON.stringify({ userId: 1, cookie: {} }),
        expires_at: AGORA - 1,
        revoked: 0
    };
    let iniciarLeitura;
    let liberarLeitura;
    const leituraIniciada = new Promise(resolve => { iniciarLeitura = resolve; });
    const leituraPendente = new Promise(resolve => { liberarLeitura = resolve; });
    const pool = criarPoolMock(async (sql, parametros) => {
        if (sql.includes('SELECT')) {
            const fotografia = { ...linha };
            iniciarLeitura();
            await leituraPendente;
            return [[fotografia], []];
        }
        if (sql.includes('INSERT')) {
            if (linha.revoked === 0) {
                linha = { sess: parametros[1], expires_at: parametros[2], revoked: 0 };
            }
            return [{ affectedRows: 1 }, []];
        }
        if (sql.includes('SET `sess`')) {
            if (linha.revoked === 0 && linha.expires_at === parametros[1]) {
                linha = { ...linha, sess: '{}', revoked: 1 };
            }
            return [{ affectedRows: 0 }, []];
        }
        throw new Error(`Consulta inesperada: ${sql}`);
    });
    const store = new MysqlSessionStore({ pool, defaultMaxAgeMs: TTL_PADRAO, now: () => AGORA });

    const leitura = chamar(store, 'get', 'sid-renovado');
    await leituraIniciada;
    const escrita = await chamar(store, 'set', 'sid-renovado', {
        userId: 2,
        cookie: { expires: new Date(AGORA + 60_000) }
    });
    liberarLeitura();
    const resultadoLeitura = await leitura;

    assert.equal(escrita.erro, null);
    assert.equal(resultadoLeitura.valor, null);
    assert.equal(resultadoLeitura.chamadas, 1);
    assert.equal(linha.revoked, 0);
    assert.equal(JSON.parse(linha.sess).userId, 2);
});

test('set concorrente não recria sessão depois que destroy gravou o tombstone', async () => {
    let linha = null;
    let iniciarEscrita;
    let liberarEscrita;
    const escritaIniciada = new Promise(resolve => { iniciarEscrita = resolve; });
    const escritaPendente = new Promise(resolve => { liberarEscrita = resolve; });
    const pool = criarPoolMock(async (sql, parametros) => {
        if (sql.includes('INSERT') && sql.includes('VALUES (?, ?, ?, 0)')) {
            iniciarEscrita();
            await escritaPendente;
            if (!linha || linha.revoked === 0) {
                linha = { sess: parametros[1], expires_at: parametros[2], revoked: 0 };
            }
            return [{ affectedRows: 1 }, []];
        }
        if (sql.includes("VALUES (?, '{}', ?, 1)")) {
            if (!linha) linha = { sess: '{}', expires_at: parametros[1], revoked: 1 };
            else linha = { ...linha, sess: '{}', revoked: 1 };
            return [{ affectedRows: 1 }, []];
        }
        if (sql.includes('SELECT')) return [[linha ? { ...linha } : undefined].filter(Boolean), []];
        throw new Error(`Consulta inesperada: ${sql}`);
    });
    const store = new MysqlSessionStore({ pool, defaultMaxAgeMs: TTL_PADRAO, now: () => AGORA });

    const escrita = chamar(store, 'set', 'sid-logout-race', {
        userId: 8,
        cookie: { expires: new Date(AGORA + 60_000) }
    });
    await escritaIniciada;
    const destruicao = await chamar(store, 'destroy', 'sid-logout-race');
    liberarEscrita();
    const resultadoEscrita = await escrita;
    const leitura = await chamar(store, 'get', 'sid-logout-race');

    assert.equal(destruicao.erro, null);
    assert.equal(resultadoEscrita.erro, null);
    assert.equal(resultadoEscrita.chamadas, 1);
    assert.equal(linha.revoked, 1);
    assert.equal(linha.expires_at, AGORA);
    assert.equal(leitura.valor, null);
});

test('destroy vence touch concorrente e impede renovação do tombstone', async () => {
    let linha = { sess: '{"userId":1,"cookie":{}}', expires_at: AGORA + 1_000, revoked: 0 };
    let iniciarTouch;
    let liberarTouch;
    const touchIniciado = new Promise(resolve => { iniciarTouch = resolve; });
    const touchPendente = new Promise(resolve => { liberarTouch = resolve; });
    const pool = criarPoolMock(async (sql, parametros) => {
        if (sql.startsWith('UPDATE')) {
            iniciarTouch();
            await touchPendente;
            if (linha.revoked === 0) linha.expires_at = parametros[0];
            return [{ affectedRows: linha.revoked === 0 ? 1 : 0 }, []];
        }
        if (sql.startsWith('INSERT')) {
            linha = { ...linha, sess: '{}', revoked: 1 };
            return [{ affectedRows: 1 }, []];
        }
        throw new Error(`Consulta inesperada: ${sql}`);
    });
    const store = new MysqlSessionStore({ pool, defaultMaxAgeMs: TTL_PADRAO, now: () => AGORA });

    const touch = chamar(store, 'touch', 'sid-touch-race', {
        cookie: { expires: new Date(AGORA + 50_000) }
    });
    await touchIniciado;
    const destroy = await chamar(store, 'destroy', 'sid-touch-race');
    liberarTouch();
    const resultadoTouch = await touch;

    assert.equal(destroy.erro, null);
    assert.equal(resultadoTouch.erro, null);
    assert.equal(linha.revoked, 1);
    assert.equal(linha.expires_at, AGORA + 1_000);
});

test('get concorrente com destroy não altera a expiração nem remove revogação', async () => {
    const expiracaoOriginal = AGORA + 30_000;
    let linha = { sess: '{"userId":3,"cookie":{}}', expires_at: expiracaoOriginal, revoked: 0 };
    let iniciarGet;
    let liberarGet;
    const getIniciado = new Promise(resolve => { iniciarGet = resolve; });
    const getPendente = new Promise(resolve => { liberarGet = resolve; });
    const pool = criarPoolMock(async (sql, parametros) => {
        if (sql.startsWith('SELECT')) {
            const fotografia = { ...linha };
            iniciarGet();
            await getPendente;
            return [[fotografia], []];
        }
        if (sql.startsWith('INSERT')) {
            linha = { ...linha, sess: '{}', revoked: 1 };
            return [{ affectedRows: 1 }, []];
        }
        throw new Error(`Consulta inesperada: ${sql} ${parametros}`);
    });
    const store = new MysqlSessionStore({ pool, now: () => AGORA });

    const get = chamar(store, 'get', 'sid-get-race');
    await getIniciado;
    const destroy = await chamar(store, 'destroy', 'sid-get-race');
    liberarGet();
    const resultadoGet = await get;

    assert.equal(destroy.erro, null);
    assert.equal(resultadoGet.erro, null);
    assert.equal(resultadoGet.valor.userId, 3);
    assert.equal(linha.revoked, 1);
    assert.equal(linha.expires_at, expiracaoOriginal);
});

for (const metodo of ['get', 'set', 'destroy', 'touch']) {
    test(`${metodo} converte falha da consulta em callback único`, async () => {
        const erroBanco = new Error('falha mockada');
        const { store } = criarStore(async () => { throw erroBanco; });
        const argumentos = metodo === 'get' || metodo === 'destroy'
            ? ['sid-falha']
            : ['sid-falha', { cookie: { expires: new Date(AGORA + 1000) } }];

        const resultado = await chamar(store, metodo, ...argumentos);

        assert.equal(resultado.erro, erroBanco);
        assert.equal(resultado.chamadas, 1);
    });
}

test('falha ao marcar sessão expirada chega ao callback apenas uma vez', async () => {
    const erroBanco = new Error('falha na exclusão de sessão expirada');
    const { store } = criarStore(async (_sql, _parametros, indice) => {
        if (indice === 0) return [[{ sess: '{}', expires_at: AGORA - 1 }], []];
        throw erroBanco;
    });

    const resultado = await chamar(store, 'get', 'sid-expirado-com-erro');

    assert.equal(resultado.erro, erroBanco);
    assert.equal(resultado.chamadas, 1);
});

test('sessão sem objeto cookie é reportada pelo callback sem consulta', async () => {
    const { store, pool } = criarStore(async () => [{ affectedRows: 1 }, []]);

    const resultado = await chamar(store, 'set', 'sid-sem-cookie', { userId: 1 });

    assert.ok(resultado.erro instanceof TypeError);
    assert.equal(resultado.chamadas, 1);
    assert.equal(pool.consultas.length, 0);
});
