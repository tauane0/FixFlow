const express = require('express');
const router = express.Router();
const { validarCorpoJson, validarParametroId } = require('../middleware/requestValidation');
const { PERFIS, exigirAutenticacao, permitirPorMetodo, permitirEscritaCsrf } = require('../middleware/auth');

const {
    listarOrdensServico,
    buscarOrdemServicoPorId,
    cadastrarOrdemServico,
    atualizarOrdemServico,
    excluirOrdemServico,
    cancelarOrdemServico
} = require('../controllers/ordensServicoController');

router.param('id', validarParametroId('id'));
router.use(exigirAutenticacao());
router.use(permitirEscritaCsrf);
router.use(permitirPorMetodo({
    GET: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    POST: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    PUT: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    PATCH: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    DELETE: [PERFIS.ADMIN]
}));

router.get('/', listarOrdensServico);
router.get('/:id', buscarOrdemServicoPorId);
router.post('/', validarCorpoJson, cadastrarOrdemServico);
router.put('/:id', validarCorpoJson, atualizarOrdemServico);
router.patch('/:id/cancelar', validarCorpoJson, cancelarOrdemServico);
router.delete('/:id', excluirOrdemServico);

module.exports = router;
