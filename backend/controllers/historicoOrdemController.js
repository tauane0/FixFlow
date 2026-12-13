
const db = require('../config/database');

// LISTAR TODO O HISTÓRICO
async function listarHistorico(req, res) {
    try {
        const [historico] = await db.query(`
            SELECT
                h.*,
                t.nome AS nome_tecnico
            FROM historico_ordem h
            LEFT JOIN tecnicos t
                ON h.id_tecnico = t.id_tecnico
            ORDER BY h.alterado_em DESC
        `);

        return res.status(200).json(historico);

    } catch (erro) {
        console.error(erro);
        return res.status(500).json({
            mensagem: 'Erro ao listar histórico'
        });
    }
}

// BUSCAR HISTÓRICO DE UMA OS
async function buscarHistoricoPorOS(req, res) {
    try {
        const { id_os } = req.params;

        const [ordens] = await db.query(
            'SELECT id_os FROM ordens_servico WHERE id_os = ?',
            [id_os]
        );

        if (ordens.length === 0) {
            return res.status(404).json({
                mensagem: 'Ordem de serviço não encontrada'
            });
        }

        const [historico] = await db.query(`
            SELECT
                h.*,
                t.nome AS nome_tecnico
            FROM historico_ordem h
            LEFT JOIN tecnicos t
                ON h.id_tecnico = t.id_tecnico
            WHERE h.id_os = ?
            ORDER BY h.alterado_em ASC
        `, [id_os]);

        return res.status(200).json(historico);

    } catch (erro) {
        console.error(erro);
        return res.status(500).json({
            mensagem: 'Erro ao buscar histórico da ordem de serviço'
        });
    }
}

module.exports = {
    listarHistorico,
    buscarHistoricoPorOS
};
