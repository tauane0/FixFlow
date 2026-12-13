'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');
const argon2 = require('argon2');
const expressSession = require('express-session');
const { after, before, test } = require('node:test');

const usuarios = new Map();
const database = {
    async query(sql, parametros = []) {
        const consulta = sql.replace(/\s+/g, ' ').trim().toLowerCase();
        if (consulta.includes('from usuarios where email =')) {
            const usuario = usuarios.get(String(parametros[0]).toLowerCase());
            return [[usuario && usuario.ativo ? { ...usuario } : undefined].filter(Boolean), []];
        }
        if (consulta.includes('from usuarios where id_usuario = ? and ativo = 1')) {
            const usuario = [...usuarios.values()].find(item => Number(item.id_usuario) === Number(parametros[0]) && item.ativo);
            if (!usuario) return [[], []];
            const { senha_hash, ...publico } = usuario;
            return [[publico], []];
        }
        if (consulta.includes('from usuarios where id_usuario = ?')) {
            const usuario = [...usuarios.values()].find(item => Number(item.id_usuario) === Number(parametros[0]));
            return [usuario ? [{ id_usuario: usuario.id_usuario }] : [], []];
        }
        if (consulta.includes('from usuarios order by id_usuario asc')) {
            return [[...usuarios.values()].map(({ senha_hash, session_version, ...publico }) => publico), []];
        }
        if (consulta.startsWith('insert into usuarios')) {
            const [nome, email, senha_hash, perfil] = parametros;
            if (usuarios.has(email)) {
                const erro = new Error('Duplicate email');
                erro.code = 'ER_DUP_ENTRY';
                throw erro;
            }
            const id_usuario = Math.max(...[...usuarios.values()].map(user => user.id_usuario)) + 1;
            usuarios.set(email, { id_usuario, nome, email, senha_hash, perfil, ativo: 1, session_version: 0 });
            return [{ insertId: id_usuario }, []];
        }
        if (consulta.startsWith('update usuarios set')) {
            const [ativoEsperado, hashParaAlteracao, nome, email, perfil, ativo, senha_hash, id] = parametros;
            const usuario = [...usuarios.values()].find(item => Number(item.id_usuario) === Number(id));
            if (!usuario) return [{ affectedRows: 0 }, []];
            usuarios.delete(usuario.email);
            if (Number(usuario.ativo) !== Number(ativoEsperado) || hashParaAlteracao !== null) {
                usuario.session_version += 1;
            }
            Object.assign(usuario, { nome, email, perfil, ativo: Number(ativo) });
            if (senha_hash) usuario.senha_hash = senha_hash;
            usuarios.set(email, usuario);
            return [{ affectedRows: 1 }, []];
        }
        if (consulta.includes('from clientes')) return [[], []];
        throw new Error(`Consulta inesperada no mock de banco: ${consulta}`);
    }
};

const databasePath = require.resolve('../config/database');
const mockDatabaseModule = new Module(databasePath, module);
mockDatabaseModule.filename = databasePath;
mockDatabaseModule.loaded = true;
mockDatabaseModule.exports = database;
require.cache[databasePath] = mockDatabaseModule;

const { criarApp } = require('../app');

class MemorySessionStore extends expressSession.Store {
    constructor() {
        super();
        this.sessions = new Map();
    }

    get(sid, callback) {
        callback(null, this.sessions.get(sid) || null);
    }

    set(sid, session, callback) {
        this.sessions.set(sid, session);
        callback(null);
    }

    destroy(sid, callback) {
        this.sessions.delete(sid);
        callback(null);
    }

    touch(sid, session, callback) {
        if (this.sessions.has(sid)) this.sessions.set(sid, session);
        callback(null);
    }
}

let server;
let baseUrl;
let admin;
let funcionario;

