# CG-INSTALACAO-01 — Diagnóstico do provisionamento PostgreSQL

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Tipo:** somente diagnóstico (sem alteração de código, migrations, schema ou ambiente)  
**Objetivo:** preparar a instalação automática — inventário do que existe, lacunas e arquitetura proposta

---

## 1. Resumo executivo

Hoje a cadeia **schema** (migrations 0000→0018 + journal `cds_schema_migrations`) já é aplicada de forma versionada e idempotente por `scripts/db/bootstrap.mjs`, desde que exista um banco PostgreSQL alcançável via `DATABASE_URL`.

**Não existe** no repositório um provisionador que:

- crie o database exclusivo do cliente;
- crie/restrinja a role `cds_grafica_app`;
- peça senha administrativa só em memória e a descarte;
- grave apenas a URL operacional (app) em `.env.local` / env do serviço;
- **bloqueie** a subida do Next até `db:check` com pendentes=0.

O provisionamento de DB/role no lab foi **manual** (ex.: CG-ELECTRON-06B-02). A role app oficial **não** tem `CREATEDB` / `SUPERUSER` / `CREATEROLE` — correto para operação; inadequado para auto-criar bancos sem um passo admin separado.

**Veredito:** base de migrations e inicializador fiscal estão prontos para reutilizar; falta uma camada **instalador/provisionador PostgreSQL** (admin efêmero → app permanente) antes de automatizar a instalação de cliente.

---

## 2. Inventário do que existe

### 2.1 Scripts e package.json

| Script | Função |
|--------|--------|
| `pnpm db:bootstrap` | `bootstrap.mjs --apply` — aplica migrations pendentes |
| `pnpm db:check` | `bootstrap.mjs --check` — somente leitura |
| `pnpm test:db:bootstrap` | Teste de bootstrap em schema isolado (exige `DATABASE_URL` admin/lab) |
| `pnpm server:dev` / `server:next` | Next + recuperação da chave fiscal (DPAPI) |
| `pnpm server:start` | `production-runner.mjs` (lock, logs, health loop, chave fiscal) |
| `pnpm service:prepare` / `service:install` | Layout + WinSW (XML **sem** `DATABASE_URL`) |

Não há script `install:postgres`, `db:provision`, `createdb` ou equivalente.

### 2.2 `scripts/db/bootstrap.mjs` (oficial de schema)

| Capacidade | Estado |
|------------|--------|
| Fonte das migrations | `src/db/migrations/*.sql` ordenados `0000`…`N` (hoje até **0018**) |
| Journal | Tabela `cds_schema_migrations` (`migration_name`, `sha256`, `applied_at`) |
| Checksum | SHA-256 do arquivo; divergência → aborta |
| Lock | `pg_advisory_xact_lock` em `--apply` |
| Transação | BEGIN…COMMIT; falha pós-validação → ROLLBACK |
| Banco vazio (`public`) | Aplica **toda** a cadeia + cria journal |
| Já com journal | Aplica só pendentes; reexecução sem pendências é no-op |
| Legado sem journal, schema “completo” | Reconhece; aplica remendos conhecidos; materializa journal **sem** reexecutar 0000 |
| Schema parcial / objetos estranhos | **Recusa** (não sobrescreve) |
| `--check` | READ ONLY; não altera |
| Cria database | **Não** |
| Cria role / GRANT | **Não** |
| Exige | `DATABASE_URL` já apontando para um DB existente; PostgreSQL ≥ 14 |

Validação pós-apply: tabelas do baseline 0000 + lista `requiredColumns` / `requiredConstraints` (inclui PDV 0018: `pdv_terminais`, `idempotency_key`, XOR recebimentos, etc.).

### 2.3 Migrations e “journal” Drizzle

- **Cadeia oficial runtime:** arquivos SQL em `src/db/migrations/` (0000…0018), **não** o output `drizzle/` do Kit.
- `drizzle.config.ts`: `schema: ./src/db/schema.ts`, `out: ./drizzle`, credencial = `DATABASE_URL` de `.env.local`. Serve a geração/inspeção; **não** há `drizzle-kit migrate` nos scripts de produção.
- Não há `meta/_journal.json` Drizzle Kit consumido pelo bootstrap — o journal operacional é `cds_schema_migrations` no próprio PostgreSQL.

