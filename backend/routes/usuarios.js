'use strict';

const express = require('express');
const { validarCorpoJson, validarParametroId } = require('../middleware/requestValidation');
const { PERFIS, exigirAutenticacao, permitirPerfis, permitirEscritaCsrf } = require('../middleware/auth');
const {
    listarUsuarios,
    buscarUsuario,
    cadastrarUsuario,
    atualizarUsuario,
    excluirUsuario
} = require('../controllers/usuariosController');

const router = express.Router();
router.param('id', validarParametroId('id'));
router.use(exigirAutenticacao(), permitirPerfis(PERFIS.ADMIN));
router.get('/', listarUsuarios);
router.get('/:id', buscarUsuario);
router.post('/', permitirEscritaCsrf, validarCorpoJson, cadastrarUsuario);
router.put('/:id', permitirEscritaCsrf, validarCorpoJson, atualizarUsuario);
router.delete('/:id', permitirEscritaCsrf, excluirUsuario);

module.exports = router;
