const {
    criarPoolTeste,
    confirmarSchemaDeTeste,
    configuracao
} = require('./test/integration/integrationConfig');

async function testarConexao() {
    let pool;
    try {
        pool = criarPoolTeste();
        await confirmarSchemaDeTeste(pool);
        const [resultado] = await pool.query('SELECT 1 AS teste');
        console.log(`Conexão de teste confirmada para ${configuracao.database}:`, resultado);
    } catch (erro) {
        console.error('Falha na conexão MariaDB de teste:', erro.code || erro.name);
    } finally {
        if (pool) await pool.end();
    }
}

testarConexao();