### 2.4 Conexão e `DATABASE_URL`

| Ponto | Comportamento atual |
|-------|---------------------|
| Arquivo | `.env.local` (gitignored); **não** há `.env.example` no repo |
| Consumidores | `src/db/index.ts` (Pool Drizzle), bootstrap, inicializadores (via `dotenv`) |
| Lab documentado | `postgresql://cds_grafica_app:***@127.0.0.1:5432/cds_Grafica` |
| Redação em logs | `scripts/server/lib/redact.mjs` — mascara userinfo / `DATABASE_URL=` |
| WinSW | Template proíbe `<env name="DATABASE_URL">`; URL vem do ambiente da máquina/serviço ou `.env.local` legível pela conta do serviço |
| Electron | Sem `pg`, sem `DATABASE_URL` (thin-client HTTP) |

### 2.5 Inicialização do Next e “banco pronto”

| Componente | Gate de banco? |
|------------|----------------|
| `start-next-with-fiscal-key.mjs` | Só gate de **chave fiscal** (store / proibição de chave em `.env.local`). Sobe Next mesmo se PG estiver fora. |
| `production-runner.mjs` | Loga presença de `DATABASE_URL` (sem senha); health periódico; **não** encerra o processo se `/api/health` degradar por falha de banco. |
| `GET /api/health` | `select 1` → `{ ok: true }` ou 500 `{ ok: false }`. |
| WinSW | `delayedAutoStart`; restart só se o **processo** cair — alinhado a “health PG ruim ≠ restart loop”. |

Conclusão: o sistema **pode iniciar antes** do banco estar migrado/saudável. Para instalação automática, isso precisa de um gate explícito **antes** do runner (fase de provisionamento), não dentro do loop de health atual.

### 2.6 Empresa única / CNPJ

Domínio de implantação (`cadastrarEmpresaInicial` / `editarEmpresaExistente`) já exige **no máximo uma** empresa na instalação. Isso é pós-schema (fluxo de primeiro acesso), independente do CREATE DATABASE.

### 2.7 Custódia fiscal (preservar)

- Store DPAPI em `%PROGRAMDATA%\CDS Grafica\secrets` via `scripts/fiscal-key/*`.
- Inicializadores oficiais injetam chave só na memória do processo Next.
- Instalador PostgreSQL **não** deve tocar store, backup fiscal nem colocar `CDS_FISCAL_ENCRYPTION_KEY` em arquivo.

### 2.8 Distribuição Windows

- Serviço: WinSW + `production-runner.mjs`; conta sugerida LocalService / dedicada.
- Estação: Electron pack **sem** stack Next/PG (CG-ELECTRON-05).
- Checklist servidor (CG-ENTREGA-01): Postgres pré-instalado, DB `cds_Grafica`, `DATABASE_URL` só no servidor — ainda **procedimento manual**.

---

## 3. Respostas às perguntas do escopo

### 1) Como criar o database durante a instalação?

**Hoje:** manual (`createdb` / `CREATE DATABASE` como superuser), nome canônico de lab `cds_Grafica` (case-sensitive).

**Proposta:** etapa **admin-only** do instalador:

1. Implementador informa host/porta (default `127.0.0.1:5432`) e senha do superuser **só no prompt** (stdin / diálogo; nunca gravar).
2. Conectar a `postgres` (DB de manutenção).
3. Se database alvo **não** existir → `CREATE DATABASE "cds_Grafica"` (ou nome escolhido por cliente, **um DB por instalação**).
4. Se existir → **não** dropar; seguir para detecção de conteúdo (item 5).

Pré-requisito: PostgreSQL já instalado/serviço rodando (fora do escopo do app).

### 2) Como criar o usuário restrito `cds_grafica_app`?

**Hoje:** role criada manualmente; flags confirmadas: LOGIN sem SUPERUSER/CREATEDB/CREATEROLE.

**Proposta (SQL admin, idempotente):**

