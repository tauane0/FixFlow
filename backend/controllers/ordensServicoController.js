const db = require('../config/database');
const crypto = require('node:crypto');
const {
    textoObrigatorioValido,
    textoOpcionalValido,
    idPositivoValido,
    decimal10_2Valido,
    textoDentroDoLimiteEmBytes,
    textoOpcionalDentroDoLimiteEmBytes
} = require('../middleware/requestValidation');

const STATUS_VALIDOS = ['Aberta', 'Concluída', 'Em diagnóstico', 'Cancelada'];

function idValido(id) {
    return idPositivoValido(id);
}

function valorValido(valor) {
    return decimal10_2Valido(valor);
}

function erroChaveEstrangeira(erro) {
    return erro.code === 'ER_ROW_IS_REFERENCED_2' ||
        erro.code === 'ER_NO_REFERENCED_ROW_2';
}

function criarGerenciadorTransacao(conexao) {
    let iniciada = false;
    let descartarConexao = false;

    return {
        get iniciada() {
            return iniciada;
        },
        get descartarConexao() {
            return descartarConexao;
        },
        async iniciar() {
            try {
                await conexao.beginTransaction();
                iniciada = true;
            } catch (erro) {
                // O servidor pode ter iniciado a transação sem que a confirmação chegasse.
                descartarConexao = true;
                throw erro;
            }
        },
        async rollback() {
            if (!iniciada) return;

            try {
                await conexao.rollback();
            } catch (erro) {
                descartarConexao = true;
                iniciada = false;
                try {
                    console.error('Erro ao executar ROLLBACK:', erro);
                } catch (erroLog) {
                    // A falha do logger não pode ocultar o erro original da operação.
                }
                return;
            }

            iniciada = false;
        },
        async commit() {
            try {
                await conexao.commit();
                iniciada = false;
            } catch (erro) {
                // O COMMIT pode ter sido confirmado no servidor antes da falha de comunicação.
                iniciada = false;
                descartarConexao = true;
                throw erro;
            }
        }
    };
}

function finalizarConexao(conexao, descartarConexao) {
    if (!conexao) return;

    try {
        if (descartarConexao) {
            conexao.destroy();
        } else {
            conexao.release();
        }
    } catch (erro) {
        console.error('Erro ao finalizar conexão com o banco:', erro);
    }
}

function obterChaveIdempotencia(req) {
    const valor = typeof req.get === 'function'
        ? req.get('Idempotency-Key')
        : req.headers?.['idempotency-key'];

    if (typeof valor !== 'string' || valor.trim().length === 0) return null;
    if (Buffer.byteLength(valor, 'utf8') > 128) return null;
    return valor;
}

function serializarCanonico(valor) {
    if (Array.isArray(valor)) {
        return `[${valor.map(item => serializarCanonico(item)).join(',')}]`;
    }
    if (valor && typeof valor === 'object') {
        if (valor instanceof Date) return JSON.stringify(valor.toISOString());
        const propriedades = Object.keys(valor).sort();
        return `{${propriedades.map(chave =>
            `${JSON.stringify(chave)}:${serializarCanonico(valor[chave])}`
        ).join(',')}}`;
    }
    return JSON.stringify(valor);
}

function fingerprintCadastro(campos) {
    return crypto.createHash('sha256')
        .update(serializarCanonico(campos), 'utf8')
        .digest();
}

function fingerprintsIguais(a, b) {
    const fingerprintBanco = Buffer.isBuffer(a) ? a : Buffer.from(a || []);
    const fingerprintCalculado = Buffer.isBuffer(b) ? b : Buffer.from(b || []);
    return fingerprintBanco.length === fingerprintCalculado.length &&
        crypto.timingSafeEqual(fingerprintBanco, fingerprintCalculado);
}

