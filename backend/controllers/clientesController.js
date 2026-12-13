
const db = require('../config/database');
const {
    textoObrigatorioValido,
    textoOpcionalValido,
    textoDentroDoLimite,
    textoOpcionalDentroDoLimite,
    emailOpcionalValido
} = require('../middleware/requestValidation');

async function listarClientes(req, res) {
    try {
        const [clientes] = await db.query(
            'SELECT * FROM clientes ORDER BY id_cliente ASC'
        );

        res.status(200).json(clientes);

    } catch (erro) {
        console.error('Erro ao listar clientes:', erro);

        res.status(500).json({
            erro: 'Erro interno ao buscar clientes'
        });
    }
}

async function buscarClientePorId(req, res) {
    try {
        const { id } = req.params;

        const [clientes] = await db.query(
            'SELECT * FROM clientes WHERE id_cliente = ?',
            [id]
        );

        if (clientes.length === 0) {
            return res.status(404).json({
                erro: 'Cliente não encontrado'
            });
        }

        res.status(200).json(clientes[0]);

    } catch (erro) {
        console.error('Erro ao buscar cliente:', erro);

        res.status(500).json({
            erro: 'Erro interno ao buscar cliente'
        });
    }
}

async function cadastrarCliente(req, res) {
    try {
        const { nome, telefone, email } = req.body;

        if (!textoObrigatorioValido(nome) || !textoDentroDoLimite(nome, 120) ||
            !textoObrigatorioValido(telefone) || !textoDentroDoLimite(telefone, 20) ||
            !textoOpcionalValido(email) || !textoOpcionalDentroDoLimite(email, 120) ||
            !emailOpcionalValido(email)) {
            return res.status(400).json({
                erro: 'Nome e telefone são obrigatórios'
            });
        }

        const [resultado] = await db.query(
            'INSERT INTO clientes (nome, telefone, email) VALUES (?, ?, ?)',
            [nome, telefone, email || null]
        );

        res.status(201).json({
            mensagem: 'Cliente cadastrado com sucesso!',
            id_cliente: resultado.insertId
        });

    } catch (erro) {
        if (erro.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                erro: 'Este e-mail já está cadastrado.'
            });
        }

        console.error('Erro ao cadastrar cliente:', erro);

        res.status(500).json({
            erro: 'Erro interno ao cadastrar cliente'
        });
    }
}

async function atualizarCliente(req, res) {
    try {
        const { id } = req.params;
        const { nome, telefone, email } = req.body;

        if (!textoObrigatorioValido(nome) || !textoDentroDoLimite(nome, 120) ||
            !textoObrigatorioValido(telefone) || !textoDentroDoLimite(telefone, 20) ||
            !textoOpcionalValido(email) || !textoOpcionalDentroDoLimite(email, 120) ||
            !emailOpcionalValido(email)) {
            return res.status(400).json({
                erro: 'Nome e telefone são obrigatórios'
            });
        }

        const [resultado] = await db.query(
            'UPDATE clientes SET nome = ?, telefone = ?, email = ? WHERE id_cliente = ?',
            [nome, telefone, email || null, id]
        );

        let registroExiste = resultado.affectedRows > 0;
        if (!registroExiste) {
            const [clientes] = await db.query(
                'SELECT id_cliente FROM clientes WHERE id_cliente = ?',
                [id]
            );
            registroExiste = clientes.length > 0;
        }

        if (!registroExiste) {
            return res.status(404).json({
                erro: 'Cliente não encontrado'
            });
        }

        res.status(200).json({
            mensagem: 'Cliente atualizado com sucesso!'
        });

    } catch (erro) {
        if (erro.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                erro: 'Este email ja esta cadastrado por outro cliente.'
            });
        }

        console.error('Erro ao atualizar cliente:', erro);

        res.status(500).json({
            erro: 'Erro interno ao atualizar cliente'
        });
    }
}

async function excluirCliente(req, res) {
    try {
        const { id } = req.params;

        const [resultado] = await db.query(
            'DELETE FROM clientes WHERE id_cliente = ?',
            [id]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                erro: 'Cliente não encontrado'
            });
        }

        res.status(200).json({
            mensagem: 'Cliente excluído com sucesso!'
        });

    } catch (erro) {
        if (erro.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                erro: 'Não é possível excluir este cliente porque ele possui registros vinculados.'
            });
        }

        console.error('Erro ao excluir cliente:', erro);

        res.status(500).json({
            erro: 'Erro interno ao excluir cliente'
        });
    }
}

module.exports = {
    listarClientes,
    buscarClientePorId,
    cadastrarCliente,
    atualizarCliente,
    excluirCliente
};
