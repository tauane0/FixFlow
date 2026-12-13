# Backend FixFlow

Documentação do comportamento implementado no código. Ela não confirma a configuração ou integridade de uma instância MariaDB real.

## Tecnologias e estrutura

- Node.js com CommonJS, Express, `mysql2/promise` e `dotenv`.
- MariaDB para persistência.
- Testes com `node:test` e `node:assert`, usando mocks.

```text
backend/
  config/database.js
  controllers/
  middleware/requestValidation.js
  routes/
  test/
  server.js
  package.json
../frontend/ (interface estática servida pelo backend)
```

## Instalação e configuração

No PowerShell, a partir da raiz:

```powershell
Set-Location .\backend
npm ci
Copy-Item .env.example .env
```

`server.js` e `config/database.js` carregam `backend/.env`. O `.env.example` contém campos vazios para `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` e `SESSION_SECRET`; preencha a cópia local antes de iniciar. O segredo de sessão deve ter pelo menos 32 bytes e ser gerado/guardado fora do repositório. `NODE_ENV=production` ativa o atributo Secure do cookie. `PORT` é opcional e define a porta HTTP; o padrão é `3000`. Não inclua credenciais no código nem as compartilhe.

O servidor não configura `trust proxy`. Se o TLS terminar em um proxy reverso, valide a emissão do cookie Secure no ambiente de implantação antes de liberar o acesso; essa topologia não foi testada.

## Iniciar e testar

Dentro de `backend`:

```powershell
npm start
npm test
npm run test:ordens-servico
```

O Express serve os arquivos de `../frontend/` na mesma origem da API. Com o backend iniciado e a conexão ao banco configurada, abra `http://localhost:3000` no navegador. Não é necessário iniciar um servidor separado para o frontend.

Os testes automatizados usam mocks e não acessam MariaDB. Portanto, não comprovam migrations, permissões, compatibilidade operacional do schema nem concorrência real no banco. `npm run test:integration` acessa e modifica fixtures em `system_training_test` e exige `FIXFLOW_INTEGRATION=1` e `FIXFLOW_TEST_DB_HOST`, `FIXFLOW_TEST_DB_PORT`, `FIXFLOW_TEST_DB_NAME`, `FIXFLOW_TEST_DB_USER` e `FIXFLOW_TEST_DB_PASSWORD`; o setup exige host `127.0.0.1`, porta `3307` e schema `system_training_test`, e recusa conflito com variáveis `DB_*` herdadas. Não rode sem confirmar que a conexão e a conta são exclusivamente de teste. O utilitário `node testeConexao.js` também exige essa configuração explícita e confirma o schema de teste antes de consultar; ele não usa `backend/.env`.

## Validação HTTP

- Requisições `POST`, `PUT` e `PATCH` precisam enviar um objeto JSON. Corpo ausente, nulo ou array recebe HTTP `400`.
- JSON malformado recebe HTTP `400`; corpo acima do limite do parser recebe `413`.
- Parâmetros de rota `id` e `id_os` devem ser inteiros positivos seguros. Formato inválido recebe HTTP `400` antes do controller.
- Rotas inexistentes recebem HTTP `404` em JSON. Erros não tratados pelo Express recebem HTTP `500` com mensagem genérica.
- Os controllers ainda usam `mensagem` ou `erro` conforme o módulo; os formatos não são totalmente uniformes.

## Rotas disponíveis

| Método | Rota | Finalidade |
|---|---|---|
| GET | `/` | Mensagem de boas-vindas. |
| GET | `/api/status` | Estado informativo da API. |
| GET | `/api/auth/csrf` | Cria/retorna token CSRF associado à sessão. |
| POST | `/api/auth/login` | Autentica por e-mail e senha; regenera a sessão e retorna usuário e novo token CSRF. |
| GET | `/api/auth/me` | Retorna os dados do usuário autenticado. |
| POST | `/api/auth/logout` | Encerra a sessão; exige token CSRF. |
| GET, POST | `/api/usuarios` | Lista ou cadastra usuários; exclusivo para administradores. |
| GET, PUT, DELETE | `/api/usuarios/:id` | Consulta, edita ou desativa usuários; exclusivo para administradores. |
| GET, POST | `/api/clientes` | Lista ou cadastra clientes. |
| GET, PUT, DELETE | `/api/clientes/:id` | Consulta, atualiza ou exclui cliente. |
| GET, POST | `/api/tecnicos` | Lista ou cadastra técnicos. |
| GET, PUT, DELETE | `/api/tecnicos/:id` | Consulta, atualiza ou exclui técnico. |
| GET, POST | `/api/equipamentos` | Lista ou cadastra equipamentos. |
| GET, PUT, DELETE | `/api/equipamentos/:id` | Consulta, atualiza ou exclui equipamento. |
| GET, POST | `/api/servicos` | Lista ou cadastra serviços. |
| GET, PUT, DELETE | `/api/servicos/:id` | Consulta, atualiza ou exclui serviço. |
| GET, POST | `/api/ordens-servico` | Lista ou cadastra ordens de serviço. |
| GET, PUT, DELETE | `/api/ordens-servico/:id` | Consulta, atualiza ou exclui fisicamente uma OS, se não houver referências. |
| PATCH | `/api/ordens-servico/:id/cancelar` | Cancela OS permitida e registra motivo no histórico. |
| GET | `/api/historico-ordem` | Lista histórico com nome de técnico quando disponível. |
| GET | `/api/historico-ordem/:id_os` | Lista histórico de uma OS. |

