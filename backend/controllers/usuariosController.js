'use strict';

const argon2 = require('argon2');
const db = require('../config/database');
const { idPositivoValido, textoObrigatorioValido } = require('../middleware/requestValidation');

const PERFIS = new Set(['admin', 'funcionario']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function emailValido(email) {
    return typeof email === 'string' && Array.from(email).length <= 120 && EMAIL.test(email.trim());
}

function respostaUsuario(usuario) {
    const { senha_hash, ...publico } = usuario;
    return publico;
}

function criarUsuariosController({ database = db, argon = argon2 } = {}) {
    async function listarUsuarios(req, res) {
        try {
            const [usuarios] = await database.query(
                'SELECT id_usuario, nome, email, perfil, ativo, criado_em FROM usuarios ORDER BY id_usuario ASC'
            );
            return res.status(200).json(usuarios);
        } catch (erro) {
            console.error('Falha ao listar usuários:', erro.code || erro.name);
            return res.status(500).json({ mensagem: 'Não foi possível listar usuários.' });
        }
    }

    async function buscarUsuario(req, res) {
        const { id } = req.params;
        if (!idPositivoValido(id)) return res.status(400).json({ mensagem: 'ID de usuário inválido.' });
        try {
            const [usuarios] = await database.query(
                'SELECT id_usuario, nome, email, perfil, ativo, criado_em FROM usuarios WHERE id_usuario = ? LIMIT 1',
                [id]
            );
            if (!usuarios.length) return res.status(404).json({ mensagem: 'Usuário não encontrado.' });
            return res.status(200).json(usuarios[0]);
        } catch (erro) {
            console.error('Falha ao consultar usuário:', erro.code || erro.name);
            return res.status(500).json({ mensagem: 'Não foi possível consultar o usuário.' });
        }
    }

    async function cadastrarUsuario(req, res) {
        const { nome, email, senha, perfil } = req.body || {};
        if (!textoObrigatorioValido(nome) || Array.from(nome.trim()).length > 120 || !emailValido(email) ||
            typeof senha !== 'string' || senha.length < 12 || senha.length > 256 || !PERFIS.has(perfil)) {
            return res.status(400).json({ mensagem: 'Informe nome, e-mail válido, senha com pelo menos 12 caracteres e perfil permitido.' });
        }
        try {
            const hash = await argon.hash(senha, { type: argon.argon2id });
            const [resultado] = await database.query(
                'INSERT INTO usuarios (nome, email, senha_hash, perfil, ativo) VALUES (?, ?, ?, ?, 1)',
                [nome.trim(), email.trim().toLowerCase(), hash, perfil]
            );
            return res.status(201).json({ mensagem: 'Usuário cadastrado.', id_usuario: resultado.insertId });
        } catch (erro) {
            if (erro.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.' });
            console.error('Falha ao cadastrar usuário:', erro.code || erro.name);
            return res.status(500).json({ mensagem: 'Não foi possível cadastrar o usuário.' });
        }
    }

    async function atualizarUsuario(req, res) {
        const { id } = req.params;
        const { nome, email, perfil, ativo, senha } = req.body || {};
        const ativoValido = ativo === true || ativo === false || ativo === 0 || ativo === 1 || ativo === '0' || ativo === '1';
        if (!idPositivoValido(id) || !textoObrigatorioValido(nome) || Array.from(nome.trim()).length > 120 ||
            !emailValido(email) || !PERFIS.has(perfil) || !ativoValido ||
            (senha !== undefined && (typeof senha !== 'string' || senha.length < 12 || senha.length > 256))) {
            return res.status(400).json({ mensagem: 'Dados de usuário inválidos.' });
        }
        const ativoNormalizado = ativo === true || ativo === 1 || ativo === '1' ? 1 : 0;
        if (Number(id) === Number(req.usuario.id_usuario) && (perfil !== 'admin' || ativoNormalizado !== 1)) {
            return res.status(409).json({ mensagem: 'Não é possível desativar ou rebaixar o próprio usuário.' });
        }
        try {
            let hash = null;
            if (senha !== undefined) hash = await argon.hash(senha, { type: argon.argon2id });
            const [resultado] = await database.query(
                `UPDATE usuarios SET
                 session_version = session_version + IF(ativo <> ? OR ? IS NOT NULL, 1, 0),
                 nome = ?, email = ?, perfil = ?, ativo = ?,
                 senha_hash = COALESCE(?, senha_hash) WHERE id_usuario = ?`,
                [ativoNormalizado, hash, nome.trim(), email.trim().toLowerCase(), perfil, ativoNormalizado, hash, id]
            );
            if (!resultado.affectedRows) {
                const [encontrados] = await database.query('SELECT id_usuario FROM usuarios WHERE id_usuario = ?', [id]);
                if (!encontrados.length) return res.status(404).json({ mensagem: 'Usuário não encontrado.' });
            }
            return res.status(200).json({ mensagem: 'Usuário atualizado.' });
        } catch (erro) {
            if (erro.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.' });
            console.error('Falha ao atualizar usuário:', erro.code || erro.name);
            return res.status(500).json({ mensagem: 'Não foi possível atualizar o usuário.' });
        }
    }

    async function excluirUsuario(req, res) {
        const { id } = req.params;
        if (!idPositivoValido(id)) return res.status(400).json({ mensagem: 'ID de usuário inválido.' });
        if (Number(id) === Number(req.usuario.id_usuario)) {
            return res.status(409).json({ mensagem: 'Não é possível desativar o próprio usuário.' });
        }
        try {
            const [resultado] = await database.query(
                'UPDATE usuarios SET ativo = 0, session_version = session_version + 1 WHERE id_usuario = ? AND ativo = 1',
                [id]
            );
            if (!resultado.affectedRows) {
                const [encontrados] = await database.query('SELECT id_usuario FROM usuarios WHERE id_usuario = ?', [id]);
                if (!encontrados.length) return res.status(404).json({ mensagem: 'Usuário não encontrado.' });
            }
            return res.status(200).json({ mensagem: 'Usuário desativado.' });
        } catch (erro) {
            console.error('Falha ao desativar usuário:', erro.code || erro.name);
            return res.status(500).json({ mensagem: 'Não foi possível desativar o usuário.' });
        }
    }

    return { listarUsuarios, buscarUsuario, cadastrarUsuario, atualizarUsuario, excluirUsuario };
}

module.exports = { criarUsuariosController, emailValido, respostaUsuario, ...criarUsuariosController() };
