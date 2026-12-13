'use strict';

const SCHEMA_ESPERADO = 'system_training_test';
const HOST_ESPERADO = '127.0.0.1';
const PORTA_ESPERADA = 3307;
const USUARIO_ESPERADO = 'fixflow_integration';

function exigir(condicao, mensagem) {
    if (!condicao) throw new Error(mensagem);
}

function textoCreateTable(linhas) {
    const linha = linhas[0];
    if (!linha) return '';
    const chave = Object.keys(linha).find(nome => nome.toLowerCase() === 'create table');
    return chave ? String(linha[chave]) : '';
}

async function verificarTabela(pool) {
    const [[tabela]] = await pool.execute(
        `SELECT ENGINE, TABLE_COLLATION
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
        [SCHEMA_ESPERADO, 'fixflow_sessions']
    );
    exigir(tabela, 'A tabela fixflow_sessions não existe no schema de integração.');
    exigir(tabela.ENGINE === 'InnoDB', 'fixflow_sessions não utiliza InnoDB.');
    exigir(
        tabela.TABLE_COLLATION === 'utf8mb4_unicode_ci',
        `Collation inesperada em fixflow_sessions: ${tabela.TABLE_COLLATION}.`
    );

    const [colunas] = await pool.execute(
        `SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE,
                COLUMN_DEFAULT, CHARACTER_MAXIMUM_LENGTH
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
         ORDER BY ORDINAL_POSITION`,
        [SCHEMA_ESPERADO, 'fixflow_sessions']
    );
    const esperadas = [
        { nome: 'sid', tipo: 'varbinary', nullable: 'NO', tamanho: 255 },
        { nome: 'sess', tipo: 'longtext', nullable: 'NO' },
        { nome: 'expires_at', tipo: 'bigint', nullable: 'NO' },
        { nome: 'revoked', tipo: 'tinyint', columnType: /^tinyint\(1\)$/, nullable: 'NO', padrao: '0' }
    ];
    exigir(colunas.length === esperadas.length, 'Quantidade inesperada de colunas em fixflow_sessions.');

    for (let indice = 0; indice < esperadas.length; indice += 1) {
        const atual = colunas[indice];
        const esperado = esperadas[indice];
        exigir(atual.COLUMN_NAME === esperado.nome, `Coluna ${indice + 1} deveria ser ${esperado.nome}.`);
        exigir(atual.DATA_TYPE.toLowerCase() === esperado.tipo, `Tipo inesperado para ${esperado.nome}.`);
        exigir(atual.IS_NULLABLE === esperado.nullable, `Nulabilidade inesperada para ${esperado.nome}.`);
        if (esperado.tamanho !== undefined) {
            exigir(Number(atual.CHARACTER_MAXIMUM_LENGTH) === esperado.tamanho, 'sid deve ser VARBINARY(255).');
        }
        if (esperado.columnType) {
            exigir(esperado.columnType.test(atual.COLUMN_TYPE.toLowerCase()), 'revoked deve ser TINYINT(1).');
        }
        if (esperado.padrao !== undefined) {
            exigir(String(atual.COLUMN_DEFAULT) === esperado.padrao, 'revoked deve ter DEFAULT 0.');
        }
    }

    const [primarias] = await pool.execute(
        `SELECT COLUMN_NAME
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = 'PRIMARY'
         ORDER BY SEQ_IN_INDEX`,
        [SCHEMA_ESPERADO, 'fixflow_sessions']
    );
    exigir(primarias.length === 1 && primarias[0].COLUMN_NAME === 'sid', 'A chave primária deve conter somente sid.');

    const [indices] = await pool.execute(
        `SELECT INDEX_NAME, NON_UNIQUE, COLUMN_NAME, SEQ_IN_INDEX
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           AND INDEX_NAME = 'idx_fixflow_sessions_revoked_expires'
         ORDER BY SEQ_IN_INDEX`,
        [SCHEMA_ESPERADO, 'fixflow_sessions']
    );
    exigir(
        indices.length === 2 &&
        indices.every(indice => Number(indice.NON_UNIQUE) === 1) &&
        indices[0].COLUMN_NAME === 'revoked' &&
        Number(indices[0].SEQ_IN_INDEX) === 1 &&
        indices[1].COLUMN_NAME === 'expires_at' &&
        Number(indices[1].SEQ_IN_INDEX) === 2,
        'Índice idx_fixflow_sessions_revoked_expires ausente ou incompatível.'
    );

    const [createRows] = await pool.query('SHOW CREATE TABLE `system_training_test`.`fixflow_sessions`');
    const definicao = textoCreateTable(createRows)
        .toLowerCase()
        .replaceAll('`', '')
        .replace(/\s+/g, ' ');
    exigir(
        /constraint chk_fixflow_sessions_json check\s*\(\s*json_valid\s*\(\s*sess\s*\)\s*\)/.test(definicao),
        'A restrição chk_fixflow_sessions_json com JSON_VALID(sess) está ausente ou incompatível.'
    );
}

async function main() {
    let pool;
    try {
        // integrationConfig valida o opt-in e as variáveis dedicadas antes de criar o pool.
        // Importá-lo não importa controllers nem inicia o servidor Express.
        const integracao = require('./integrationConfig');
        const config = integracao.configuracao;

        exigir(config.host === HOST_ESPERADO, `Host deve ser ${HOST_ESPERADO}.`);
        exigir(Number(config.port) === PORTA_ESPERADA, `Porta deve ser ${PORTA_ESPERADA}.`);
        exigir(config.database === SCHEMA_ESPERADO, `Banco deve ser ${SCHEMA_ESPERADO}.`);
        exigir(config.user === USUARIO_ESPERADO, `Usuário deve ser ${USUARIO_ESPERADO}.`);

        pool = integracao.criarPoolTeste();
        const [[conexao]] = await pool.execute(
            `SELECT DATABASE() AS banco, USER() AS usuario_conexao,
                    CURRENT_USER() AS conta_autenticada,
                    @@hostname AS host_servidor, @@port AS porta_servidor`
        );

        exigir(conexao.banco === SCHEMA_ESPERADO, 'O schema conectado não é system_training_test.');
        exigir(Number(conexao.porta_servidor) === PORTA_ESPERADA, 'O servidor MariaDB conectado não informa a porta 3307.');
        exigir(
            String(conexao.conta_autenticada).split('@')[0] === USUARIO_ESPERADO,
            'A conta autenticada não é fixflow_integration.'
        );

        await integracao.confirmarSchemaDeTeste(pool);
        const [grantsRows] = await pool.query('SHOW GRANTS');
        const grants = grantsRows.map(linha => String(Object.values(linha)[0] || ''));

        await verificarTabela(pool);

        console.log('Verificação de integração aprovada.');
        console.log(`Host de conexão: ${config.host}`);
        console.log(`Porta de conexão: ${config.port}`);
        console.log(`Banco selecionado: ${conexao.banco}`);
        console.log(`Usuário da conexão: ${conexao.usuario_conexao}`);
        console.log(`Conta autenticada: ${conexao.conta_autenticada}`);
        console.log(`Servidor MariaDB: ${conexao.host_servidor}:${conexao.porta_servidor}`);
        console.log('Grants retornados por SHOW GRANTS:');
        for (const grant of grants) console.log(`- ${grant}`);
        console.log('Tabela fixflow_sessions: estrutura compatível com a migration.');
    } catch (erro) {
        const codigo = erro?.code ? ` [${erro.code}]` : '';
        console.error(`Verificação de integração reprovada${codigo}: ${erro?.message || 'falha sem detalhes'}`);
        process.exitCode = 1;
    } finally {
        if (pool) {
            try {
                await pool.end();
            } catch (erro) {
                console.error(`Falha ao encerrar o pool${erro?.code ? ` [${erro.code}]` : ''}.`);
                process.exitCode = 1;
            }
        }
    }
}

main();