Não existem endpoints para gerenciar os vínculos de serviços em `ordem_servico_servicos`. As rotas de negócio exigem sessão; a autorização por perfil é aplicada no backend.

## Autenticação no frontend

Ao carregar a página, o frontend obtém um token CSRF e consulta `/api/auth/me` antes de buscar dados protegidos. O token permanece somente em memória e é enviado em todas as mutações; em caso de rejeição explícita por CSRF, ele é renovado e a requisição é repetida uma vez. Login inválido mantém a tela de acesso e a sessão expirada retorna o usuário à tela de login.

O botão de saída chama `/api/auth/logout` com CSRF. A área de usuários é exibida somente para administradores e usa os endpoints de listagem, criação e atualização existentes. O backend continua sendo a autoridade de autorização, inclusive para funcionários.

As sessões são armazenadas em `fixflow_sessions` pelo `MysqlSessionStore`. Configure `SESSION_SECRET` com pelo menos 32 bytes. O cookie é HttpOnly, SameSite=Lax e Secure em produção. Cada sessão autenticada carrega `usuarios.session_version`; troca de senha ou alteração do estado da conta incrementa essa versão, fazendo o middleware rejeitar sessões antigas na próxima requisição protegida. A coluna consta no schema de instalação e na migration que cria `usuarios`. Use `20261214_add_session_version_to_usuarios.sql` somente quando a tabela `usuarios` já existir sem essa coluna.

O limitador de login permite até cinco falhas por IP em uma janela de 15 minutos e mantém os contadores em memória no processo Node.js. Os contadores não são compartilhados entre processos ou instâncias e são perdidos após reinicializações; portanto, essa proteção não é distribuída. A escolha de uma solução compartilhada fica pendente até que o ambiente de implantação esteja definido. O limite atual permanece ativo.

Para instalações novas, a tabela de sessões consta em `database/FixFlow_database.sql`; em bases existentes, use a migration correspondente ao schema (`20261212_create_fixflow_sessions_production.sql` para `system_training` ou a migration de teste para `system_training_test`).

## Regras de ordens de serviço

- Status reconhecidos: `Aberta`, `Em diagnóstico`, `Concluída` e `Cancelada`.
- O cadastro aceita os três primeiros; `Aberta` é o padrão. Cadastro direto como `Cancelada` é rejeitado.
- O header `Idempotency-Key` é obrigatório no POST de OS, não pode ser vazio e pode conter até 128 bytes UTF-8.
- A chave e o fingerprint SHA-256 do payload normalizado são reservados na transação junto com a OS e o histórico inicial. Repetição da mesma chave e fingerprint retorna o mesmo `id_os`; reutilização com fingerprint diferente retorna `409`.
- A migration que cria `idempotencia_ordem` ainda precisa ser aplicada manualmente antes de usar esse POST em uma base que não tenha a tabela. Sem a tabela, o cadastro falha no banco.
- O PUT bloqueia a OS com `SELECT ... FOR UPDATE`, não permite alteração de OS cancelada nem reabertura de OS concluída. Alterações para `Cancelada` só são aceitas pela rota PATCH específica.
- Ao concluir uma OS, `data_conclusao` é registrada; edições posteriores preservam a data. Mudança de status e histórico são gravados na mesma transação.
- Cancelamento exige motivo e só é permitido para status `Aberta` ou `Em diagnóstico`. Status concluído ou já cancelado retorna conflito. Atualização e histórico de cancelamento compartilham transação.
- Exclusão física de OS é tentada somente pela rota DELETE; referências no histórico ou nos serviços associados podem causar `409`.

## Tabelas do schema

O schema contém sete tabelas de domínio e três tabelas de suporte à aplicação (`usuarios`, `idempotencia_ordem` e `fixflow_sessions`):

| Tabela | Uso e relações principais |
|---|---|
| `clientes` | Cadastro de clientes; email único no schema. |
| `tecnicos` | Técnicos e estado ativo; email único no schema. |
| `equipamentos` | Equipamentos ligados a clientes; número de série único no schema. |
| `servicos` | Catálogo e preço base. |
| `ordens_servico` | OS, ligada a equipamento e opcionalmente a técnico. |
| `historico_ordem` | Mudanças de estado e observações, ligada a OS e opcionalmente a técnico. |
| `ordem_servico_servicos` | Associação de OS e serviço, com quantidade e preço unitário. Não há endpoints para essa tabela. |
| `idempotencia_ordem` | Chave binária única, fingerprint SHA-256, `id_os` nullable e timestamp. Não possui FK para preservar o comportamento de exclusão física. |
| `usuarios` | Contas da aplicação, hash da senha, perfil, estado ativo e versão de sessão. |
| `fixflow_sessions` | Sessões persistidas pelo `MysqlSessionStore`, com SID binário, JSON validado, expiração em epoch milliseconds, estado de revogação e índice de expiração. |

