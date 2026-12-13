'use strict';

const crypto = require('node:crypto');
const db = require('../config/database');

const PERFIS = Object.freeze({ ADMIN: 'admin', FUNCIONARIO: 'funcionario' });

function emitirTokenCsrf(req, res) {
    if (!req.session) return res.status(500).json({ mensagem: 'Sessão indisponível.' });
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    return req.session.save(erro => {
        if (erro) return res.status(500).json({ mensagem: 'Não foi possível iniciar a sessão.' });
        return res.status(200).json({ csrfToken: req.session.csrfToken });
    });
}

function protegerCsrf(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const esperado = req.session?.csrfToken;
    const recebido = req.get('x-csrf-token');
    if (typeof esperado !== 'string' || typeof recebido !== 'string') {
        return res.status(403).json({ mensagem: 'Token CSRF ausente ou inválido.' });
    }
    const a = Buffer.from(esperado);
    const b = Buffer.from(recebido);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ mensagem: 'Token CSRF ausente ou inválido.' });
    }
    return next();
}

function exigirAutenticacao(database = db) {
    return async (req, res, next) => {
        const id = req.session?.usuario?.id_usuario;
        if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) {
            return res.status(401).json({ mensagem: 'Autenticação necessária.' });
        }
        try {
            const [usuarios] = await database.query(
                'SELECT id_usuario, nome, email, perfil, session_version FROM usuarios WHERE id_usuario = ? AND ativo = 1 LIMIT 1',
                [id]
            );
            const usuario = usuarios[0];
            const versaoSessao = Number(req.session.usuario.session_version);
            const versaoAtual = Number(usuario?.session_version);
            if (!usuario || !Object.values(PERFIS).includes(usuario.perfil) ||
                !Number.isSafeInteger(versaoSessao) || versaoSessao !== versaoAtual) {
                return req.session.destroy(() => res.status(401).json({ mensagem: 'Autenticação necessária.' }));
            }
            req.session.usuario = {
                id_usuario: Number(usuario.id_usuario),
                nome: usuario.nome,
                email: usuario.email,
                perfil: usuario.perfil,
                session_version: versaoAtual
            };
            req.usuario = req.session.usuario;
            return next();
        } catch (erro) {
            console.error('Falha ao validar sessão do usuário:', erro.code || erro.name);
            return res.status(500).json({ mensagem: 'Não foi possível validar a sessão.' });
        }
    };
}

function permitirPerfis(...perfis) {
    return (req, res, next) => {
        if (!req.usuario || !perfis.includes(req.usuario.perfil)) {
            return res.status(403).json({ mensagem: 'Você não tem permissão para esta operação.' });
        }
        return next();
    };
}

function permitirPorMetodo(regras) {
    return (req, res, next) => {
        const perfis = regras[req.method];
        if (!perfis) return res.status(405).json({ mensagem: 'Método não permitido.' });
        return permitirPerfis(...perfis)(req, res, next);
    };
}

function permitirEscritaCsrf(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    return protegerCsrf(req, res, next);
}

module.exports = {
    PERFIS,
    emitirTokenCsrf,
    protegerCsrf,
    exigirAutenticacao,
    permitirPerfis,
    permitirPorMetodo,
    permitirEscritaCsrf
};
