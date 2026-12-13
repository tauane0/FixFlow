
const express = require('express');
const router = express.Router();
const { validarCorpoJson, validarParametroId } = require('../middleware/requestValidation');
const { PERFIS, exigirAutenticacao, permitirPorMetodo, permitirEscritaCsrf } = require('../middleware/auth');

const {
    listarClientes,
    buscarClientePorId,
    cadastrarCliente,
    atualizarCliente,
    excluirCliente
} = require('../controllers/clientesController');

router.param('id', validarParametroId('id'));
router.use(exigirAutenticacao());
router.use(permitirEscritaCsrf);
router.use(permitirPorMetodo({
    GET: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    POST: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    PUT: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    DELETE: [PERFIS.ADMIN]
}));

router.get('/', listarClientes);
router.get('/:id', buscarClientePorId);
router.post('/', validarCorpoJson, cadastrarCliente);
router.put('/:id', validarCorpoJson, atualizarCliente);
router.delete('/:id', excluirCliente);

module.exports = router;