O schema declara InnoDB e FKs entre equipamentos/clientes, OS/equipamentos/técnicos, histórico/OS/técnicos e associação OS/serviços. A tabela de idempotência não tem FK. Consulte `database/FixFlow_database.sql` para o schema de novas instalações.

A definição de `fixflow_sessions` usa sintaxe compatível com MariaDB 10.4, incluindo `CHECK (JSON_VALID(sess))`. Essa compatibilidade foi revisada estaticamente; a migration não foi executada nem validada contra uma instância MariaDB.

## Migrations manuais

As migrations versionadas em `database/migrations/` são scripts de execução manual, não são aplicadas pelo servidor ou pelos testes:

- `20261204_add_cancelada_status.sql`: atualiza `chk_os_status` para permitir `Cancelada`.
- `20261208_create_idempotencia_ordem.sql`: cria `idempotencia_ordem`.
- `20261213_create_usuarios.sql`: cria `usuarios` em `system_training`, incluindo `session_version`, quando a tabela ainda não existe.
- `20261214_add_session_version_to_usuarios.sql`: adiciona a coluna a uma tabela `usuarios` já existente que ainda não a possui. **Não aplique após `20261213_create_usuarios.sql` nem sobre uma instalação criada pelo schema principal**, pois nesses casos a coluna já existe.
- `20261212_create_fixflow_sessions_production.sql`: cria `fixflow_sessions` em `system_training` para o `MysqlSessionStore`.
- `20261212_create_fixflow_sessions.sql`: migration equivalente de `fixflow_sessions` para o schema isolado `system_training_test`; não use em produção.

As duas migrations de `fixflow_sessions` criam a mesma estrutura (colunas, chave primária, índice, restrição JSON, engine e charset/collation), variando somente o schema de destino. Em uma instalação nova, use o schema consolidado `database/FixFlow_database.sql` em vez de reaplicar essas migrations.

Antes de usar uma base existente, confirme o estado e faça backup. Não execute o arquivo completo `FixFlow_database.sql` em uma base existente: ele é um script de instalação que contém remoção/recriação de tabelas e inserção de dados de demonstração.

## Pendências conhecidas para entrega

- O schema cria a tabela `usuarios` vazia e não existe fluxo seguro de bootstrap do primeiro administrador. Uma instalação nova não pode autenticar nem usar a área de usuários até que um mecanismo de provisionamento seja decidido e executado por um operador autorizado. Não há credenciais padrão.
- O rate limiter permite cinco falhas por IP em 15 minutos, mas usa memória local: processos/instâncias não compartilham contadores e reinícios os apagam. Uma implementação compartilhada aguarda decisão sobre o ambiente de implantação.
- O `MysqlSessionStore` não tem rotina de limpeza para linhas expiradas/revogadas; a tabela pode crescer ao longo do tempo. Definir retenção e limpeza exige validação da concorrência e do ambiente MariaDB.
- O registro de idempotência não tem FK para preservar a exclusão de OS. A exclusão de uma OS pode deixar uma chave apontando para um `id_os` inexistente; o comportamento de replay nesse caso precisa de decisão de contrato.
- A interface ainda não oferece edição/exclusão de clientes e equipamentos, gerenciamento de técnicos/serviços, nem exclusão de OS. As rotas existentes aplicam as permissões no backend; expandir a interface requer definir o escopo de UX e as confirmações para operações destrutivas.
- As migrations são manuais, não têm registro de versão aplicado e devem ser executadas uma única vez no destino correto. A migration de idempotência tem schema de produção fixo; a preparação de integração usa uma cópia temporária ajustada para o schema de teste.
- Não há suíte de integração MariaDB para login/autorização: a base isolada dos testes de negócio não inclui as tabelas de usuários e sessões.
- A configuração de proxy reverso/TLS, a provisão inicial de administrador e o comportamento real de MariaDB 10.4 não foram validados neste ambiente.

## Códigos HTTP

- `200`: consulta, atualização, cancelamento ou exclusão concluídos.
- `201`: cadastro concluído, inclusive replay de uma chave de OS já processada.
- `400`: corpo JSON ausente/malformado, parâmetro inválido ou dado rejeitado por validação.
- `415`: charset ou codificação da requisição não suportados.
- `404`: rota ou recurso não encontrado.
- `409`: conflito, como chave de idempotência reutilizada com outro payload, duplicidade tratada ou referência que impede exclusão.
- `413`: corpo JSON acima do limite.
- `500`: falha interna. Os controllers mantêm os formatos de erro específicos de cada módulo.
