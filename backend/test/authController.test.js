'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const databasePath = require.resolve('../config/database');
const mockDatabaseModule = new Module(databasePath, module);
mockDatabaseModule.filename = databasePath;
mockDatabaseModule.loaded = true;
mockDatabaseModule.exports = {};
require.cache[databasePath] = mockDatabaseModule;

const { criarAuthController } = require('../controllers/authController');

test('login executa verificação Argon2id mesmo quando o e-mail não existe', async () => {
    let verificacoes = 0;
    let hashVerificado;
    const controller = criarAuthController({
        database: {
            async query() {
                return [[], []];
            }
        },
        argon: {
            argon2id: 2,
            async verify(hash, senha) {
                verificacoes += 1;
                hashVerificado = hash;
                assert.equal(senha, 'senha-fornecida');
                return false;
            }
        }
    });
    const resposta = {
        statusCode: null,
        payload: null,
        status(codigo) {
            this.statusCode = codigo;
            return this;
        },
        json(payload) {
            this.payload = payload;
            return this;
        }
    };

    await controller.login({
        body: { email: 'ausente@example.test', senha: 'senha-fornecida' },
        registrarFalhaLogin() {}
    }, resposta);

    assert.equal(verificacoes, 1);
    assert.match(hashVerificado, /^\$argon2id\$v=19\$/);
    assert.equal(resposta.statusCode, 401);
    assert.deepEqual(resposta.payload, { mensagem: 'E-mail ou senha inválidos.' });
});
