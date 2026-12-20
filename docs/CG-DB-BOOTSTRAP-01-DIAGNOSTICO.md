# CG-DB-BOOTSTRAP-01 — DIAGNÓSTICO DO BOOTSTRAP POSTGRESQL

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico técnico, somente leitura  
**Status:** diagnóstico concluído. Nenhuma correção foi implementada. Aguardando avaliação do PO.

Nenhuma migration, `pnpm db:bootstrap --apply`, criação ou recriação de banco, DROP, TRUNCATE, RESET, escrita no banco oficial, alteração de schema, alteração de código ou operação SEFAZ foi executada. O único arquivo criado nesta sprint é este relatório.

---

## 1. Resumo executivo

O CDS Gráfica já possui um executor versionado de migrations (`scripts/db/bootstrap.mjs`), um provisionador de banco e role (`scripts/install/postgres-provision.mjs`) e um orquestrador de instalação (`scripts/install/orchestrate.mjs`). Esse conjunto consegue criar a estrutura inicial de um banco PostgreSQL alcançável, registrar o journal `cds_schema_migrations`, aplicar somente migrations ausentes e recusar checksum divergente.

Esse conjunto ainda não atende ao objetivo completo da sprint. A inicialização da aplicação não aplica migrations pendentes. O desktop confia no marcador `runtime/install-ready.json` e não reexecuta `db:check`. Não há backup automático antes de alteração estrutural. O pós-check não valida as 16 colunas das migrations `0023` e `0024`, nem tipo, nulabilidade ou default. `db:check`, quando o journal existe, não inspeciona a estrutura física.

O banco oficial `cds_Grafica` foi apenas consultado. `pnpm db:check` retornou `pendentes=0`. O journal tem 25 registros, até `0024_pagamento_recebido_troco_ordem.sql`. As 16 colunas existem no banco e continuam fora da lista `requiredColumns` do bootstrap.

**Veredito:** NÃO APTO.

---

## 2. Arquivos inspecionados

| Arquivo | Papel |
|---------|-------|
| `package.json` | comandos `db:check`, `db:bootstrap`, `db:provision`, `db:install` e testes relacionados |
| `scripts/db/bootstrap.mjs` | executor de migrations, journal, checksum e pós-check |
| `scripts/install/postgres-provision.mjs` | criação de database e role da aplicação |
| `scripts/install/orchestrate.mjs` | sequência provision → bootstrap → check → READY |
| `scripts/install/ready-gate.mjs` | gate de inicialização do runner, somente leitura |
| `scripts/server/production-runner.mjs` | inicialização do serviço |
| `scripts/server/start-next-with-fiscal-key.mjs` | inicialização do Next usada pelo desktop |
| `scripts/cds-start.mjs` | comando desktop |
| `electron/local-backend.ts` | probe local do desktop |
| `electron/main.ts` | arranque do shell |
| `src/db/migrations/0000_initial_schema.sql` a `0024_pagamento_recebido_troco_ordem.sql` | sequência oficial |
| `drizzle/meta/_journal.json` | journal Drizzle, vazio e não usado pelo bootstrap |
| `src/app/(app)/configuracoes/page.tsx` | texto operacional de backup |
| `runtime/install-ready.json` | marcador READY atual |
| `tests/db-bootstrap.test.mjs` | teste do bootstrap |
| `tests/instalacao-02-postgres-provision.test.mjs` | testes unitários do provisionador |
| `tests/instalacao-02-postgres-provision-integration.test.mjs` | integração descartável, condicionada a URL admin |
| `tests/instalacao-03-orchestrate.test.mjs` | testes unitários do orquestrador |
| `tests/instalacao-03-orchestrate-integration.test.mjs` | integração do orquestrador |
| `tests/instalacao-04-ready-gate.test.mjs` | gate READY |
| `tests/implantacao-cliente.test.mjs` | teste antigo de bootstrap, ainda preso a `0011` e `app_db` |

A inspeção ficou restrita a bootstrap, criação de banco, migrations, journal, checksum, backup e inicialização.