before(async () => {
    const senha_hash = await argon2.hash('senha-admin-segura', { type: argon2.argon2id });
    const senhaFuncionario = await argon2.hash('senha-funcionario-segura', { type: argon2.argon2id });
    admin = {
        id_usuario: 1,
        nome: 'Admin',
        email: 'admin@example.test',
        senha_hash,
        perfil: 'admin',
        ativo: 1,
        session_version: 0
    };
    funcionario = {
        id_usuario: 2,
        nome: 'Funcionário',
        email: 'funcionario@example.test',
        senha_hash: senhaFuncionario,
        perfil: 'funcionario',
        ativo: 1,
        session_version: 0
    };
    usuarios.clear();
    usuarios.set(admin.email, admin);
    usuarios.set(funcionario.email, funcionario);

    const app = criarApp({
        sessionStore: new MemorySessionStore(),
        sessionSecret: 'segredo-de-teste-com-entropia-suficiente-123456',
        secureCookies: false
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    if (server) await new Promise((resolve, reject) => server.close(erro => erro ? reject(erro) : resolve()));
    delete require.cache[databasePath];
});

function criarClienteHttp() {
    let cookie = '';
    let ultimoSetCookie = '';
    const requisitar = async function (path, options = {}) {
        const headers = new Headers(options.headers || {});
        if (cookie) headers.set('cookie', cookie);
        const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
        const setCookie = response.headers.get('set-cookie');
        if (setCookie) {
            ultimoSetCookie = setCookie;
            cookie = setCookie.split(';', 1)[0];
        }
        return response;
    };
    requisitar.cookie = () => cookie;
    requisitar.ultimoSetCookie = () => ultimoSetCookie;
    return requisitar;
}

async function obterCsrf(requisitar) {
    const response = await requisitar('/api/auth/csrf');
    assert.equal(response.status, 200);
    return (await response.json()).csrfToken;
}

async function autenticar(requisitar, usuario, senha) {
    const csrfToken = await obterCsrf(requisitar);
    const response = await requisitar('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
        body: JSON.stringify({ email: usuario.email, senha })
    });
    return { response, csrfToken };
}

test('login, recuperação de sessão, autorização administrativa, CSRF e logout funcionam via HTTP', async () => {
    const requisitar = criarClienteHttp();
    const tokenAntesDoLogin = await obterCsrf(requisitar);
    const cookieAntesDoLogin = requisitar.cookie();

    const invalido = await requisitar('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': tokenAntesDoLogin },
        body: JSON.stringify({ email: admin.email, senha: 'senha-incorreta' })
    });
    assert.equal(invalido.status, 401);
    assert.equal((await invalido.json()).mensagem, 'E-mail ou senha inválidos.');

    const login = await requisitar('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': tokenAntesDoLogin },
        body: JSON.stringify({ email: ' ADMIN@example.test ', senha: 'senha-admin-segura' })
    });
    assert.equal(login.status, 200);
    assert.notEqual(requisitar.cookie(), cookieAntesDoLogin);
    assert.match(requisitar.ultimoSetCookie(), /httponly/i);
    assert.match(requisitar.ultimoSetCookie(), /samesite=lax/i);
    const expiracaoCookie = requisitar.ultimoSetCookie().match(/expires=([^;]+)/i);
    assert.ok(expiracaoCookie);
    assert.ok(new Date(expiracaoCookie[1]).getTime() > Date.now());
    assert.ok(new Date(expiracaoCookie[1]).getTime() <= Date.now() + 8 * 60 * 60 * 1000 + 5000);
    const dadosLogin = await login.json();
    assert.equal(dadosLogin.usuario.perfil, 'admin');
    assert.ok(dadosLogin.csrfToken);

    const sessao = await requisitar('/api/auth/me');
    assert.equal(sessao.status, 200);
    assert.equal((await sessao.json()).usuario.email, admin.email);

    const usuariosAdmin = await requisitar('/api/usuarios');
    assert.equal(usuariosAdmin.status, 200);
    assert.equal((await usuariosAdmin.json()).length, 2);

    const csrfRecusado = await requisitar('/api/usuarios', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': 'incorreto' },
        body: JSON.stringify({})
    });
    assert.equal(csrfRecusado.status, 403);

    const criacao = await requisitar('/api/usuarios', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': dadosLogin.csrfToken },
        body: JSON.stringify({
            nome: 'Admin adicional',
            email: 'admin-adicional@example.test',
            senha: 'senha-administrativa-segura',
            perfil: 'admin'
        })
    });
    assert.equal(criacao.status, 201);
    const idNovoUsuario = (await criacao.json()).id_usuario;

    const desativacao = await requisitar(`/api/usuarios/${idNovoUsuario}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-csrf-token': dadosLogin.csrfToken },
        body: JSON.stringify({
            nome: 'Admin adicional',
            email: 'admin-adicional@example.test',
            perfil: 'admin',
            ativo: false
        })
    });
    assert.equal(desativacao.status, 200);
    assert.equal(usuarios.get('admin-adicional@example.test').ativo, 0);

    const ativacao = await requisitar(`/api/usuarios/${idNovoUsuario}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-csrf-token': dadosLogin.csrfToken },
        body: JSON.stringify({
            nome: 'Admin adicional',
            email: 'admin-adicional@example.test',
            perfil: 'admin',
            ativo: true
        })
    });
    assert.equal(ativacao.status, 200);
    assert.equal(usuarios.get('admin-adicional@example.test').ativo, 1);

    const logout = await requisitar('/api/auth/logout', {
        method: 'POST',
        headers: { 'x-csrf-token': dadosLogin.csrfToken }
    });
    assert.equal(logout.status, 200);
    assert.match(requisitar.ultimoSetCookie(), /httponly/i);
    assert.match(requisitar.ultimoSetCookie(), /samesite=lax/i);
    assert.match(requisitar.ultimoSetCookie(), /expires=.*1970/i);
    assert.equal((await logout.json()).mensagem, 'Sessão encerrada.');
    assert.equal((await requisitar('/api/auth/me')).status, 401);
});