```text
CREATE ROLE cds_grafica_app LOGIN PASSWORD '<gerada>';
-- ou ALTER ROLE ... PASSWORD se já existir e a instalação autorizar rotação
REVOKE ALL ON DATABASE ... FROM PUBLIC;  -- política a fechar (lab ainda herda CONNECT via PUBLIC)
GRANT CONNECT ON DATABASE "cds_Grafica" TO cds_grafica_app;
GRANT USAGE, CREATE ON SCHEMA public TO cds_grafica_app;  -- CREATE necessário para bootstrap criar tabelas/journal na 1ª vez
-- Após bootstrap: opcionalmente REVOKE CREATE ON SCHEMA public (endurecimento pós-migrate)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO cds_grafica_app;
ALTER DEFAULT PRIVILEGES ... GRANT ...
-- Sem CREATEDB / CREATEROLE / SUPERUSER
```

Senha da role: gerada pelo instalador (CSPRNG), gravada **somente** na `DATABASE_URL` operacional.

### 3) Como aplicar toda a cadeia oficial em banco vazio?

**Já resolvido** pelo bootstrap:

```text
DATABASE_URL=postgresql://cds_grafica_app:***@127.0.0.1:5432/cds_Grafica
pnpm db:bootstrap   # --apply em public vazio → 0000…0018 + journal
pnpm db:check       # pendentes=0
```

O instalador deve invocar exatamente esses entrypoints (ou o módulo extraído), **nunca** `drizzle-kit push` nem SQL ad-hoc paralelo.

### 4) Como configurar conexão sem senha administrativa?

| Segredo | Onde fica |
|---------|-----------|
| Senha `postgres` (admin) | Apenas memória do processo de provisionamento; descartada ao fim; **nunca** `.env`, XML, Electron, logs |
| Senha `cds_grafica_app` | Só em `DATABASE_URL` no servidor (`.env.local` e/ou env do serviço Windows), com ACL restrita |
| Logs | Continuar usando `redactSecrets` / `describeDatabaseUrlPresence` |

Fluxo: admin efêmero → cria DB/role → escreve URL app → encerra sessão admin → bootstrap e runtime usam **somente** app.

### 5) Como detectar banco já existente sem sobrescrever?

Ordem sugerida (somente leitura primeiro):

1. `SELECT 1 FROM pg_database WHERE datname = …`
2. Conectar como app (ou admin read-only) e:
   - `db:check` / inspeção de `cds_schema_migrations`;
   - contagem de tabelas user + `empresas` / `usuarios`.
3. Matriz de decisão:

| Estado | Ação |
|--------|------|
| DB inexistente | Criar + bootstrap completo |
| DB existe, schema vazio, sem journal | Bootstrap completo |
| DB existe, journal ok, pendentes=0 | **No-op** schema; seguir verificação |
| DB existe, journal ok, pendentes>0 | Aplicar só pendentes (`--apply`) |
| DB existe, objetos parciais / journal inconsistente | **Abortar** com mensagem (igual política atual do bootstrap) |
| DB existe com dados de outra instalação / CNPJ | **Abortar** — não misturar clientes |

Nunca `DROP DATABASE` automático na instalação.

### 6) Como recuperar instalação interrompida sem duplicar?

Já parcialmente coberto pelo bootstrap:

- Transação única no apply; falha → rollback das migrations daquele lote.
- Journal + checksum → reexecução não reaplica o mesmo arquivo.
- Advisory lock → duas instalações concorrentes não intercalam.

O provisionador novo deve ser **faseado e idempotente**:

| Fase | Marcador | Reexecução |
|------|----------|------------|
| A – DB/role | `pg_database` / `pg_roles` | CREATE IF NOT EXISTS / skip |
| B – URL app | `.env.local` presente e parseável | Não regenerar senha sem flag explícita |
| C – Migrations | journal | Só pendentes |
| D – Verify | `db:check` + colunas/constraints | Só leitura |
| E – Ready | flag/arquivo `runtime/install-ready.json` (proposto) ou exit code do orquestrador | Gate do serviço |

