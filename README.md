# FixFlow

FixFlow é um sistema web de gerenciamento de ordens de serviço para assistências técnicas. O projeto organiza o atendimento desde o cadastro do cliente e do equipamento até o acompanhamento, atualização e histórico da ordem.

## Funcionalidades

- Login e logout com sessões no servidor, proteção CSRF e controle de acesso por perfil.
- Cadastro e consulta de clientes e equipamentos pela interface.
- Criação, consulta, atualização e cancelamento justificado de ordens de serviço, com histórico.
- Gerenciamento administrativo de usuários pelos endpoints disponíveis.
- API REST com validação de entradas e persistência MariaDB.

A interface não inclui edição ou exclusão de clientes/equipamentos, gerenciamento de técnicos e serviços, nem exclusão de ordens. A associação de serviços a uma ordem também não possui endpoint.

## Tecnologias

- Node.js, Express e JavaScript CommonJS.
- MariaDB com `mysql2`.
- Argon2id para hashes de senha; `express-session` e `MysqlSessionStore` para sessões.
- HTML, CSS e JavaScript sem framework no frontend.
- `node:test` para testes automatizados.

## Organização

```text
backend/
  config/            conexão MariaDB
  controllers/       lógica das rotas
  middleware/        autenticação, autorização e validação
  routes/            endpoints da API
  stores/            armazenamento de sessões
  test/              testes unitários e de integração separados
  server.js          inicialização do servidor
database/
  FixFlow_database.sql
  migrations/        migrations manuais
frontend/
  app.js
  authClient.js
  index.html
  styles.css
```

## Instalação e configuração

Requer Node.js e npm. No PowerShell, na raiz do repositório:

```powershell
Set-Location .\backend
npm ci
Copy-Item .env.example .env
```

Preencha `backend/.env` localmente com os dados do ambiente MariaDB escolhido. O arquivo [backend/.env.example](backend/.env.example) contém apenas campos vazios; substitua-os antes de iniciar. Gere um `SESSION_SECRET` aleatório com pelo menos 32 bytes. Não versione nem compartilhe `.env`.

Variáveis usadas: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` e `SESSION_SECRET`. `PORT` define a porta HTTP do FixFlow e é opcional (padrão `3000`). Em produção, `NODE_ENV=production` habilita o atributo Secure do cookie.

## Iniciar e testar

Dentro de `backend`:

```powershell
npm start
npm test
```

O backend serve a interface na mesma origem. Acesse `http://localhost:3000` ou a porta configurada em `PORT`.

`npm test` executa testes locais com mocks; não requer nem acessa MariaDB. `npm run test:integration` é uma suíte separada que conecta a `system_training_test` e grava/remove fixtures. Não faz parte da validação local segura e não deve ser executada sem confirmar a configuração e a autorização para usar o banco de teste.

## Banco de dados e migrations

O schema consolidado está em [`database/FixFlow_database.sql`](database/FixFlow_database.sql). Ele contém operações de remoção/recriação de tabelas e dados de demonstração: use somente conforme o procedimento de instalação de uma base nova; **não execute em uma base existente**.

As migrations manuais estão em [`database/migrations/`](database/migrations/). Escolha-as conforme o estado e o schema de destino; não aplique migrations de criação sobre estruturas já existentes. O processo não tem registro automático de versões. Detalhes e pré-condições estão em [backend/README.md](backend/README.md).

## Limitações conhecidas

- Não há fluxo de provisionamento do primeiro administrador; uma instalação nova requer decisão e ação autorizada para criar a primeira conta.
- A integração real e a compatibilidade operacional com MariaDB 10.4 não foram validadas; os testes unitários usam mocks.
- Os testes MariaDB exigem `FIXFLOW_INTEGRATION=1` e variáveis `FIXFLOW_TEST_DB_*` explícitas para `system_training_test`; conflitos com variáveis `DB_*` são recusados.
- O limitador de tentativas de login é mantido em memória por processo e reinicia junto com o servidor.
- Não há rotina de limpeza para sessões expiradas ou revogadas.
- Migrations são manuais e não possuem ledger de execução.
- A interface não expõe todas as operações disponíveis pela API, conforme descrito acima.
- A configuração de proxy reverso/TLS não foi validada.
