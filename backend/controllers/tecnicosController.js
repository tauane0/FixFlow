
const db = require('../config/database');
const {
    textoObrigatorioValido,
    textoOpcionalValido,
    textoDentroDoLimite,
    textoOpcionalDentroDoLimite,
    emailOpcionalValido,
    flagAtivoValida
} = require('../middleware/requestValidation');

async function listarTecnicos(req, res) {
    try {
        const [tecnicos] = await db.query(
            'SELECT * FROM tecnicos ORDER BY id_tecnico ASC'
        );

        res.status(200).json(tecnicos);

    } catch (erro) {
        console.error('Erro ao listar técnicos:', erro);

        res.status(500).json({
            erro: 'Erro interno ao buscar técnicos'
        });
    }
}

async function buscarTecnicoPorId(req, res) {
    try {
        const { id } = req.params;

        const [tecnicos] = await db.query(
            'SELECT * FROM tecnicos WHERE id_tecnico = ?',
            [id]
        );

        if (tecnicos.length === 0) {
            return res.status(404).json({
                erro: 'Técnico não encontrado'
            });
        }

        res.status(200).json(tecnicos[0]);

    } catch (erro) {
        console.error('Erro ao buscar técnico:', erro);

        res.status(500).json({
            erro: 'Erro interno ao buscar técnico'
        });
    }
}

async function cadastrarTecnico(req, res) {
    try {
        const { nome, especialidade, telefone, email } = req.body;

        if (!textoObrigatorioValido(nome) || !textoDentroDoLimite(nome, 120) ||
            !textoObrigatorioValido(especialidade) || !textoDentroDoLimite(especialidade, 100) ||
            !textoObrigatorioValido(telefone) || !textoDentroDoLimite(telefone, 20) ||
            !textoOpcionalValido(email) || !textoOpcionalDentroDoLimite(email, 120) ||
            !emailOpcionalValido(email)) {
            return res.status(400).json({
                erro: 'Nome, especialidade e telefone são obrigatórios'
            });
        }

        const [resultado] = await db.query(
            'INSERT INTO tecnicos (nome, especialidade, telefone, email) VALUES (?, ?, ?, ?)',
            [nome, especialidade, telefone, email || null]
        );

        res.status(201).json({
            mensagem: 'Técnico cadastrado com sucesso!',
            id_tecnico: resultado.insertId
        });

    } catch (erro) {
        if (erro.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                erro: 'Este e-mail já está cadastrado.'
            });
        }

        console.error('Erro ao cadastrar técnico:', erro);

        res.status(500).json({
            erro: 'Erro interno ao cadastrar técnico'
        });
    }
}

async function atualizarTecnico(req, res) {
    try {
        const { id } = req.params;
        const { nome, especialidade, telefone, email, ativo } = req.body;

        if (!textoObrigatorioValido(nome) || !textoDentroDoLimite(nome, 120) ||
            !textoObrigatorioValido(especialidade) || !textoDentroDoLimite(especialidade, 100) ||
            !textoObrigatorioValido(telefone) || !textoDentroDoLimite(telefone, 20) ||
            !textoOpcionalValido(email) || !textoOpcionalDentroDoLimite(email, 120) ||
            !emailOpcionalValido(email)) {
            return res.status(400).json({
                erro: 'Nome, especialidade e telefone são obrigatórios'
            });
        }

        if (!flagAtivoValida(ativo)) {
            return res.status(400).json({ erro: 'O campo ativo deve ser booleano, 0 ou 1' });
        }

        const [resultado] = await db.query(
            'UPDATE tecnicos SET nome = ?, especialidade = ?, telefone = ?, email = ?, ativo = ? WHERE id_tecnico = ?',
            [nome, especialidade, telefone, email || null, ativo ?? 1, id]
        );

        let registroExiste = resultado.affectedRows > 0;
        if (!registroExiste) {
            const [tecnicos] = await db.query(
                'SELECT id_tecnico FROM tecnicos WHERE id_tecnico = ?',
                [id]
            );
            registroExiste = tecnicos.length > 0;
        }

        if (!registroExiste) {
            return res.status(404).json({
                erro: 'Técnico não encontrado'
            });
        }

        res.status(200).json({
            mensagem: 'Técnico atualizado com sucesso!'
        });

    } catch (erro) {
        if (erro.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                erro: 'Este e-mail já está sendo utilizado por outro técnico.'
            });
        }

        console.error('Erro ao atualizar técnico:', erro);

        res.status(500).json({
            erro: 'Erro interno ao atualizar técnico'
        });
    }
}

async function excluirTecnico(req, res) {
    try {
        const { id } = req.params;

        const [resultado] = await db.query(
            'DELETE FROM tecnicos WHERE id_tecnico = ?',
            [id]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                erro: 'Técnico não encontrado'
            });
        }

        res.status(200).json({
            mensagem: 'Técnico excluído com sucesso!'
        });

    } catch (erro) {
        if (erro.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                erro: 'Não é possível excluir este técnico porque ele possui registros vinculados.'
            });
        }

        console.error('Erro ao excluir técnico:', erro);

        res.status(500).json({
            erro: 'Erro interno ao excluir técnico'
        });
    }
}

module.exports = {
    listarTecnicos,
    buscarTecnicoPorId,
    cadastrarTecnico,
    atualizarTecnico,
    excluirTecnico
};
