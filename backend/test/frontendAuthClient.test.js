'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createAuthClient } = require('../../frontend/authClient');

function resposta(status, payload) {
    return {
        ok: status >= 200 && status < 300,
        status,
        async json() {
            return payload;
        }
    };
}

test('recupera token CSRF e usuário da sessão sem autenticar quando a sessão expirou', async () => {
    const chamadas = [];
    const client = createAuthClient({
        fetchImpl: async (url, options) => {
            chamadas.push({ url, options });
            if (url === '/api/auth/csrf') return resposta(200, { csrfToken: 'csrf-inicial' });
            return resposta(401, { mensagem: 'Autenticação necessária.' });
        }
    });

    assert.equal(await client.restoreSession(), null);
    assert.deepEqual(chamadas.map(chamada => chamada.url), ['/api/auth/csrf', '/api/auth/me']);
    assert.equal(chamadas[0].options.credentials, 'same-origin');
});

test('login atualiza o token CSRF e o envia nas mutações posteriores', async () => {
    const chamadas = [];
    const client = createAuthClient({
        fetchImpl: async (url, options) => {
            chamadas.push({ url, options });
            if (url === '/api/auth/csrf') return resposta(200, { csrfToken: 'csrf-anonimo' });
            if (url === '/api/auth/login') {
                return resposta(200, {
                    usuario: { id_usuario: 7, nome: 'Admin', perfil: 'admin' },
                    csrfToken: 'csrf-autenticado'
                });
            }
            return resposta(201, { mensagem: 'Criado.' });
        }
    });

    const login = await client.login({ email: 'admin@example.test', senha: 'senha-segura' });
    await client.request('/api/usuarios', { method: 'POST', body: '{}' });

    assert.equal(login.usuario.perfil, 'admin');
    assert.equal(chamadas[1].options.headers.get('x-csrf-token'), 'csrf-anonimo');
    assert.equal(chamadas[2].options.headers.get('x-csrf-token'), 'csrf-autenticado');
});

test('atualiza o token e repete uma mutação uma única vez após rejeição CSRF', async () => {
    const chamadas = [];
    let tokensEmitidos = 0;
    const client = createAuthClient({
        fetchImpl: async (url, options) => {
            chamadas.push({ url, options });
            if (url === '/api/auth/csrf') {
                tokensEmitidos += 1;
                return resposta(200, { csrfToken: tokensEmitidos === 1 ? 'csrf-antigo' : 'csrf-novo' });
            }
            if (url === '/api/auth/me') {
                return resposta(200, { usuario: { id_usuario: 3, perfil: 'funcionario' } });
            }
            if (chamadas.filter(chamada => chamada.url === '/api/clientes').length === 1) {
                return resposta(403, { mensagem: 'Token CSRF ausente ou inválido.' });
            }
            return resposta(201, { id_cliente: 10 });
        }
    });

    await client.restoreSession();
    assert.deepEqual(await client.request('/api/clientes', { method: 'POST', body: '{}' }), { id_cliente: 10 });
    const mutacoes = chamadas.filter(chamada => chamada.url === '/api/clientes');
    assert.equal(mutacoes[0].options.headers.get('x-csrf-token'), 'csrf-antigo');
    assert.equal(mutacoes[1].options.headers.get('x-csrf-token'), 'csrf-novo');
    assert.equal(mutacoes.length, 2);
});

test('notifica a interface e limpa o token quando uma sessão autenticada expira', async () => {
    let expirou = 0;
    const client = createAuthClient({
        fetchImpl: async url => {
            if (url === '/api/auth/csrf') return resposta(200, { csrfToken: 'csrf' });
            if (url === '/api/auth/me') return resposta(200, { usuario: { id_usuario: 4 } });
            return resposta(401, { mensagem: 'Autenticação necessária.' });
        },
        onUnauthorized: () => { expirou += 1; }
    });

    await client.restoreSession();
    await assert.rejects(client.request('/api/ordens-servico'), { status: 401 });
    assert.equal(expirou, 1);
});

test('logout envia CSRF e limpa o token em memória', async () => {
    const chamadas = [];
    const client = createAuthClient({
        fetchImpl: async (url, options) => {
            chamadas.push({ url, options });
            if (url === '/api/auth/csrf') return resposta(200, { csrfToken: 'csrf-logout' });
            if (url === '/api/auth/me') return resposta(200, { usuario: { id_usuario: 1 } });
            if (url === '/api/auth/logout') return resposta(200, { mensagem: 'Sessão encerrada.' });
            return resposta(201, {});
        }
    });

    await client.restoreSession();
    await client.logout();
    await client.request('/api/clientes', { method: 'POST', body: '{}' });

    assert.equal(chamadas.find(chamada => chamada.url === '/api/auth/logout').options.headers.get('x-csrf-token'), 'csrf-logout');
    const novaEmissao = chamadas.findIndex((chamada, indice) => chamada.url === '/api/auth/csrf' && indice > 0);
    assert.ok(novaEmissao > -1);
});

test('resposta de sucesso sem JSON válido é reportada como erro da API', async () => {
    const client = createAuthClient({
        fetchImpl: async () => ({
            ok: true,
            status: 200,
            async json() {
                throw new SyntaxError('invalid JSON');
            }
        })
    });

    await assert.rejects(client.restoreSession(), {
        name: 'ApiError',
        status: 502,
        message: 'A API retornou uma resposta inválida.'
    });
});
