
const express = require('express');
const { validarCorpoJson, validarParametroId } = require('../middleware/requestValidation');
const { PERFIS, exigirAutenticacao, permitirPorMetodo, permitirEscritaCsrf } = require('../middleware/auth');
const router = express.Router();

const {
    listarTecnicos,
    buscarTecnicoPorId,
    cadastrarTecnico,
    atualizarTecnico,
    excluirTecnico
} = require('../controllers/tecnicosController');

router.param('id', validarParametroId('id'));
router.use(exigirAutenticacao());
router.use(permitirEscritaCsrf);
router.use(permitirPorMetodo({
    GET: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    POST: [PERFIS.ADMIN],
    PUT: [PERFIS.ADMIN],
    DELETE: [PERFIS.ADMIN]
}));

router.get('/', listarTecnicos);
router.get('/:id', buscarTecnicoPorId);
router.post('/', validarCorpoJson, cadastrarTecnico);
router.put('/:id', validarCorpoJson, atualizarTecnico);
router.delete('/:id', excluirTecnico);

module.exports = router;
