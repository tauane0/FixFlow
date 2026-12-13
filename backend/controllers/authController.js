'use strict';

const crypto = require('node:crypto');
const argon2 = require('argon2');
const db = require('../config/database');

const COOKIE_NAME = 'fixflow.sid';
const DUMMY_PASSWORD_HASH = '$argon2id$v=19$m=65536,t=3,p=4$PC8jsX9WXZeilweBwmQF2Q$RFv6OU3bYAASvJCFGJxkE38BJkzkvOFFzvQgS7CiJ5k';

function criarAuthController({ database = db, argon = argon2 } = {}) {
    async function login(req, res) {
        const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const senha = req.body?.senha;
        if (!email || email.length > 120 || typeof senha !== 'string' || !senha || senha.length > 256) {
            return res.status(400).json({ mensagem: 'Informe um e-mail e uma senha válidos.' });
        }

        try {
            const [usuarios] = await database.query(
                `SELECT id_usuario, nome, email, senha_hash, perfil, session_version
                 FROM usuarios WHERE email = ? AND ativo = 1 LIMIT 1`,
                [email]
            );
            const usuario = usuarios[0];
            const contaElegivel = Boolean(
                usuario?.senha_hash && usuario.perfil && ['admin', 'funcionario'].includes(usuario.perfil)
            );
            let senhaValida = false;
            try {
                senhaValida = await argon.verify(
                    contaElegivel ? usuario.senha_hash : DUMMY_PASSWORD_HASH,
                    senha
                );
            } catch {
                senhaValida = false;
            }

            if (!contaElegivel || !senhaValida) {
                req.registrarFalhaLogin?.();
                return res.status(401).json({ mensagem: 'E-mail ou senha inválidos.' });
            }

            await new Promise((resolve, reject) => {
                req.session.regenerate(erro => erro ? reject(erro) : resolve());
            });
            req.session.usuario = {
                id_usuario: Number(usuario.id_usuario),
                nome: usuario.nome,
                email: usuario.email,
                perfil: usuario.perfil,
                session_version: Number(usuario.session_version)
            };
            req.session.csrfToken = crypto.randomBytes(32).toString('hex');
            await new Promise((resolve, reject) => {
                req.session.save(erro => erro ? reject(erro) : resolve());
            });
            req.limparFalhasLogin?.();
            return res.status(200).json({ usuario: req.session.usuario, csrfToken: req.session.csrfToken });
        } catch (erro) {
            console.error('Falha no login:', erro.code || erro.name);
            return res.status(500).json({ mensagem: 'Não foi possível autenticar neste momento.' });
        }
    }

    function obterSessao(req, res) {
        return res.status(200).json({ usuario: req.usuario });
    }

    function logout(req, res) {
        return req.session.destroy(erro => {
            if (erro) {
                console.error('Falha ao encerrar sessão:', erro.code || erro.name);
                return res.status(500).json({ mensagem: 'Não foi possível encerrar a sessão.' });
            }
            res.clearCookie(COOKIE_NAME, {
                httpOnly: true,
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                path: '/'
            });
            return res.status(200).json({ mensagem: 'Sessão encerrada.' });
        });
    }

    return { login, obterSessao, logout };
}

module.exports = { criarAuthController, COOKIE_NAME, ...criarAuthController() };
