const express = require('express');
const router = express.Router();
const { validarParametroId } = require('../middleware/requestValidation');
const { PERFIS, exigirAutenticacao, permitirPorMetodo } = require('../middleware/auth');

const {
    listarHistorico,
    buscarHistoricoPorOS
} = require('../controllers/historicoOrdemController');

router.param('id_os', validarParametroId('id_os'));
router.use(exigirAutenticacao());
router.use(permitirPorMetodo({ GET: [PERFIS.ADMIN, PERFIS.FUNCIONARIO] }));

router.get('/', listarHistorico);
router.get('/:id_os', buscarHistoricoPorOS);

module.exports = router;
