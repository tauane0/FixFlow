
const express = require('express');
const { validarCorpoJson, validarParametroId } = require('../middleware/requestValidation');
const { PERFIS, exigirAutenticacao, permitirPorMetodo, permitirEscritaCsrf } = require('../middleware/auth');
const router = express.Router();

const {
    listarServicos,
    buscarServicoPorId,
    cadastrarServico,
    atualizarServico,
    excluirServico
} = require('../controllers/servicosController');

router.param('id', validarParametroId('id'));
router.use(exigirAutenticacao());
router.use(permitirEscritaCsrf);
router.use(permitirPorMetodo({
    GET: [PERFIS.ADMIN],
    POST: [PERFIS.ADMIN],
    PUT: [PERFIS.ADMIN],
    DELETE: [PERFIS.ADMIN]
}));

// GET - Listar todos os serviços
router.get('/', listarServicos);

// GET - Buscar serviço por ID
router.get('/:id', buscarServicoPorId);

// POST - Cadastrar serviço
router.post('/', validarCorpoJson, cadastrarServico);

// PUT - Atualizar serviço
router.put('/:id', validarCorpoJson, atualizarServico);

// DELETE - Excluir serviço
router.delete('/:id', excluirServico);

module.exports = router;
