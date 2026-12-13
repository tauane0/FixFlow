
const db = require('../config/database');
const {
    textoObrigatorioValido,
    textoOpcionalValido,
    textoDentroDoLimite,
    textoOpcionalDentroDoLimiteEmBytes,
    decimal10_2Valido,
    flagAtivoValida
} = require('../middleware/requestValidation');

// LISTAR TODOS OS SERVIÇOS
async function listarServicos(req, res) {
    try {
        const [servicos] = await db.query(
            'SELECT * FROM servicos ORDER BY id_servico ASC'
        );

        return res.status(200).json(servicos);

    } catch (erro) {
        console.error('Erro ao listar serviços:', erro);
        return res.status(500).json({
            mensagem: 'Erro interno ao listar serviços'
        });
    }
}

// BUSCAR SERVIÇO POR ID
async function buscarServicoPorId(req, res) {
    try {
        const { id } = req.params;

        const [servicos] = await db.query(
            'SELECT * FROM servicos WHERE id_servico = ?',
            [id]
        );

        if (servicos.length === 0) {
            return res.status(404).json({
                mensagem: 'Serviço não encontrado'
            });
        }

        return res.status(200).json(servicos[0]);

    } catch (erro) {
        console.error('Erro ao buscar serviço:', erro);
        return res.status(500).json({
            mensagem: 'Erro interno ao buscar serviço'
        });
    }
}

// CADASTRAR SERVIÇO
async function cadastrarServico(req, res) {
    try {
        const { nome, descricao, preco_base, ativo } = req.body;

        if (!textoObrigatorioValido(nome) || !textoDentroDoLimite(nome, 120) ||
            preco_base === undefined || preco_base === null || !textoOpcionalValido(descricao) ||
            !textoOpcionalDentroDoLimiteEmBytes(descricao, 65535)) {
            return res.status(400).json({
                mensagem: 'Nome e preço base são obrigatórios'
            });
        }

        if (!flagAtivoValida(ativo)) {
            return res.status(400).json({ mensagem: 'O campo ativo deve ser booleano, 0 ou 1' });
        }

        const preco = Number(preco_base);

        if (!decimal10_2Valido(preco_base) || !Number.isFinite(preco)) {
            return res.status(400).json({
                mensagem: 'O preço base deve estar entre 0 e 99.999.999,99'
            });
        }

        const [resultado] = await db.query(
            `INSERT INTO servicos
            (nome, descricao, preco_base, ativo)
            VALUES (?, ?, ?, ?)`,
            [
                nome,
                descricao || null,
                preco,
                ativo ?? 1
            ]
        );

        return res.status(201).json({
            mensagem: 'Serviço cadastrado com sucesso',
            id_servico: resultado.insertId
        });

    } catch (erro) {
        console.error('Erro ao cadastrar serviço:', erro);
        return res.status(500).json({
            mensagem: 'Erro interno ao cadastrar serviço'
        });
    }
}

// ATUALIZAR SERVIÇO
async function atualizarServico(req, res) {
    try {
        const { id } = req.params;
        const { nome, descricao, preco_base, ativo } = req.body;

        if (!textoObrigatorioValido(nome) || !textoDentroDoLimite(nome, 120) ||
            preco_base === undefined || preco_base === null || !textoOpcionalValido(descricao) ||
            !textoOpcionalDentroDoLimiteEmBytes(descricao, 65535)) {
            return res.status(400).json({
                mensagem: 'Nome e preço base são obrigatórios'
            });
        }

        if (!flagAtivoValida(ativo)) {
            return res.status(400).json({ mensagem: 'O campo ativo deve ser booleano, 0 ou 1' });
        }

        const preco = Number(preco_base);

        if (!decimal10_2Valido(preco_base) || !Number.isFinite(preco)) {
            return res.status(400).json({
                mensagem: 'O preço base deve estar entre 0 e 99.999.999,99'
            });
        }

        const [resultado] = await db.query(
            `UPDATE servicos
            SET nome = ?,
                descricao = ?,
                preco_base = ?,
                ativo = ?
            WHERE id_servico = ?`,
            [
                nome,
                descricao || null,
                preco,
                ativo ?? 1,
                id
            ]
        );

        let registroExiste = resultado.affectedRows > 0;
        if (!registroExiste) {
            const [servicos] = await db.query(
                'SELECT id_servico FROM servicos WHERE id_servico = ?',
                [id]
            );
            registroExiste = servicos.length > 0;
        }

        if (!registroExiste) {
            return res.status(404).json({
                mensagem: 'Serviço não encontrado'
            });
        }

        return res.status(200).json({
            mensagem: 'Serviço atualizado com sucesso'
        });

    } catch (erro) {
        console.error('Erro ao atualizar serviço:', erro);
        return res.status(500).json({
            mensagem: 'Erro interno ao atualizar serviço'
        });
    }
}

// EXCLUIR SERVIÇO
async function excluirServico(req, res) {
    try {
        const { id } = req.params;

        const [resultado] = await db.query(
            'DELETE FROM servicos WHERE id_servico = ?',
            [id]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensagem: 'Serviço não encontrado'
            });
        }

        return res.status(200).json({
            mensagem: 'Serviço excluído com sucesso'
        });

    } catch (erro) {
        console.error('Erro ao excluir serviço:', erro);

        if (erro.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                mensagem: 'Não é possível excluir este serviço porque ele está vinculado a uma ordem de serviço'
            });
        }

        return res.status(500).json({
            mensagem: 'Erro interno ao excluir serviço'
        });
    }
}

module.exports = {
    listarServicos,
    buscarServicoPorId,
    cadastrarServico,
    atualizarServico,
    excluirServico
};