async function consultarResultadoIdempotente(chave, fingerprint, res) {
    try {
        const [registros] = await db.query(
            'SELECT fingerprint, id_os FROM idempotencia_ordem WHERE chave = ?',
            [chave]
        );
        const registro = registros[0];

        if (!registro) {
            return res.status(500).json({ mensagem: 'Erro interno ao verificar a chave de idempotência' });
        }
        if (!fingerprintsIguais(registro.fingerprint, fingerprint)) {
            return res.status(409).json({ mensagem: 'A chave de idempotência já foi utilizada com outro payload' });
        }
        if (registro.id_os === null || registro.id_os === undefined) {
            console.error('Registro de idempotência confirmado sem id_os:', chave);
            return res.status(500).json({ mensagem: 'Registro de idempotência inconsistente' });
        }

        return res.status(201).json({
            mensagem: 'Ordem de serviço cadastrada com sucesso',
            id_os: registro.id_os
        });
    } catch (erro) {
        console.error('Erro ao consultar chave de idempotência:', erro);
        return res.status(500).json({ mensagem: 'Erro ao verificar a chave de idempotência' });
    }
}

async function listarOrdensServico(req, res) {
    try {
        const [ordens] = await db.query(
            'SELECT * FROM ordens_servico ORDER BY id_os ASC'
        );

        return res.status(200).json(ordens);
    } catch (erro) {
        console.error('Erro ao listar ordens de serviço:', erro);
        return res.status(500).json({ mensagem: 'Erro interno ao listar ordens de serviço' });
    }
}

async function buscarOrdemServicoPorId(req, res) {
    try {
        const { id } = req.params;

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID da ordem de serviço inválido' });
        }

        const [ordens] = await db.query(
            'SELECT * FROM ordens_servico WHERE id_os = ?',
            [id]
        );

        if (ordens.length === 0) {
            return res.status(404).json({ mensagem: 'Ordem de serviço não encontrada' });
        }

        return res.status(200).json(ordens[0]);
    } catch (erro) {
        console.error('Erro ao buscar ordem de serviço:', erro);
        return res.status(500).json({ mensagem: 'Erro interno ao buscar ordem de serviço' });
    }
}