test('funcionário mantém acesso às rotas permitidas e recebe 403 na área de usuários', async () => {
    const requisitar = criarClienteHttp();
    const { response: login } = await autenticar(requisitar, funcionario, 'senha-funcionario-segura');
    assert.equal(login.status, 200);
    const token = (await login.json()).csrfToken;

    const usuariosFuncionario = await requisitar('/api/usuarios');
    assert.equal(usuariosFuncionario.status, 403);

    const criacaoUsuario = await requisitar('/api/usuarios', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': token },
        body: JSON.stringify({
            nome: 'Tentativa',
            email: 'tentativa@example.test',
            senha: 'senha-de-teste-segura',
            perfil: 'admin'
        })
    });
    assert.equal(criacaoUsuario.status, 403);

    for (const [path, method, body] of [
        ['/api/tecnicos', 'POST', { nome: 'Técnico', especialidade: 'Suporte', telefone: '11999990000' }],
        ['/api/tecnicos/1', 'PUT', { nome: 'Técnico', especialidade: 'Suporte', telefone: '11999990000', ativo: 1 }],
        ['/api/clientes/1', 'DELETE'],
        ['/api/equipamentos/1', 'DELETE'],
        ['/api/ordens-servico/1', 'DELETE']
    ]) {
        const resposta = await requisitar(path, {
            method,
            headers: { 'x-csrf-token': token, ...(body ? { 'content-type': 'application/json' } : {}) },
            ...(body ? { body: JSON.stringify(body) } : {})
        });
        assert.equal(resposta.status, 403, `${method} ${path} deve ser recusado para funcionário`);
    }

    assert.equal((await requisitar('/api/servicos')).status, 403);
    const clientesFuncionario = await requisitar('/api/clientes');
    assert.equal(clientesFuncionario.status, 200);
});

test('rotas protegidas recusam sessão ausente e removem sessão de usuário desativado', async () => {
    const semSessao = criarClienteHttp();
    assert.equal((await semSessao('/api/clientes')).status, 401);

    const requisitar = criarClienteHttp();
    const { response: login } = await autenticar(requisitar, funcionario, 'senha-funcionario-segura');
    assert.equal(login.status, 200);
    funcionario.ativo = 0;

    assert.equal((await requisitar('/api/auth/me')).status, 401);
    assert.equal((await requisitar('/api/clientes')).status, 401);
    funcionario.ativo = 1;
});

test('troca de senha e alteração de estado invalidam sessões anteriores mesmo após reativação', async () => {
    const sessaoAntiga = criarClienteHttp();
    const { response: loginAntigo } = await autenticar(sessaoAntiga, funcionario, 'senha-funcionario-segura');
    assert.equal(loginAntigo.status, 200);

    const requisitarAdmin = criarClienteHttp();
    const loginAdmin = await autenticar(requisitarAdmin, admin, 'senha-admin-segura');
    assert.equal(loginAdmin.response.status, 200);
    const csrfAdmin = (await loginAdmin.response.json()).csrfToken;

    const trocaSenha = await requisitarAdmin('/api/usuarios/2', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin },
        body: JSON.stringify({
            nome: funcionario.nome,
            email: funcionario.email,
            perfil: 'funcionario',
            ativo: true,
            senha: 'senha-funcionario-nova'
        })
    });
    assert.equal(trocaSenha.status, 200);
    assert.equal((await sessaoAntiga('/api/auth/me')).status, 401);

    const sessaoNova = criarClienteHttp();
    const loginNovo = await autenticar(sessaoNova, funcionario, 'senha-funcionario-nova');
    assert.equal(loginNovo.response.status, 200);
    assert.equal((await sessaoNova('/api/auth/me')).status, 200);

    for (const ativo of [false, true]) {
        const resposta = await requisitarAdmin('/api/usuarios/2', {
            method: 'PUT',
            headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin },
            body: JSON.stringify({
                nome: funcionario.nome,
                email: funcionario.email,
                perfil: 'funcionario',
                ativo
            })
        });
        assert.equal(resposta.status, 200);
    }
    assert.equal((await sessaoNova('/api/auth/me')).status, 401);
});

test('cookie de sessão usa Secure quando a configuração de produção está habilitada', async t => {
    const app = criarApp({
        sessionStore: new MemorySessionStore(),
        sessionSecret: 'segredo-de-teste-com-entropia-suficiente-123456',
        secureCookies: true
    });
    app.set('trust proxy', 1);
    const servidor = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
        servidor.once('listening', resolve);
        servidor.once('error', reject);
    });
    t.after(() => new Promise((resolve, reject) => servidor.close(erro => erro ? reject(erro) : resolve())));

    const resposta = await fetch(`http://127.0.0.1:${servidor.address().port}/api/auth/csrf`, {
        headers: { 'x-forwarded-proto': 'https' }
    });
    assert.equal(resposta.status, 200);
    const cookie = resposta.headers.get('set-cookie');
    assert.match(cookie, /;\s*secure/i);
    assert.match(cookie, /;\s*httponly/i);
    assert.match(cookie, /samesite=lax/i);
});
