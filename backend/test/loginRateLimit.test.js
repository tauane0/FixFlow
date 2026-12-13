'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { criarLimitadorLogin } = require('../middleware/loginRateLimit');

function requisicao(ip = '127.0.0.1') {
    return { ip };
}

function resposta() {
    return {
        headers: {},
        statusCode: null,
        payload: null,
        set(nome, valor) {
            this.headers[nome] = valor;
        },
        status(codigo) {
            this.statusCode = codigo;
            return this;
        },
        json(payload) {
            this.payload = payload;
            return this;
        }
    };
}

test('bloqueia após o limite de falhas e informa Retry-After', () => {
    const limitar = criarLimitadorLogin({ limite: 2, janelaMs: 60_000, agora: () => 10_000 });
    let permitidas = 0;
    for (let indice = 0; indice < 2; indice += 1) {
        const req = requisicao();
        limitar(req, resposta(), () => { permitidas += 1; });
        req.registrarFalhaLogin();
    }

    const res = resposta();
    limitar(requisicao(), res, () => { permitidas += 1; });
    assert.equal(permitidas, 2);
    assert.equal(res.statusCode, 429);
    assert.equal(res.headers['Retry-After'], '60');
});

test('reseta falhas após autenticação bem-sucedida e após a janela', () => {
    let agora = 1_000;
    const limitar = criarLimitadorLogin({ limite: 1, janelaMs: 5_000, agora: () => agora });
    const req = requisicao();
    limitar(req, resposta(), () => {});
    req.registrarFalhaLogin();
    req.limparFalhasLogin();

    let permitida = false;
    limitar(requisicao(), resposta(), () => { permitida = true; });
    assert.equal(permitida, true);

    const segunda = requisicao('192.0.2.10');
    limitar(segunda, resposta(), () => {});
    segunda.registrarFalhaLogin();
    agora += 5_001;
    permitida = false;
    limitar(requisicao('192.0.2.10'), resposta(), () => { permitida = true; });
    assert.equal(permitida, true);
});
