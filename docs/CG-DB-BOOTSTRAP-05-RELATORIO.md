# CG-DB-BOOTSTRAP-05 — VALIDAÇÃO DO BANCO NO START DESKTOP

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Sprint:** validação do banco a cada inicialização desktop  
**Status:** implementação concluída. Aguardando auditoria do Tech Lead.

Não houve `pnpm db:bootstrap --apply`, `pnpm db:install` real, migration automática, alteração de schema, DROP/TRUNCATE/RESET no oficial, mudança de PDV/fiscal/TEF/pagamentos nem operação SEFAZ. A CG-DB-BOOTSTRAP-06 não foi iniciada.

---

## 1. Diagnóstico do start desktop antes da alteração

O caminho operacional atual é `pnpm cds:start` → Electron desktop → `probeLocalPostgres` → spawn do Next.

Antes desta sprint, `electron/local-backend.ts`:

1. lia `DATABASE_URL` do arquivo de ambiente do servidor;
2. conectava e executava apenas `SELECT 1`;
3. lia `runtime/install-ready.json`;
4. liberava o start se `status = ready` e `migrationsPending = 0`.

O probe **não**:

- consultava `current_database()`, `current_user` ou `current_schema()`;
- comparava o banco conectado com o banco provisionado no READY;
- lia o journal `cds_schema_migrations`;
- conferia checksums;
- recusava migration pendente no banco;
- executava o pós-check estrutural da CG-DB-BOOTSTRAP-02.

Consequência: um READY antigo com `migrationsPending = 0` liberava o desktop mesmo com journal atrasado, checksum divergente ou estrutura incompleta. O runner de serviço com `CDS_REQUIRE_DB_READY=1` já chamava `db:check`; o desktop não.

A liberação operacional acontecia em `electron/main.ts`, função `ensureLocalBackendReady`. Se o probe retornasse `ok`, o Next era iniciado e a aplicação carregava. PDV e módulos ficavam acessíveis depois disso.

---

## 2. Arquivos inspecionados

- `scripts/cds-start.mjs`
- `electron/main.ts`
- `electron/local-backend.ts`
- `electron/local-backend.html`
- `scripts/server/start-next-with-fiscal-key.mjs`
- `scripts/server/production-runner.mjs`
- `scripts/install/ready-gate.mjs`
- `scripts/install/orchestrate.mjs`
- `scripts/db/bootstrap.mjs`
- `tests/instalacao-05f-desktop.test.mjs`
- `tests/instalacao-05g-e2e-desktop.test.mjs`
- `tests/instalacao-04-ready-gate.test.mjs`
- `docs/CG-DB-BOOTSTRAP-01-DIAGNOSTICO.md`

---

## 3. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `scripts/db/validate-desktop-start.mjs` | Novo validador somente leitura do start desktop |
| `electron/local-backend.ts` | `probeLocalPostgres` passa a chamar o validador; READY deixa de bastar |
| `electron/local-backend.html` | Mensagem de bloqueio deixa claro que READY sozinho não libera |
| `tests/db-desktop-start.test.mjs` | Testes em PostgreSQL descartável |
| `tests/instalacao-05f-desktop.test.mjs` | Passa a exigir o validador no probe |
| `tests/instalacao-05g-e2e-desktop.test.mjs` | Probe isolado não pode mais aprovar banco só com READY |
| `docs/CG-DB-BOOTSTRAP-05-RELATORIO.md` | Este relatório |

`bootstrap.mjs` não foi alterado. O start reutiliza `bootstrap.mjs --check`, que já identifica o banco e executa journal, checksum e pós-check.

---

## 4. Fluxo de validação implementado

A cada start desktop, antes de subir o Next:

1. Confirmar arquivo de ambiente e `DATABASE_URL`, sem imprimir a URL.
2. Ler o READY da instalação.
3. Comparar database e role da configuração com o READY.
4. Conectar em transação `READ ONLY`.
5. Ler `current_database()`, `current_user` e `current_schema()`.
6. Recusar se o banco, o usuário ou o schema conectados diferirem do provisionado.
7. Executar `node scripts/db/bootstrap.mjs --check`.
8. Exigir journal existente, checksums íntegros, `pendentes=0` e `estrutura=ok`.
9. Só então devolver `OK` e permitir o spawn do Next.

O `--check` reutiliza:

- identificação efetiva da CG-DB-BOOTSTRAP-03;
- journal e checksums SHA-256;
- pós-check estrutural da CG-DB-BOOTSTRAP-02.

Nenhuma etapa de start chama `--apply`.

---

## 5. Comportamento do READY

O READY continua obrigatório como prova de instalação concluída. Ele deixou de ser suficiente.

| Situação | Resultado |
|----------|-----------|
| READY ausente | Start bloqueado |
| READY presente e banco íntegro | Start liberado |
| READY presente e banco inconsistente | Start bloqueado |
| READY presente e banco diferente do provisionado | Start bloqueado |

O start não reescreve o READY para mascarar falha.

