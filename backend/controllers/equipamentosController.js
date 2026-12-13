
const db = require('../config/database');
const {
    textoObrigatorioValido,
    textoOpcionalValido,
    idPositivoValido,
    textoDentroDoLimite,
    textoOpcionalDentroDoLimite,
    textoOpcionalDentroDoLimiteEmBytes
} = require('../middleware/requestValidation');

// LISTAR TODOS OS EQUIPAMENTOS
const listarEquipamentos = async (req, res) => {
    try {
        const [equipamentos] = await db.query(
            'SELECT * FROM equipamentos ORDER BY id_equipamento ASC'
        );

        res.status(200).json(equipamentos);
    } catch (error) {
        console.error('Erro ao listar equipamentos:', error);

        res.status(500).json({
            mensagem: 'Erro interno ao listar equipamentos'
        });
    }
};

// BUSCAR EQUIPAMENTO POR ID
const buscarEquipamentoPorId = async (req, res) => {
    try {
        const { id } = req.params;

        const [equipamentos] = await db.query(
            'SELECT * FROM equipamentos WHERE id_equipamento = ?',
            [id]
        );

        if (equipamentos.length === 0) {
            return res.status(404).json({
                mensagem: 'Equipamento não encontrado'
            });
        }

        res.status(200).json(equipamentos[0]);
    } catch (error) {
        console.error('Erro ao buscar equipamento:', error);

        res.status(500).json({
            mensagem: 'Erro interno ao buscar equipamento'
        });
    }
};

// CADASTRAR EQUIPAMENTO
const cadastrarEquipamento = async (req, res) => {
    try {
        const {
            id_cliente,
            tipo,
            marca,
            modelo,
            numero_serie,
            observacoes
        } = req.body;

        if (!idPositivoValido(id_cliente) || !textoObrigatorioValido(tipo) ||
            !textoDentroDoLimite(tipo, 80) || !textoObrigatorioValido(marca) ||
            !textoDentroDoLimite(marca, 80) || !textoObrigatorioValido(modelo) ||
            !textoDentroDoLimite(modelo, 100) || !textoOpcionalValido(numero_serie) ||
            !textoOpcionalDentroDoLimite(numero_serie, 100) ||
            !textoOpcionalValido(observacoes) || !textoOpcionalDentroDoLimiteEmBytes(observacoes, 65535)) {
            return res.status(400).json({
                mensagem: 'Informe o cliente, tipo, marca e modelo'
            });
        }

        const [clientes] = await db.query(
            'SELECT id_cliente FROM clientes WHERE id_cliente = ?',
            [id_cliente]
        );

        if (clientes.length === 0) {
            return res.status(404).json({
                mensagem: 'Cliente não encontrado'
            });
        }

        const [resultado] = await db.query(
            `INSERT INTO equipamentos
            (id_cliente, tipo, marca, modelo, numero_serie, observacoes)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                id_cliente,
                tipo,
                marca,
                modelo,
                numero_serie || null,
                observacoes || null
            ]
        );

        res.status(201).json({
            mensagem: 'Equipamento cadastrado com sucesso',
            id_equipamento: resultado.insertId
        });
    } catch (error) {
        console.error('Erro ao cadastrar equipamento:', error);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensagem: 'Este número de série já está cadastrado'
            });
        }

        res.status(500).json({
            mensagem: 'Erro interno ao cadastrar equipamento'
        });
    }
};

// ATUALIZAR EQUIPAMENTO
const atualizarEquipamento = async (req, res) => {
    try {
        const { id } = req.params;

        const {
            id_cliente,
            tipo,
            marca,
            modelo,
            numero_serie,
            observacoes
        } = req.body;

        if (!idPositivoValido(id_cliente) || !textoObrigatorioValido(tipo) ||
            !textoDentroDoLimite(tipo, 80) || !textoObrigatorioValido(marca) ||
            !textoDentroDoLimite(marca, 80) || !textoObrigatorioValido(modelo) ||
            !textoDentroDoLimite(modelo, 100) || !textoOpcionalValido(numero_serie) ||
            !textoOpcionalDentroDoLimite(numero_serie, 100) ||
            !textoOpcionalValido(observacoes) || !textoOpcionalDentroDoLimiteEmBytes(observacoes, 65535)) {
            return res.status(400).json({
                mensagem: 'Informe o cliente, tipo, marca e modelo'
            });
        }

        const [equipamentos] = await db.query(
            'SELECT id_equipamento FROM equipamentos WHERE id_equipamento = ?',
            [id]
        );

        if (equipamentos.length === 0) {
            return res.status(404).json({
                mensagem: 'Equipamento não encontrado'
            });
        }

        const [clientes] = await db.query(
            'SELECT id_cliente FROM clientes WHERE id_cliente = ?',
            [id_cliente]
        );

        if (clientes.length === 0) {
            return res.status(404).json({
                mensagem: 'Cliente não encontrado'
            });
        }

        const [resultado] = await db.query(
            `UPDATE equipamentos
            SET id_cliente = ?, tipo = ?, marca = ?, modelo = ?,
                numero_serie = ?, observacoes = ?
            WHERE id_equipamento = ?`,
            [
                id_cliente,
                tipo,
                marca,
                modelo,
                numero_serie || null,
                observacoes || null,
                id
            ]
        );

        if (!resultado.affectedRows) {
            const [equipamentosAtuais] = await db.query(
                'SELECT id_equipamento FROM equipamentos WHERE id_equipamento = ?',
                [id]
            );
            if (equipamentosAtuais.length === 0) {
                return res.status(404).json({
                    mensagem: 'Equipamento não encontrado'
                });
            }
        }

        res.status(200).json({
            mensagem: 'Equipamento atualizado com sucesso'
        });
    } catch (error) {
        console.error('Erro ao atualizar equipamento:', error);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensagem: 'Este número de série já está cadastrado em outro equipamento'
            });
        }

        res.status(500).json({
            mensagem: 'Erro interno ao atualizar equipamento'
        });
    }
};

// EXCLUIR EQUIPAMENTO
const excluirEquipamento = async (req, res) => {
    try {
        const { id } = req.params;

        const [resultado] = await db.query(
            'DELETE FROM equipamentos WHERE id_equipamento = ?',
            [id]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensagem: 'Equipamento não encontrado'
            });
        }

        res.status(200).json({
            mensagem: 'Equipamento excluído com sucesso'
        });
    } catch (error) {
        console.error('Erro ao excluir equipamento:', error);

        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                mensagem: 'Não é possível excluir este equipamento porque ele está vinculado a uma ordem de serviço'
            });
        }

        res.status(500).json({
            mensagem: 'Erro interno ao excluir equipamento'
        });
    }
};

module.exports = {
    listarEquipamentos,
    buscarEquipamentoPorId,
    cadastrarEquipamento,
    atualizarEquipamento,
    excluirEquipamento
};
