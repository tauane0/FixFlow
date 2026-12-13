# Testes de integração MariaDB

Esta suíte não faz parte de `npm test`. Ela só pode ser iniciada pelo comando separado `npm run test:integration` e falha antes de importar controllers ou criar pools se a ativação e a configuração explícita de teste estiverem ausentes ou conflitantes.

## Pré-requisitos manuais

Use exclusivamente o schema `system_training_test` em `127.0.0.1:3307`. A suíte recusa outro host, porta ou nome de banco. Também exige `FIXFLOW_INTEGRATION=1` e as variáveis explícitas `FIXFLOW_TEST_DB_HOST`, `FIXFLOW_TEST_DB_PORT`, `FIXFLOW_TEST_DB_NAME`, `FIXFLOW_TEST_DB_USER` e `FIXFLOW_TEST_DB_PASSWORD`. Valores `DB_*` herdados que conflitem são rejeitados. Nenhuma senha é escrita ou exibida pelos testes.

Use uma conta de integração diferente de `root` e `fixflow_api`, com permissões somente em `system_training_test`. A conta deve ter `SELECT`, `INSERT`, `UPDATE` e `DELETE`; a preparação do schema e a aplicação manual da migration são tarefas administrativas separadas.

Antes de criar qualquer coisa, um administrador deve verificar se o schema de teste já existe. Se existir, não execute o bootstrap nem a migration sem avaliar o conteúdo.

Em PowerShell, uma consulta futura apenas ao catálogo do servidor para verificar o nome do schema seria:

```powershell
& 'C:\xampp\mysql\bin\mysql.exe' --host=127.0.0.1 --port=3307 --user=USUARIO_ADMIN_DE_TESTE --password --execute="SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = 'system_training_test';"
```

Somente se o resultado confirmar que o schema não existe, a criação planejada é:

```sql
CREATE DATABASE `system_training_test`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

O charset/collation foram derivados de `database/FixFlow_database.sql`; não foram confirmados na instância MariaDB atual.

## Estrutura base

Depois de criada uma base vazia, aplique `schema-base.sql` usando um cliente conectado explicitamente ao schema de teste. Por exemplo, com o cliente XAMPP:

```powershell
Get-Content -Raw .\backend\test\integration\schema-base.sql |
  & 'C:\xampp\mysql\bin\mysql.exe' --host=127.0.0.1 --port=3307 --user=USUARIO_ADMIN_DE_TESTE --password system_training_test
```

O arquivo contém apenas o DDL das sete tabelas funcionais, na ordem das dependências. Não contém `DROP`, dados, escolha de schema ou a tabela `idempotencia_ordem`.

**Não execute `database/FixFlow_database.sql`.** Esse é um dump de instalação com seleção de `system_training`, `DROP TABLE` e dados de demonstração. Ele também contém a tabela de idempotência e impediria testar sua criação pela migration.

## Aplicação manual da migration no schema de teste

`database/migrations/20261208_create_idempotencia_ordem.sql` qualifica a tabela com `system_training`. Não execute esse arquivo original. Depois de verificar que `idempotencia_ordem` ainda não existe no schema de teste, faça uma cópia temporária e altere nela o qualificador do schema:

```powershell
$migrationOriginal = '.\database\migrations\20261208_create_idempotencia_ordem.sql'
$migrationTeste = Join-Path $env:TEMP '20261208_create_idempotencia_ordem_test.sql'
$sqlTeste = [System.IO.File]::ReadAllText((Resolve-Path $migrationOriginal))
$sqlTeste = $sqlTeste.Replace('system_training', 'system_training_test')
[System.IO.File]::WriteAllText($migrationTeste, $sqlTeste, [System.Text.UTF8Encoding]::new($false))
Get-Content -Raw $migrationTeste |
  & 'C:\xampp\mysql\bin\mysql.exe' --host=127.0.0.1 --port=3307 --user=USUARIO_ADMIN_DE_TESTE --password system_training_test
```

A suíte verifica a estrutura e insere chaves aleatórias apenas durante o teste de comparação binária; esses registros são removidos pelo próprio teste. A suíte não aplica a migration automaticamente.

## Configuração e execução

Configure no ambiente local, sem registrar a senha no histórico do terminal ou em arquivos:

```powershell
$env:FIXFLOW_INTEGRATION = '1'
$env:FIXFLOW_TEST_DB_HOST = '127.0.0.1'
$env:FIXFLOW_TEST_DB_PORT = '3307'
$env:FIXFLOW_TEST_DB_NAME = 'system_training_test'
$env:FIXFLOW_TEST_DB_USER = 'fixflow_integration'
# Defina FIXFLOW_TEST_DB_PASSWORD por um mecanismo local de segredos.
npm run test:integration
```

Execute dentro de `backend`. A configuração de integração valida as variáveis dedicadas, rejeita valores `DB_*` herdados que conflitem e define `DB_*` explicitamente antes de carregar qualquer controller. O processo HTTP é iniciado como filho de teste, em porta local livre, com o mesmo ambiente restrito; `server.js` não é importado pelo teste.

`npm test` lista explicitamente os testes unitários com mocks. Assim, os testes desta pasta não são descobertos nem executados automaticamente por `npm test`.

## Cenários cobertos

- POST de OS e registro de histórico inicial.
- Replay da mesma chave e payload; conflito para payload diferente.
- Duas requisições HTTP concorrentes com a mesma chave e conferência de uma OS e um histórico.
- PUT efetivo, sem alterações e com ID inexistente para clientes, técnicos e serviços.
- Estrutura da tabela de idempotência, chave primária, colunas, nulabilidade, ausência de FK e comparação sensível a maiúsculas/minúsculas.

Os testes criam fixtures com UUID e removem somente os registros identificados por esses UUIDs no schema de teste. Eles não fazem cleanup amplo. Erros SQL inesperados continuam cobertos pelos testes unitários com mocks, sem induzir falhas de permissão ou estrutura no MariaDB.
