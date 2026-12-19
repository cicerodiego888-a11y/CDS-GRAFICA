# CG-INSTALACAO-02 — Provisionador PostgreSQL

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisito:** CG-INSTALACAO-01 (diagnóstico aprovado)  
**Tipo:** provisionamento de database + role app (sem migrations / sem Next)

---

## 1. Objetivo

Automatizar a criação do database exclusivo do cliente e da role restrita `cds_grafica_app`, gravando somente a `DATABASE_URL` operacional em `.env.local`, com senha administrativa efêmera (prompt oculto).

---

## 2. Escopo cumprido

| Item | Estado |
|------|--------|
| `scripts/install/postgres-provision.mjs` | **PASS** |
| `pnpm db:provision` / `--check` / `--dry-run` | **PASS** |
| Prompt oculto para senha admin (nunca CLI) | **PASS** |
| Conexão inicial ao DB de manutenção `postgres` | **PASS** |
| CREATE DATABASE se ausente; preservar se existe | **PASS** |
| Role `cds_grafica_app` sem SUPERUSER/CREATEDB/CREATEROLE | **PASS** |
| Senha app via `crypto.randomBytes` (base64url) | **PASS** |
| GRANTs mínimos para bootstrap futuro | **PASS** |
| `.env.local` atômico; demais variáveis preservadas | **PASS** |
| Validação de conexão só com role app | **PASS** |
| Descarte da credencial admin ao final | **PASS** |
| Sem rotação automática de senha de role existente | **PASS** |
| Sem sobrescrita indevida de `DATABASE_URL` | **PASS** |
| Sem migrations / Next / WinSW / Electron / fiscal | **PASS** |
| Sem alteração do banco oficial `cds_Grafica` nesta sprint | **PASS** |

---

## 3. Arquivos

| Arquivo | Ação |
|---------|------|
| `scripts/install/postgres-provision.mjs` | **Criado** |
| `tests/instalacao-02-postgres-provision.test.mjs` | **Criado** (unitário / fake PG) |
| `tests/instalacao-02-postgres-provision-integration.test.mjs` | **Criado** (PG isolado ou impedimento) |
| `package.json` | Scripts `db:provision`, `test:instalacao02` |
| `docs/CG-INSTALACAO-02-RELATORIO.md` | Este relatório |

**Não alterados:** `bootstrap.mjs`, migrations 0000–0018, `schema.ts`, Electron, inicializador fiscal, WinSW, banco oficial.

---

## 4. Uso

```bash
pnpm db:provision
pnpm db:provision --check
pnpm db:provision --dry-run
pnpm db:provision --host 127.0.0.1 --port 5432 --database cds_Grafica --admin-user postgres
```

Prompts interativos pedem host/porta/database/usuário admin (com defaults) e **senha administrativa oculta**.

Flags de senha (`--password`, `--admin-password`, `-P`) são **rejeitadas**.

Após provisionar, a próxima sprint (orquestração) deve chamar `pnpm db:bootstrap` — **não** executado aqui.

---

## 5. Segurança

| Controle | Implementação |
|----------|----------------|
| Senha admin | Só memória / prompt TTY; zerada no `finally` |
| Logs | `redactSecrets` + `describeDatabaseUrlPresence` (sem URL completa) |
| SQL | `quoteIdent` / `quoteLiteral` + validação de identificadores |
| Role app | `NOSUPERUSER NOCREATEDB NOCREATEROLE` + revalidação pós-grant |
| `.env.local` | Write temp + rename; `chmod 600` / `icacls` best-effort (Windows) |
| Fiscal DPAPI | Intocado |

---

## 6. Idempotência

| Situação | Comportamento |
|----------|----------------|
| Database existe | Preserva (nunca DROP) |
| Role existe | Preserva senha; exige senha recuperável no `.env.local` |
| `.env.local` compatível | Não sobrescreve |
| `.env.local` outro cliente | Aborta |
| Role existe sem senha no env | Aborta (sem rotação) |
| Reexecução após sucesso | Grants reafirmados; CREATE não repetido |

---

## 7. Testes

Comando: `pnpm test:instalacao02` → **14/14 PASS**

| Caso | Resultado |
|------|-----------|
| CLI rejeita senha por argumento | **PASS** |
| Escape/validação de identificadores | **PASS** |
| Geração de senha app | **PASS** |
| Upsert env preserva outras vars | **PASS** |
| Escrita atômica `.env.local` | **PASS** |
| Criação DB + role (fake PG) | **PASS** |
| DB existente preservado; senha não rotaciona | **PASS** |
| Conflito de URL / outro cliente | **PASS** |
| Privilégios proibidos abortam | **PASS** |
| Logs sem segredos | **PASS** |
| Dry-run sem CREATE | **PASS** |
| Recuperação/reexecução idempotente | **PASS** |
| Integração PG isolado | **IMPEDIMENTO** (ver §8) |

---

## 8. Integração PostgreSQL isolada

| Tentativa | Resultado |
|-----------|-----------|
| `INSTALACAO02_ADMIN_URL` | **Ausente** |
| Role `cds_grafica_app` no lab | sem `CREATEDB` (esperado) |
| Uso do oficial `cds_Grafica` | **Recusado** pela sprint |

**Veredito integração:** **não aprovada** neste ambiente. Unitários com fake PG cobrem o contrato; prova real exige admin local em URL descartável (`INSTALACAO02_ADMIN_URL`).

---

## 9. Proibições respeitadas

Sem migrations; sem bootstrap apply; sem Next/WinSW; sem Electron; sem fiscal; sem instalar PostgreSQL; sem DROP/alteração do oficial `cds_Grafica`.

---

## 10. Pendências

1. Orquestrador: `provision → bootstrap → check → ready` (próxima sprint).  
2. Prova integrada com superuser/`CREATEDB` em DB descartável.  
3. Gate de start do Next após banco pronto.

**Próxima sprint:** **não iniciada.**

---

## 11. Veredito

**APROVADA COM RESSALVA**

Provisionador implementado e testado (unitário). Ressalva: integração PostgreSQL real não comprovada por falta de `INSTALACAO02_ADMIN_URL` / `CREATEDB` — sem escrita no banco oficial.