Mensagens de bloqueio não incluem senha nem `DATABASE_URL`. Quando há migration pendente, a mensagem informa que é necessária atualização controlada, mediante autorização do Product Owner, e que o sistema não aplica migrations automaticamente.

---

## 6. Testes executados e resultados

PostgreSQL descartável `cds_boot05_*`, comprovado diferente de `cds_Grafica` antes de qualquer escrita. SQLite não foi usado.

```
node --test tests/db-desktop-start.test.mjs
```

Resultado: 1 teste, 1 aprovado. O teste percorre todos os cenários pedidos no mesmo banco descartável.

| # | Caso | Resultado |
|---|------|-----------|
| 1 | Banco íntegro e atualizado libera o start | Aprovado. Validador e `probeLocalPostgres` retornaram `OK` |
| 2 | Banco inacessível bloqueia o start | Aprovado. `PG_INACESSIVEL` |
| 3 | Banco diferente do provisionado bloqueia | Aprovado. READY apontando para `cds_outro_cliente` |
| 4 | Journal ausente bloqueia | Aprovado. `JOURNAL_AUSENTE`; journal não foi recriado |
| 5 | Migration pendente bloqueia | Aprovado. `MIGRATIONS_PENDENTES` |
| 6 | Checksum divergente bloqueia | Aprovado. `CHECKSUM_DIVERGENTE` |
| 7 | Estrutura física incompleta bloqueia | Aprovado. coluna `vendas.emitente_cnpj_snapshot` ausente |
| 8 | READY presente não libera banco inconsistente | Aprovado. READY permaneceu no runtime isolado e o probe falhou |
| 9 | Falha no pós-check bloqueia | Aprovado. mesmo cenário de estrutura incompleta |
| 10 | Nenhum cenário executa migration automaticamente | Aprovado. após pendência, `0024` continuou ausente do journal |
| 11 | Nenhum cenário altera o banco oficial | Aprovado. snapshot oficial idêntico antes e depois |

Após cada bloqueio, o snapshot do descartável (journal, tabelas e colunas) permaneceu igual.

Regressões:

- `pnpm typecheck` — aprovado
- `pnpm electron:typecheck` — aprovado
- `tests/instalacao-05f-desktop.test.mjs` — aprovado
- `tests/instalacao-05g-e2e-desktop.test.mjs` — aprovado
- `tests/instalacao-04-ready-gate.test.mjs` — 10/10
- `tests/instalacao-03-orchestrate.test.mjs` — aprovado na primeira bateria conjunta
- `pnpm db:check` no oficial — `database=cds_Grafica`, `pendentes=0`, `estrutura=ok`

O probe isolado 05G, contra `cds_inst05_lab`, passou a recusar o start porque esse laboratório tem migrations pendentes. O READY homolog continua presente; ele não mascara a pendência. Nenhuma migration foi aplicada nesse banco.

---

## 7. Evidência de que nenhuma migration foi aplicada

No cenário de pendência:

- o journal do descartável ficou sem `0024_pagamento_recebido_troco_ordem.sql`;
- o start foi bloqueado;
- o journal continuou sem `0024` depois da validação.

No cenário de journal ausente, `cds_schema_migrations` continuou inexistente após o bloqueio.

O start desktop só executa `--check`.

---

## 8. Banco oficial

O oficial `cds_Grafica` foi apenas lido.

`pnpm db:check`:

```
Destino efetivo: database=cds_Grafica; usuario=cds_grafica_app; schema=public; servidor=127.0.0.1/32; porta=5432; PostgreSQL=19.0.
Schema public: inicializado; pendentes=0; estrutura=ok; PostgreSQL 19.0.
```

Os testes de start usaram snapshot `READ ONLY` do oficial antes e depois e encontraram o mesmo journal e a mesma contagem de vendas.

Não houve apply, install real, dump experimental, DROP, TRUNCATE ou RESET no oficial.

---

## 9. Limitações e ressalvas

- O banco de homologação `cds_inst05_lab` está atrás das migrations atuais. O start desktop isolado desse laboratório agora bloqueia até atualização controlada.
- O runner de serviço continua com o gate próprio; esta sprint alterou o start desktop.
- A validação depende de `bootstrap.mjs --check` conseguir ler o banco com a role da aplicação.
- Atualização de schema continua sendo operação controlada, fora do start, mediante autorização do PO.
- Não há correção automática de journal, estrutura ou READY.

---

## 10. Veredito técnico

**APROVADO**

O start desktop valida o banco a cada inicialização. READY sozinho não libera o sistema. Journal, checksum, pendências e estrutura física são conferidos. Banco conectado e banco provisionado são comparados. Banco íntegro libera; banco inconsistente bloqueia com mensagem clara. Nenhuma migration é aplicada no start. Os testes em PostgreSQL descartável passaram. O banco oficial permaneceu inalterado.

Aguardo auditoria do Tech Lead. A CG-DB-BOOTSTRAP-06 não foi iniciada.