---

## 3. Arquitetura atual do bootstrap

```text
pnpm db:provision     → cria ou preserva database + role cds_grafica_app
pnpm db:bootstrap     → scripts/db/bootstrap.mjs --apply
pnpm db:check         → scripts/db/bootstrap.mjs --check
pnpm db:install       → provision → bootstrap --apply → db:check → install-ready.json
```

O journal operacional é a tabela PostgreSQL `cds_schema_migrations`, com `migration_name`, `sha256` e `applied_at`. O arquivo `drizzle/meta/_journal.json` contém `{"version":"7","dialect":"postgresql","entries":[]}` e não participa da aplicação.

O bootstrap lê `DATABASE_URL`. Carrega `.env.local` por `dotenv`. Não recebe `--env-file`. Não imprime o nome do banco conectado. A mensagem de `--check` informa apenas schema, pendências e versão do PostgreSQL.

Modos:

- `--check`: abre transação, executa `SET TRANSACTION READ ONLY` e encerra com `ROLLBACK`.
- `--apply`: abre transação, toma `pg_advisory_xact_lock`, aplica o necessário e faz `COMMIT` ou `ROLLBACK`.

Há três caminhos de `--apply`:

1. Journal presente: valida checksums e aplica só as migrations ausentes.
2. Sem journal, schema vazio: aplica `0000` até a última migration e cria o journal.
3. Sem journal, schema com objetos: se o pós-check genérico passar, trata como instalação legada, aplica só `0009`, `0010`, `0014`, `0015` e `0016`, e grava no journal **todas** as migrations atuais.

---

## 4. Funcionamento da criação de banco

Existe mecanismo de criação automática do database individual, em `postgres-provision.mjs`, acionado por `pnpm db:provision` ou `pnpm db:install`.

| Pergunta | Achado |
|----------|--------|
| Cria banco automaticamente? | Sim, se o nome informado ainda não existir. `CREATE DATABASE` usa credencial administrativa. |
| Como identifica empresa/cliente? | Pelo nome do database informado na CLI. O padrão é `cds_Grafica`. O provisionador não lê CNPJ nem razão social. O cadastro da empresa ocorre depois, dentro do banco já apontado por `DATABASE_URL`. |
| Impede reutilizar banco de outro cliente? | Parcialmente. Se `.env.local` já aponta para outro host, banco ou usuário, o provisionamento aborta. Não há identificador de cliente gravado no database. |
| Protege banco já existente? | Preserva o database existente. Não o apaga. Também não recusa seguir sobre um banco já povoado. |

A role da aplicação é sempre `cds_grafica_app`, com `NOSUPERUSER NOCREATEDB NOCREATEROLE`. A senha administrativa não pode vir por argumento CLI. A senha da aplicação não é rotacionada se a role já existe.

Se o database padrão `cds_Grafica` já existir, uma nova instalação no mesmo servidor preserva esse banco. Não cria um segundo banco de cliente, a menos que o operador informe outro nome.

O teste unitário `plano: database existente preservado; role nova grava env` e o teste `apply: database já existente é preservado` confirmam essa política. Esses testes usam dublês; não criaram banco real nesta sprint.

---

## 5. Funcionamento das migrations

### 5.1 Estrutura inicial

Em schema vazio, `--apply` executa todos os arquivos `src/db/migrations/NNNN_*.sql` em ordem lexicográfica. O carregador exige sequência contínua a partir de `0000`. A ordem é determinística.

Toda a aplicação ocorre em uma transação. Em `--apply`, o advisory lock `cds-schema-bootstrap:<schema>` impede execução simultânea no mesmo schema. Falha no meio reverte a transação, inclusive o journal.

O orquestrador ainda usa lock de arquivo `runtime/cds-install.lock` para a instalação.

### 5.2 Atualizações