Interrupção entre A e C: ao rerodar, não recria DB; segue para C.  
Interrupção no meio do apply: TX reverte; rerodar aplica de novo com segurança.

### 7) Verificações finais (tabelas, índices, constraints)

Reutilizar e, se necessário, **estender** a lista já em `bootstrap.mjs` (`requiredColumns`, `requiredConstraints`, tabelas do 0000).

Checklist mínimo pós-install:

- `pnpm db:check` → inicializado, `pendentes=0`;
- PostgreSQL ≥ 14;
- constraints PDV/pagamentos (XOR, status caixa, etc.);
- role app sem `CREATEDB`;
- `/api/health` → `ok: true` **após** Next subir (fase seguinte).

### 8) Iniciar o sistema só com banco pronto?

**Gap atual:** runner/inicializador não bloqueiam por schema.

**Proposta:** orquestrador de instalação (PowerShell ou `scripts/install/…`):

1. Provisionamento admin + bootstrap + `db:check` exit 0.  
2. Só então: `pnpm server:start` / `service:install -ConfirmInstall`.  
3. Opcional: preflight no runner (`CDS_REQUIRE_DB_READY=1`) que falha o boot se `db:check` interno falhar — **sem** mudar a política de health degradado em runtime já homologada (evitar restart storm).

---

## 4. Arquitetura proposta

```
[Implementador]
    │  Postgres já instalado (serviço Automatic)
    ▼
┌─────────────────────────────────────────────┐
│  Instalador CDS (admin efêmero)             │
│  - prompt senha postgres (memória)          │
│  - CREATE DATABASE (1 por cliente)          │
│  - CREATE/ALTER ROLE cds_grafica_app        │
│  - GRANT mínimos                            │
│  - gera senha app → grava DATABASE_URL      │
│    só em .env.local / env do serviço        │
│  - DESCARTA credencial admin                │
└──────────────────┬──────────────────────────┘
                   │ DATABASE_URL = app only
                   ▼
┌─────────────────────────────────────────────┐
│  bootstrap.mjs --apply / --check            │
│  (já existente — cadeia 0000…0018)          │
└──────────────────┬──────────────────────────┘
                   │ pendentes=0
                   ▼
┌─────────────────────────────────────────────┐
│  Inicializador oficial Next                 │
│  production-runner / start-next-with-fiscal │
│  + store DPAPI (inalterado)                 │
└──────────────────┬──────────────────────────┘
                   │ HTTP LAN :3000
                   ▼
              Electron estação
           (sem PostgreSQL)
```

**Princípios obrigatórios (já alinhados ao produto):**

- Um banco exclusivo por cliente; uma empresa/CNPJ por instalação.  
- Electron nunca acessa PostgreSQL.  
- Admin só no provisionamento.  
- App role sem `CREATEDB`.  
- Nenhuma senha admin em disco/logs/Electron.  
- Preservar custódia fiscal e wrappers oficiais de start.

---

## 5. Arquivos necessários (futuras sprints — não criar agora)

| Artefato proposto | Papel |
|-------------------|--------|
| `scripts/install/postgres-provision.mjs` (ou `.ps1` + módulo JS) | CREATE DATABASE/ROLE/GRANT; prompt admin; escrita segura de `.env.local` |
| `scripts/install/orchestrate.mjs` | Sequência A→E; idempotência; exit codes |
| `docs/CG-INSTALACAO-02-…` | Implementação do provisionador |
| Extensão opcional de `required*` no bootstrap | Se novas migrations após 0018 |
| Template `.env.local.example` **sem segredos** | Documentar chaves (`DATABASE_URL=`) para implementador |
| Testes em DB descartável | Exigem admin/`CREATEDB` ou `*_TEMP_DATABASE_URL` — lab atual é limitado |

**Não alterar nesta linha:** migrations históricas, schema Drizzle por push, Electron, provisionador fiscal, XML WinSW (exceto documentação de ordem de instalação).

---

## 6. Riscos e dependências

