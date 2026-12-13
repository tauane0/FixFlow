'use strict';

const express = require('express');
const { validarCorpoJson } = require('../middleware/requestValidation');
const { emitirTokenCsrf, protegerCsrf, exigirAutenticacao } = require('../middleware/auth');
const { criarLimitadorLogin } = require('../middleware/loginRateLimit');
const { login, obterSessao, logout } = require('../controllers/authController');

const router = express.Router();
const limitarLogin = criarLimitadorLogin();

router.get('/csrf', emitirTokenCsrf);
router.post('/login', validarCorpoJson, protegerCsrf, limitarLogin, login);
router.get('/me', exigirAutenticacao(), obterSessao);
router.post('/logout', protegerCsrf, logout);

module.exports = router;