| Comportamento | Estado |
|---------------|--------|
| Detecta pendentes | Sim. `validateJournal` devolve arquivos ainda não registrados. |
| Aplica só pendentes | Sim, quando o journal existe. |
| Verifica checksum antes de executar | Sim, para cada registro já presente no journal. |
| Checksum diferente | Interrompe com `Journal de migrations inconsistente`. |
| Migration no journal e ausente no repositório | Interrompe com a mesma recusa. |
| Journal sem `0000` | Interrompe. |
| Falha durante a execução | `ROLLBACK`. O journal não avança. |
| Aplicação parcial anterior | Se o journal existe, a pendente é tentada de novo. Migrations `0019`–`0024` usam `IF NOT EXISTS`. Migrations antigas sem essa proteção podem falhar e reverter. |
| Lacuna no journal | Não é recusada como sequência quebrada. A migration faltante volta a aparecer como pendente e é reaplicada. |

`db:check` com pendências maiores que zero termina com código 0 e apenas informa `pendentes=N`. O bloqueio depende do chamador. O orquestrador e o gate do runner recusam `pendentes != 0`. O desktop não chama `db:check`.

### 5.3 Caminho legado

Se não houver journal e o pós-check genérico passar, `--apply` grava no journal todas as migrations atuais, inclusive `0023` e `0024`, sem executar o SQL dessas duas. Como `requiredColumns` não exige as 16 colunas, um banco legado sem journal poderia ser marcado como atualizado sem possuir a estrutura nova. O banco oficial atual tem journal, então esse caminho não é o estado de `cds_Grafica`. Continua sendo risco para bases antigas.

---

## 6. Validação de checksums e journal

O checksum é SHA-256 dos bytes do arquivo. O journal guarda esse valor no momento da aplicação.

`validateJournal` recusa:

- nome registrado sem arquivo correspondente;
- checksum diferente do arquivo atual;
- nome repetido na leitura.

A tabela tem `migration_name` como chave primária, o que impede duplicata nova. A leitura ainda trata repetição como inconsistência.

O que a validação não faz:

- não exige que o journal seja um prefixo contínuo `0000..N`;
- não confere se a estrutura física corresponde ao journal;
- não registra o nome do banco na saída de `db:check`.

Evidência atual, somente leitura, em `cds_Grafica`:

```text
Schema public: inicializado; pendentes=0; PostgreSQL 19.0.
```

Consulta `READ ONLY` posterior: journal com 25 registros, última migration `0024_pagamento_recebido_troco_ordem.sql`, usuário `cds_grafica_app`, `transaction_read_only = on`.

---

## 7. Auditoria do pós-check, incluindo as 16 colunas

A ressalva da CG-NFCE-65-12D e da CG-NFCE-65-12E permanece no código atual.

`schemaIssues` verifica:

- tabelas extraídas só do `CREATE TABLE` da migration `0000`;
- existência dos nomes em `requiredColumns`;
- existência dos nomes em `requiredConstraints`.

Não verifica tipo, nulabilidade nem default. Não inclui:

- as 13 colunas de `0023` em `vendas`;
- `valor_recebido`, `troco` e `ordem` de `0024` em `pagamentos_recebimentos`;
- colunas de `0019`, `0020` e `0022`;
- a tabela `parametros_tributarios_rtc` de `0021`.

Busca em `scripts/db/bootstrap.mjs` por `emitente_razao_social_snapshot`, `regime_tributario_snapshot`, `valor_recebido`, `f12_ativo`, `cst_snapshot` e `parametros_tributarios_rtc`: nenhuma ocorrência.

Além disso, `--check` com journal presente **não chama** `schemaIssues`. Ele valida checksums e conta pendências. Um journal correto, nesse modo, não prova estrutura física correta.

`--apply` chama `schemaIssues` depois de aplicar pendências. Mesmo assim, a ausência das 16 colunas não faria o pós-check falhar.

Leitura atual de `cds_Grafica`, somente para confrontar banco e código:

- 16 colunas presentes;
- 13 colunas de `vendas` com tipo `text`, `is_nullable = YES`, `column_default = NULL`;
- `valor_recebido` e `troco` com tipo `numeric`, anuláveis, sem default;
- `ordem` com tipo `integer`, anulável, sem default.