async function cadastrarOrdemServico(req, res) {
    let conexao;
    let transacao;
    let chaveIdempotencia;
    let fingerprint;

    try {
        chaveIdempotencia = obterChaveIdempotencia(req);
        if (!chaveIdempotencia) {
            return res.status(400).json({ mensagem: 'O header Idempotency-Key é obrigatório e deve ter no máximo 128 bytes' });
        }

        const {
            id_equipamento,
            id_tecnico,
            descricao_problema,
            diagnostico,
            solucao,
            status,
            valor_estimado,
            observacao
        } = req.body || {};

        if (!idValido(id_equipamento) || !textoObrigatorioValido(descricao_problema) ||
            !textoDentroDoLimiteEmBytes(descricao_problema, 65535)) {
            return res.status(400).json({ mensagem: 'Equipamento e descrição do problema são obrigatórios e válidos' });
        }

        if (!textoOpcionalValido(diagnostico) || !textoOpcionalValido(solucao) ||
            !textoOpcionalValido(observacao) ||
            !textoOpcionalDentroDoLimiteEmBytes(diagnostico, 65535) ||
            !textoOpcionalDentroDoLimiteEmBytes(solucao, 65535) ||
            !textoOpcionalDentroDoLimiteEmBytes(observacao, 65535)) {
            return res.status(400).json({ mensagem: 'Diagnóstico, solução e observação devem ser textos' });
        }

        if (id_tecnico !== null && id_tecnico !== undefined && id_tecnico !== '' && !idValido(id_tecnico)) {
            return res.status(400).json({ mensagem: 'ID do técnico inválido' });
        }

        const valor = valor_estimado ?? 0;
        if (!valorValido(valor)) {
            return res.status(400).json({ mensagem: 'O valor estimado deve estar entre 0 e 99.999.999,99' });
        }

        const statusFinal = status ?? 'Aberta';
        if (!STATUS_VALIDOS.includes(statusFinal)) {
            return res.status(400).json({ mensagem: 'Status inválido. Use: Aberta, Concluída, Em diagnóstico ou Cancelada' });
        }
        if (statusFinal === 'Cancelada') {
            return res.status(400).json({ mensagem: 'Uma ordem não pode ser cadastrada diretamente como Cancelada' });
        }

        const parametrosCadastro = [
            id_equipamento,
            id_tecnico || null,
            String(descricao_problema).trim(),
            diagnostico || null,
            solucao || null,
            statusFinal,
            Number(valor),
            observacao || 'Ordem de serviço criada.'
        ];
        fingerprint = fingerprintCadastro({
            id_equipamento: parametrosCadastro[0],
            id_tecnico: parametrosCadastro[1],
            descricao_problema: parametrosCadastro[2],
            diagnostico: parametrosCadastro[3],
            solucao: parametrosCadastro[4],
            status: parametrosCadastro[5],
            valor_estimado: parametrosCadastro[6],
            observacao: parametrosCadastro[7]
        });

        conexao = await db.getConnection();
        transacao = criarGerenciadorTransacao(conexao);
        await transacao.iniciar();

        try {
            await conexao.query(
                'INSERT INTO idempotencia_ordem (chave, fingerprint) VALUES (?, ?)',
                [chaveIdempotencia, fingerprint]
            );
        } catch (erroReserva) {
            if (erroReserva.code !== 'ER_DUP_ENTRY') throw erroReserva;

            await transacao.rollback();
            finalizarConexao(conexao, transacao.descartarConexao);
            conexao = null;
            transacao = null;
            return await consultarResultadoIdempotente(chaveIdempotencia, fingerprint, res);
        }

        const [equipamentos] = await conexao.query(
            'SELECT id_equipamento FROM equipamentos WHERE id_equipamento = ?',
            [id_equipamento]
        );

        if (equipamentos.length === 0) {
            await transacao.rollback();
            return res.status(404).json({ mensagem: 'Equipamento não encontrado' });
        }

        if (id_tecnico !== null && id_tecnico !== undefined && id_tecnico !== '') {
            const [tecnicos] = await conexao.query(
                'SELECT id_tecnico FROM tecnicos WHERE id_tecnico = ?',
                [id_tecnico]
            );

            if (tecnicos.length === 0) {
                await transacao.rollback();
                return res.status(404).json({ mensagem: 'Técnico não encontrado' });
            }
        }

        const dataConclusao = statusFinal === 'Concluída' ? new Date() : null;
        const [resultado] = await conexao.query(`
            INSERT INTO ordens_servico (
                id_equipamento, id_tecnico, descricao_problema, diagnostico,
                solucao, status, valor_estimado, data_conclusao
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            ...parametrosCadastro.slice(0, 7),
            dataConclusao
        ]);

        const id_os = resultado.insertId;
        await conexao.query(`
            INSERT INTO historico_ordem (
                id_os, status_anterior, status_novo, observacao, id_tecnico
            ) VALUES (?, ?, ?, ?, ?)
        `, [
            id_os,
            null,
            statusFinal,
            parametrosCadastro[7],
            parametrosCadastro[1]
        ]);

        const [reservaAtualizada] = await conexao.query(
            'UPDATE idempotencia_ordem SET id_os = ? WHERE chave = ?',
            [id_os, chaveIdempotencia]
        );
        if (reservaAtualizada.affectedRows !== 1) {
            throw new Error('A reserva de idempotência não foi atualizada');
        }

        await transacao.commit();

        return res.status(201).json({
            mensagem: 'Ordem de serviço cadastrada com sucesso',
            id_os
        });
    } catch (erro) {
        if (transacao?.iniciada) {
            await transacao.rollback();
        }

        console.error('Erro ao cadastrar ordem de serviço:', erro);
        return res.status(500).json({ mensagem: 'Erro ao cadastrar ordem de serviço' });
    } finally {
        finalizarConexao(conexao, transacao?.descartarConexao ?? false);
    }
}

async function atualizarOrdemServico(req, res) {
    let conexao;
    let transacao;

    try {
        const { id } = req.params;
        const {
            id_equipamento,
            id_tecnico,
            descricao_problema,
            diagnostico,
            solucao,
            status,
            valor_estimado,
            observacao
        } = req.body || {};

        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID da ordem de serviço inválido' });
        }
        conexao = await db.getConnection();
        transacao = criarGerenciadorTransacao(conexao);
        await transacao.iniciar();

        const [ordens] = await conexao.query(
            'SELECT status FROM ordens_servico WHERE id_os = ? FOR UPDATE',
            [id]
        );
        if (ordens.length === 0) {
            await transacao.rollback();
            return res.status(404).json({ mensagem: 'Ordem de serviço não encontrada' });
        }

        const statusAnterior = ordens[0].status;
        if (statusAnterior === 'Cancelada') {
            await transacao.rollback();
            return res.status(409).json({ mensagem: 'Ordens canceladas não podem ser alteradas.' });
        }

        const statusFinal = status ?? statusAnterior;
        if (!STATUS_VALIDOS.includes(statusFinal)) {
            await transacao.rollback();
            return res.status(400).json({ mensagem: 'Status inválido. Use: Aberta, Concluída, Em diagnóstico ou Cancelada' });
        }
        if (status === 'Cancelada') {
            await transacao.rollback();
            return res.status(400).json({ mensagem: 'Use a rota específica de cancelamento para cancelar uma ordem' });
        }
        if (statusAnterior === 'Concluída' && statusFinal !== 'Concluída') {
            await transacao.rollback();
            return res.status(409).json({ mensagem: 'Ordens concluídas não podem voltar para outro status' });
        }

        let dataConclusaoOriginal = null;
        if (statusAnterior === 'Concluída') {
            const [dadosConclusao] = await conexao.query(
                'SELECT data_conclusao FROM ordens_servico WHERE id_os = ?',
                [id]
            );
            dataConclusaoOriginal = dadosConclusao[0].data_conclusao;
        }

        if (!idValido(id_equipamento) || !textoObrigatorioValido(descricao_problema) ||
            !textoDentroDoLimiteEmBytes(descricao_problema, 65535)) {
            await transacao.rollback();
            return res.status(400).json({ mensagem: 'Equipamento e descrição do problema são obrigatórios e válidos' });
        }
        if (!textoOpcionalValido(diagnostico) || !textoOpcionalValido(solucao) ||
            !textoOpcionalValido(observacao) ||
            !textoOpcionalDentroDoLimiteEmBytes(diagnostico, 65535) ||
            !textoOpcionalDentroDoLimiteEmBytes(solucao, 65535) ||
            !textoOpcionalDentroDoLimiteEmBytes(observacao, 65535)) {
            await transacao.rollback();
            return res.status(400).json({ mensagem: 'Diagnóstico, solução e observação devem ser textos' });
        }
        if (id_tecnico !== null && id_tecnico !== undefined && id_tecnico !== '' && !idValido(id_tecnico)) {
            await transacao.rollback();
            return res.status(400).json({ mensagem: 'ID do técnico inválido' });
        }

        const valor = valor_estimado ?? 0;
        if (!valorValido(valor)) {
            await transacao.rollback();
            return res.status(400).json({ mensagem: 'O valor estimado deve estar entre 0 e 99.999.999,99' });
        }

        const [equipamentos] = await conexao.query(
            'SELECT id_equipamento FROM equipamentos WHERE id_equipamento = ?',
            [id_equipamento]
        );
        if (equipamentos.length === 0) {
            await transacao.rollback();
            return res.status(404).json({ mensagem: 'Equipamento não encontrado' });
        }

        if (id_tecnico !== null && id_tecnico !== undefined && id_tecnico !== '') {
            const [tecnicos] = await conexao.query(
                'SELECT id_tecnico FROM tecnicos WHERE id_tecnico = ?',
                [id_tecnico]
            );
            if (tecnicos.length === 0) {
                await transacao.rollback();
                return res.status(404).json({ mensagem: 'Técnico não encontrado' });
            }
        }

        const dataConclusao = statusFinal !== 'Concluída'
            ? null
            : statusAnterior === 'Concluída'
                ? dataConclusaoOriginal
                : new Date();
        await conexao.query(`
            UPDATE ordens_servico
            SET id_equipamento = ?, id_tecnico = ?, descricao_problema = ?,
                diagnostico = ?, solucao = ?, status = ?, valor_estimado = ?,
                data_conclusao = ?
            WHERE id_os = ?
        `, [
            id_equipamento,
            id_tecnico || null,
            String(descricao_problema).trim(),
            diagnostico || null,
            solucao || null,
            statusFinal,
            Number(valor),
            dataConclusao,
            id
        ]);

        if (statusFinal !== statusAnterior) {
            await conexao.query(`
                INSERT INTO historico_ordem (
                    id_os, status_anterior, status_novo, observacao, id_tecnico
                ) VALUES (?, ?, ?, ?, ?)
            `, [
                id,
                statusAnterior,
                statusFinal,
                observacao || 'Status da ordem de serviço atualizado.',
                id_tecnico || null
            ]);
        }

        await transacao.commit();
        return res.status(200).json({ mensagem: 'Ordem de serviço atualizada com sucesso' });
    } catch (erro) {
        if (transacao?.iniciada) await transacao.rollback();
        console.error('Erro ao atualizar ordem de serviço:', erro);
        return res.status(500).json({ mensagem: 'Erro ao atualizar ordem de serviço' });
    } finally {
        finalizarConexao(conexao, transacao?.descartarConexao ?? false);
    }
}

async function excluirOrdemServico(req, res) {
    try {
        const { id } = req.params;
        if (!idValido(id)) {
            return res.status(400).json({ mensagem: 'ID da ordem de serviço inválido' });
        }

        const [resultado] = await db.query(
            'DELETE FROM ordens_servico WHERE id_os = ?',
            [id]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({ mensagem: 'Ordem de serviço não encontrada' });
        }

        return res.status(200).json({ mensagem: 'Ordem de serviço excluída com sucesso' });
    } catch (erro) {
        console.error('Erro ao excluir ordem de serviço:', erro);
        if (erroChaveEstrangeira(erro)) {
            return res.status(409).json({ mensagem: 'Não é possível excluir esta ordem porque ela possui histórico ou serviços associados. Utilize a rota de cancelamento para preservá-los.' });
        }
        return res.status(500).json({ mensagem: 'Erro ao excluir ordem de serviço' });
    }
}

async function cancelarOrdemServico(req, res) {
    const { id } = req.params;
    const motivo = typeof req.body?.motivo === 'string'
        ? req.body.motivo.trim()
        : '';

    if (!idValido(id)) {
        return res.status(400).json({ mensagem: 'ID da ordem de serviço inválido' });
    }

    if (!motivo) {
        return res.status(400).json({ mensagem: 'O motivo do cancelamento é obrigatório' });
    }
    if (!textoDentroDoLimiteEmBytes(motivo, 65535)) {
        return res.status(400).json({ mensagem: 'O motivo do cancelamento deve ter até 65.535 bytes' });
    }

    let conexao;
    let transacao;

    try {
        conexao = await db.getConnection();
        transacao = criarGerenciadorTransacao(conexao);
        await transacao.iniciar();

        const [ordens] = await conexao.query(
            'SELECT id_os, id_tecnico, status FROM ordens_servico WHERE id_os = ? FOR UPDATE',
            [id]
        );

        if (ordens.length === 0) {
            await transacao.rollback();
            return res.status(404).json({ mensagem: 'Ordem de serviço não encontrada' });
        }

        const ordem = ordens[0];
        if (ordem.status === 'Concluída') {
            await transacao.rollback();
            return res.status(409).json({ mensagem: 'Ordens concluídas não podem ser canceladas' });
        }

        if (ordem.status === 'Cancelada') {
            await transacao.rollback();
            return res.status(409).json({ mensagem: 'Esta ordem já está cancelada' });
        }

        if (ordem.status !== 'Aberta' && ordem.status !== 'Em diagnóstico') {
            await transacao.rollback();
            return res.status(409).json({ mensagem: 'O status atual não permite o cancelamento da ordem' });
        }

        await conexao.query(
            'UPDATE ordens_servico SET status = ? WHERE id_os = ?',
            ['Cancelada', id]
        );

        await conexao.query(`
            INSERT INTO historico_ordem (
                id_os, status_anterior, status_novo, observacao, id_tecnico
            ) VALUES (?, ?, ?, ?, ?)
        `, [
            id,
            ordem.status,
            'Cancelada',
            motivo,
            ordem.id_tecnico
        ]);

        await transacao.commit();

        return res.status(200).json({
            mensagem: 'Ordem de serviço cancelada com sucesso',
            id_os: Number(id),
            status: 'Cancelada'
        });
    } catch (erro) {
        if (transacao?.iniciada) await transacao.rollback();

        console.error('Erro ao cancelar ordem de serviço:', erro);
        return res.status(500).json({ mensagem: 'Erro ao cancelar ordem de serviço' });
    } finally {
        finalizarConexao(conexao, transacao?.descartarConexao ?? false);
    }
}

module.exports = {
    listarOrdensServico,
    buscarOrdemServicoPorId,
    cadastrarOrdemServico,
    atualizarOrdemServico,
    excluirOrdemServico,
    cancelarOrdemServico
};