| Risco | Impacto | Mitigação |
|-------|---------|-----------|
| Role app sem `CREATE` em `public` | Bootstrap falha ao criar tabelas | GRANT `CREATE` na 1ª instalação; endurecer depois se desejado |
| Nome `cds_Grafica` case-sensitive | URL/`createdb` errado | Sempre citar identificador entre aspas; documentar nome canônico |
| `PUBLIC` ainda com CONNECT em outros DBs | Superfície lateral | Etapa opcional de endurecimento (REVOKE) — cuidado multi-tenant no mesmo cluster |
| Senha admin vazada em histórico de shell | Compromete cluster | Prompt interativo; sem args CLI; limpar variáveis |
| Regenerar senha app em reinstall | Quebra serviço já configurado | Só rotacionar com flag `--rotate-app-password` |
| Subir Next antes do bootstrap | Health 500 / UX quebrada | Gate do orquestrador |
| Lab sem superuser/`CREATEDB` | Não prova CREATE DATABASE automatizado | Homologar em máquina com `postgres` admin (já notado em ENTREGA-01/02) |
| Conta WinSW ≠ conta DPAPI | Chave fiscal ilegível | Documentar: mesma identidade Windows para store e serviço, ou adiar WinSW |
| Teste `db-bootstrap` desatualizado vs 0018 | Falso negativo em CI/lab | Ajustar expectativa do journal na sprint de implementação (fora deste diagnóstico) |

**Dependências externas:** PostgreSQL ≥ 14 instalado; Node/pnpm; permissão de escrita em `.env.local` e `logs/`/`runtime/`; decisão de nome do database por cliente.

---

## 7. Sequência mínima de implementação (próximas sprints)

1. **CG-INSTALACAO-02** — Provisionador admin efêmero: database + role + GRANT + escrita `DATABASE_URL` app; dry-run/`--check`; sem tocar migrations.  
2. **CG-INSTALACAO-03** — Orquestrador: chamar bootstrap + `db:check`; marcador ready; recusar partial.  
3. **CG-INSTALACAO-04** — Integração Windows: ordem `provision → bootstrap → service:install`; documentação implementador; testes em DB isolado com admin.  
4. **(Opcional)** Preflight `CDS_REQUIRE_DB_READY` no runner — só se PO aceitar falha de boot vs health degradado atual.  
5. **Não iniciar** cadastro de empresa/UI de instalação nesta trilha até o gate de banco estar fechado.

---

## 8. Lacunas vs estado atual (checklist)

| Requisito | Hoje | Gap |
|-----------|------|-----|
| Postgres pré-instalado pelo implementador | Assumido nos checklists | OK (documentar) |
| CREATE DATABASE automatizado | Manual | **Falta** |
| Role `cds_grafica_app` restrita | Manual / lab | **Falta** automação |
| Migrations em banco vazio | `db:bootstrap` | OK |
| Sem senha admin persistida | Prática de lab; sem código de prompt | **Falta** instalador |
| Detectar DB existente | Bootstrap parcial | **Falta** orquestração DB-level |
| Recuperar interrupção | Journal + TX | OK no schema; **falta** nas fases A/B |
| Verify final | `required*` + `db:check` | OK (manter atualizado) |
| Start só com DB pronto | Não | **Falta** gate |
| Electron sem PG | OK | Preservar |
| Chave fiscal / inicializador | OK | Preservar |

---

## 9. Escopo deste documento

- ✅ Inspeção de package.json, bootstrap, migrations, Drizzle, Next/WinSW, `DATABASE_URL`.  
- ✅ Arquitetura proposta, arquivos futuros, riscos, sequência.  
- ❌ Sem alteração de código, migrations, schema ou banco.  
- ❌ Sem instalar/desinstalar PostgreSQL.  
- ❌ Sem criar bancos/usuários reais.  
- ❌ **Implementação não iniciada.**

---

## 10. Veredito

**Diagnóstico concluído.**  

O produto já possui um **motor de schema instalável e recuperável** (`bootstrap.mjs` + journal). A instalação automática de cliente ainda depende de um **provisionador PostgreSQL admin→app** e de um **gate de prontidão** antes do inicializador oficial — ambos inexistentes no código atual e alinhados às restrições de segurança já adotadas (Electron thin-client, role app sem `CREATEDB`, custódia fiscal intacta).