O banco oficial está estruturalmente correto por causa da aplicação controlada da CG-NFCE-65-12E. O bootstrap não é quem comprova isso.

Tabelas criadas depois de `0000`, como `pdv_terminais`, `pdv_caixa_sessoes`, `venda_eventos` e `parametros_tributarios_rtc`, também não entram em `expectedTableNames`. Algumas colunas posteriores entraram em `requiredColumns`; as de `0023` e `0024` não.

---

## 8. Auditoria do backup

Não existe rotina de backup de banco no bootstrap, no provisionador, no orquestrador nem na inicialização.

| Pergunta | Achado |
|----------|--------|
| Backup automático ou controlado no fluxo de schema? | Não |
| Momento | Não há momento definido no código de bootstrap |
| Verifica se o arquivo foi criado? | Não há criação |
| Valida integridade? | Não |
| Falha de backup | Não há fluxo; a migration seguiria sem backup |

A tela de configurações ainda afirma: `pg_dump app_db` agendado diariamente. Esse texto não corresponde a um script encontrado em `scripts/`. O banco oficial atual é `cds_Grafica`, não `app_db`.

Os backups usados nas sprints CG-NFCE-65-06 e CG-NFCE-65-12E foram procedimentos manuais autorizados, fora do mecanismo de bootstrap.

O backup da chave fiscal em `scripts/fiscal-key/backup.mjs` não é backup do PostgreSQL.

---

## 9. Integração com a inicialização da aplicação

O bootstrap **não** é acionado automaticamente ao iniciar o sistema.

| Caminho | O que faz no start |
|---------|-------------------|
| `pnpm db:bootstrap` | Aplica pendências. Só quando o operador executa o comando. |
| `pnpm db:install` | Provisiona, aplica bootstrap, exige `pendentes=0` e grava READY. Instalação, não start. |
| `scripts/server/production-runner.mjs` | Não aplica migration. Só valida READY e `db:check` se `CDS_REQUIRE_DB_READY=1`. |
| `scripts/server/start-next-with-fiscal-key.mjs` | Sobe o Next. Não chama bootstrap nem `db:check`. |
| Desktop (`electron/local-backend.ts`) | `SELECT 1` e leitura de `install-ready.json`. Exige `status = ready` e `migrationsPending = 0` no arquivo. Não consulta o journal. Não compara database/host/role do marcador com `DATABASE_URL`. |

Consequências:

- Sem migrations pendentes, o sistema inicia se o marcador READY estiver presente. O runner com a flag ainda revalida o journal via `db:check`.
- Com migrations pendentes, o runner com `CDS_REQUIRE_DB_READY=1` recusa o start. O desktop pode iniciar se o marcador antigo ainda disser `migrationsPending = 0`.
- Inconsistência de checksum bloqueia `db:check` e, portanto, o runner com a flag. O desktop não detecta essa inconsistência no probe atual.
- Desenvolvimento local, sem a flag, inicia sem gate READY. O próprio runner registra `gate READY inativo`.

O marcador atual `runtime/install-ready.json` aponta para `cds_Grafica`, `127.0.0.1:5432`, role `cds_grafica_app`, `migrationsPending: 0`, `createdAt: 2026-12-19T00:23:19.087Z`. Esse arquivo não registra a última migration. Depois de uma nova versão com migrations novas, o marcador antigo continua dizendo zero pendências até nova instalação.

Risco de banco incorreto:

- `pnpm db:bootstrap` aplica no `DATABASE_URL` efetivo, sem confirmar o nome esperado.
- `.env.local` atual aponta para o oficial; um comando solto escreve nesse banco.
- O orquestrador injeta a URL do `.env.local` alvo no processo filho, o que reduz o risco dentro de `db:install`.
- O desktop não confere se o READY pertence ao banco da URL.

WinSW está arquivado. O caminho operacional atual do produto local é o desktop, e esse caminho não revalida migrations no start.

