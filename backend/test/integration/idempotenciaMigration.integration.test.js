const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { after, before, test } = require('node:test');
const {
    criarPoolTeste,
    confirmarSchemaDeTeste
} = require('./integrationConfig');

let pool;

before(async () => {
    pool = criarPoolTeste();
    await confirmarSchemaDeTeste(pool);
});

after(async () => {
    if (pool) await pool.end();
});

test('migration criou tabela InnoDB com colunas e chave primária esperadas', async () => {
    const [[tabela]] = await pool.execute(
        `SELECT ENGINE, TABLE_COLLATION
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
        ['system_training_test', 'idempotencia_ordem']
    );
    assert.ok(tabela, 'idempotencia_ordem não existe; aplique a cópia da migration somente na base de teste');
    assert.equal(tabela.ENGINE, 'InnoDB');
    assert.equal(tabela.TABLE_COLLATION, 'utf8mb4_unicode_ci');

    const [colunas] = await pool.execute(
        `SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
         ORDER BY ORDINAL_POSITION`,
        ['system_training_test', 'idempotencia_ordem']
    );
    assert.deepEqual(colunas.map(coluna => [
        coluna.COLUMN_NAME,
        coluna.DATA_TYPE,
        coluna.COLUMN_TYPE,
        coluna.IS_NULLABLE
    ]), [
        ['chave', 'varbinary', 'varbinary(128)', 'NO'],
        ['fingerprint', 'binary', 'binary(32)', 'NO'],
        ['id_os', 'int', 'int(11)', 'YES'],
        ['criado_em', 'datetime', 'datetime', 'NO']
    ]);
    const colunaCriadoEm = colunas.find(coluna => coluna.COLUMN_NAME === 'criado_em');
    assert.match(
        String(colunaCriadoEm?.COLUMN_DEFAULT),
        /^current_timestamp(?:\(\))?$/i,
        'criado_em deve possuir DEFAULT CURRENT_TIMESTAMP'
    );

    const [chavesPrimarias] = await pool.execute(
        `SELECT COLUMN_NAME
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = 'PRIMARY'
         ORDER BY SEQ_IN_INDEX`,
        ['system_training_test', 'idempotencia_ordem']
    );
    assert.deepEqual(chavesPrimarias.map(item => item.COLUMN_NAME), ['chave']);

    const [[relacionamentos]] = await pool.execute(
        `SELECT COUNT(*) AS total
         FROM information_schema.TABLE_CONSTRAINTS
         WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
        ['system_training_test', 'idempotencia_ordem']
    );
    assert.equal(Number(relacionamentos.total), 0);
});

test('chave binária diferencia maiúsculas e minúsculas e mantém id_os nullable', async () => {
    const marcador = crypto.randomUUID().replaceAll('-', '');
    const chaveMinuscula = Buffer.from(`case-${marcador.toLowerCase()}`);
    const chaveMaiuscula = Buffer.from(`CASE-${marcador.toUpperCase()}`);
    const fingerprint = crypto.createHash('sha256').update(marcador).digest();
    const chavesInseridas = [];

    try {
        for (const chave of [chaveMinuscula, chaveMaiuscula]) {
            await pool.execute(
                'INSERT INTO idempotencia_ordem (chave, fingerprint, id_os) VALUES (?, ?, NULL)',
                [chave, fingerprint]
            );
            chavesInseridas.push(chave);
        }

        const [registros] = await pool.execute(
            'SELECT chave, id_os FROM idempotencia_ordem WHERE chave IN (?, ?)',
            [chaveMinuscula, chaveMaiuscula]
        );
        assert.equal(registros.length, 2);
        assert.ok(registros.every(registro => registro.id_os === null));

        await assert.rejects(
            pool.execute(
                'INSERT INTO idempotencia_ordem (chave, fingerprint, id_os) VALUES (?, ?, NULL)',
                [chaveMinuscula, fingerprint]
            ),
            erro => erro.code === 'ER_DUP_ENTRY'
        );
    } finally {
        for (const chave of chavesInseridas) {
            await pool.execute('DELETE FROM idempotencia_ordem WHERE chave = ?', [chave]);
        }
    }
});
