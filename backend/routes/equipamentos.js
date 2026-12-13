
const express = require('express');
const { validarCorpoJson, validarParametroId } = require('../middleware/requestValidation');
const { PERFIS, exigirAutenticacao, permitirPorMetodo, permitirEscritaCsrf } = require('../middleware/auth');

const router = express.Router();

const {
    listarEquipamentos,
    buscarEquipamentoPorId,
    cadastrarEquipamento,
    atualizarEquipamento,
    excluirEquipamento
} = require('../controllers/equipamentosController');

router.param('id', validarParametroId('id'));
router.use(exigirAutenticacao());
router.use(permitirEscritaCsrf);
router.use(permitirPorMetodo({
    GET: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    POST: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    PUT: [PERFIS.ADMIN, PERFIS.FUNCIONARIO],
    DELETE: [PERFIS.ADMIN]
}));

// Listar todos os equipamentos
router.get('/', listarEquipamentos);

// Buscar equipamento por ID
router.get('/:id', buscarEquipamentoPorId);

// Cadastrar equipamento
router.post('/', validarCorpoJson, cadastrarEquipamento);

// Atualizar equipamento
router.put('/:id', validarCorpoJson, atualizarEquipamento);

// Excluir equipamento
router.delete('/:id', excluirEquipamento);

module.exports = router;