---

## 10. Testes e evidências

Nenhum teste desta sprint escreveu em `cds_Grafica`. `INSTALACAO02_ADMIN_URL` estava ausente. As integrações que criariam banco descartável não foram aprovadas.

### 10.1 `pnpm db:check`

- Banco: `cds_Grafica`, oficial, somente leitura.
- Comando: `pnpm db:check`
- Resultado: código 0; `Schema public: inicializado; pendentes=0; PostgreSQL 19.0.`

### 10.2 Consulta READ ONLY das 16 colunas

- Banco: `cds_Grafica`
- Garantia: `BEGIN READ ONLY`, `transaction_read_only = on`, `ROLLBACK`
- Resultado: 25 migrations, última `0024`; 16 colunas presentes, anuláveis, sem default

### 10.3 `pnpm db:install --dry-run`

- Sem PostgreSQL de escrita.
- Resultado: código 0; plano impresso; `Marcador READY existente será preservado neste dry-run.`

### 10.4 `pnpm test:instalacao02`

- Banco oficial: não usado como alvo de escrita.
- Integração real: não executada. Saída: `IMPEDIMENTO: INSTALACAO02_ADMIN_URL ausente. ... Integração PostgreSQL NÃO aprovada neste ambiente.`
- Unitários: 14 testes passaram, 0 falharam, duração 1690 ms.
- Entre eles: preservação de database existente e aborto quando `DATABASE_URL` aponta para outro cliente.

### 10.5 `pnpm test:instalacao03`

- Integração real: não executada. Saída: `IMPEDIMENTO: INSTALACAO02_ADMIN_URL ausente. Integração end-to-end do orquestrador NÃO aprovada neste ambiente. cds_Grafica oficial não foi usado como descartável.`
- Unitários e dry-run: 20 testes passaram, 0 falharam, duração 1371 ms.
- Cobrem ordem provision → bootstrap → check → READY, recusa de pendências e preservação do READY no dry-run.

### 10.6 `pnpm test:instalacao04`

- 16 testes passaram, 0 falharam, duração 746 ms.
- Cobrem gate inativo sem a flag, READY ausente, identidade incompatível e migrations pendentes no runner.
- O teste do XML lê o template arquivado do WinSW, não o start desktop.

### 10.7 Testes não executados

| Teste | Motivo |
|-------|--------|
| `pnpm test:db:bootstrap` | Cria e apaga schemas; a URL oficial atual é `cds_Grafica`, e o teste ainda exige `app_db` com usuário `postgres`. A lista esperada do journal para em `0017`. |
| `tests/implantacao-cliente.test.mjs` | Ainda exige `DATABASE_URL` `/app_db` e última migration `0011`. |
| `pnpm db:bootstrap` | Proibido nesta sprint. |
| Integração de provisionamento real | Sem URL administrativa descartável. |

Não se afirma que o bootstrap completo foi reexecutado nesta sprint. A evidência de aplicação de `0023` e `0024` permanece a da CG-NFCE-65-12E, confirmada agora só por leitura.

---

## 11. Problemas encontrados

| ID | Classificação | Problema | Evidência |
|----|---------------|----------|-----------|
| P1 | BLOQUEADOR | A inicialização não aplica migrations pendentes e o desktop não reconsulta o journal. Uma versão nova pode subir sobre schema antigo. | `local-backend.ts` lê só o marcador; `start-next-with-fiscal-key.mjs` não chama bootstrap. |
| P2 | BLOQUEADOR | Não há backup antes de alteração estrutural. Falha de backup não interrompe migration porque o backup não faz parte do fluxo. | Ausência de `pg_dump` em `scripts/db` e `scripts/install`. |
| P3 | ALTO | `--check` com journal não valida estrutura física. Journal correto não prova colunas corretas. | `bootstrap.mjs` linhas 251–257. |
| P4 | ALTO | Pós-check não reconhece as 16 colunas de `0023` e `0024`, nem tipo, nulabilidade ou default. A ressalva da 12D/12E permanece. | `requiredColumns` sem essas colunas; busca sem ocorrências. |
| P5 | ALTO | Caminho legado sem journal pode registrar `0023` e `0024` como aplicadas sem executar o SQL. | `bootstrap.mjs` linhas 326–332, combinado com P4. |
| P6 | ALTO | `pnpm db:bootstrap` aplica no banco de `DATABASE_URL` sem confirmar o destino e sem pedir autorização. | `package.json`: `db:bootstrap` = `--apply`; bootstrap não imprime `current_database()`. |
| P7 | ALTO | Provisionamento preserva database existente com o nome informado. Nova instalação no padrão `cds_Grafica` reutiliza o banco já presente. | `planejarProvisionamento`: `preservar_database`. |
| P8 | ALTO | Desktop não confere identidade do marcador READY contra `DATABASE_URL`. | `probeLocalPostgres` não compara `database`, `host` nem `appRole`. |
| P9 | MÉDIO | `db:check` com pendências termina com código 0. O bloqueio depende do chamador. | Saída `pendentes=N` sem `exitCode = 1`. |
| P10 | MÉDIO | Testes oficiais do bootstrap e da implantação estão defasados (`app_db`, journal até `0017` ou `0011`). | `tests/db-bootstrap.test.mjs`, `tests/implantacao-cliente.test.mjs`. |
| P11 | MÉDIO | Provisionador concede `TRUNCATE` em todas as tabelas à role da aplicação. | `GRANT ... TRUNCATE ... ON ALL TABLES`. |
| P12 | MÉDIO | Tabelas criadas após `0000` não entram na lista de tabelas esperadas do pós-check. | `expectedTableNames` lê só a migration base. |
| P13 | BAIXO | `validateJournal` não exige journal contínuo. Lacuna vira pendência e reaplica. | Função filtra só o que não está em `recorded`. |
| P14 | BAIXO | Marcador READY não registra a última migration nem o checksum do conjunto. | `runtime/install-ready.json` atual. |
| P15 | INFORMATIVO | `drizzle/meta/_journal.json` está vazio e pode confundir auditoria. | Arquivo lido nesta sprint. |
| P16 | INFORMATIVO | Texto da tela de configurações ainda cita `pg_dump app_db` diário. | `src/app/(app)/configuracoes/page.tsx`. |
| P17 | INFORMATIVO | Integração real de provisionamento e orquestração não pôde ser reexecutada neste ambiente. | `INSTALACAO02_ADMIN_URL` ausente. |

---

## 12. Riscos operacionais

1. Atualizar o sistema em cliente já instalado sem rodar `db:install` ou `db:bootstrap` deixa o desktop abrir contra schema antigo, se o READY anterior permanecer.
2. Rodar `pnpm db:bootstrap` no diretório com `.env.local` oficial altera `cds_Grafica` imediatamente.
3. Instalar um segundo cliente no mesmo PostgreSQL, sem trocar o nome do database, preserva e reutiliza o banco do primeiro.
4. Aplicar migrations sem backup manual deixa o operador sem ponto de retorno gerado pelo próprio produto.
5. Confiar em `db:check` com `pendentes=0` aceita banco com journal completo e coluna faltante, porque o check não lê a estrutura.
6. Base legada sem journal pode ser carimbada como atual até `0024` sem as colunas novas.

O banco oficial, neste momento, não está nesse estado de pendência: leitura atual confirmou journal até `0024` e as 16 colunas presentes.

---

## 13. Funcionalidades já concluídas

- Criação de database e role restrita, quando o database ainda não existe.
- Recusa de misturar `DATABASE_URL` de outro host, banco ou usuário.
- Preservação de database já existente, sem DROP.
- Aplicação ordenada das migrations em schema vazio.
- Journal PostgreSQL com checksum SHA-256.
- Aplicação só de migrations pendentes quando o journal existe.
- Recusa de checksum divergente e de migration registrada sem arquivo.
- Transação única e advisory lock no `--apply`.
- `db:check` somente leitura.
- Orquestrador com lock, invalidação de READY em falha e exigência de `pendentes=0` para gravar READY.
- Gate do runner, quando `CDS_REQUIRE_DB_READY=1`, recusa start com pendência ou identidade incompatível.
- Estado atual do oficial: 25 migrations, pendentes 0, 16 colunas presentes.

---

## 14. Funcionalidades pendentes

- Backup verificado antes de alteração estrutural, com interrupção se o arquivo falhar.
- Aplicação controlada de pendências na atualização de versão, ou bloqueio explícito até a atualização autorizada.
- Start do desktop revalidando journal, checksum e identidade do banco, não só o marcador.
- Pós-check de estrutura após migration, incluindo as 16 colunas, tipos, nulabilidade e ausência de default indevido.
- `db:check` capaz de denunciar estrutura divergente, não apenas pendência de journal.
- Recusa de carimbar journal legado sem comprovar as migrations posteriores.
- Identificação do cliente na criação do banco, além do nome padrão `cds_Grafica`.
- Confirmação explícita do database alvo antes de `--apply`.
- Atualização dos testes de bootstrap e implantação para `cds_Grafica` de laboratório descartável e journal até a última migration.
- Retirada ou cumprimento real do texto de backup diário da tela de configurações.

---

## 15. Proposta de sequência mínima de implementação

Nada disto foi implementado nesta sprint. A sequência abaixo é proposta para autorização posterior do PO.

1. **CG-DB-BOOTSTRAP-02 — pós-check estrutural.** Incluir no bootstrap a verificação das colunas de `0019` a `0024`, com tipo, nulabilidade e default. Fazer `--check` também validar estrutura quando o journal existir. Impedir o carimbo legado sem essa prova.
2. **CG-DB-BOOTSTRAP-03 — destino e bloqueio.** Fazer `--apply` e `--check` imprimirem e conferirem o database alvo. Fazer `db:check` falhar quando houver pendência, ou manter código 0 somente se todos os chamadores oficiais já recusarem pendência, inclusive o desktop.
3. **CG-DB-BOOTSTRAP-04 — backup obrigatório.** Antes de `--apply` em banco já inicializado, gerar dump, validar com `pg_restore --list` e abortar se o backup falhar.
4. **CG-DB-BOOTSTRAP-05 — start da aplicação.** No desktop e no runner, reconsultar o journal. Diante de pendência ou checksum inválido, bloquear a inicialização. Não aplicar migration no start sem autorização explícita do PO.
5. **CG-DB-BOOTSTRAP-06 — instalação por cliente.** Exigir nome de database próprio por cliente, recusar reutilizar banco povoado de outra instalação e atualizar os testes defasados para PostgreSQL descartável.

A ordem prioriza prova de estrutura e proteção do banco existente antes de automatizar a aplicação de migrations no start.

---

## 16. Veredito final

**NÃO APTO**

O executor de migrations existe e, no banco oficial atual, o journal está em dia. Isso não torna o produto apto ao objetivo desta sprint.

O sistema ainda não:

- cria com segurança um banco novo para cada cliente sem risco de reutilizar `cds_Grafica`;
- detecta e trata migrations pendentes ao iniciar uma nova versão no caminho desktop;
- faz backup antes de alteração estrutural;
- bloqueia a inicialização desktop diante de journal ou estrutura divergente;
- comprova, no pós-check, as 16 colunas de `0023` e `0024`.

Evidências centrais:

- `requiredColumns` não contém as colunas novas;
- `--check` com journal não chama `schemaIssues`;
- desktop lê apenas `install-ready.json`;
- nenhum script de bootstrap ou instalação executa `pg_dump`;
- `pnpm db:check` atual: `pendentes=0`, o que confirma o oficial de hoje e não corrige as lacunas do mecanismo.

Nenhuma correção foi feita. O PO avaliará este diagnóstico e autorizará separadamente a próxima sprint de implementação.
