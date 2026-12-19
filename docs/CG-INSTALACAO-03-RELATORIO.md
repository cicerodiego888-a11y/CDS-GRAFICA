# CG-INSTALACAO-03 — Orquestrador PostgreSQL

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-INSTALACAO-01 · CG-INSTALACAO-02  
**Tipo:** orquestração provision → bootstrap → check → READY (sem Next/WinSW)

---

## 1. Objetivo

`scripts/install/orchestrate.mjs` encadeia a instalação automática do banco: etapa administrativa (provision), migrations oficiais (bootstrap), verificação (`db:check` com `pendentes=0`) e marcador `runtime/install-ready.json`.

---

## 2. Escopo cumprido

| Item | Estado |
|------|--------|
| Sequência provision → fim admin → bootstrap → check → READY | **PASS** |
| `pnpm db:install` / `--check` / `--dry-run` | **PASS** |
| Bootstrap só com `DATABASE_URL` da role app | **PASS** |
| Sem credencial administrativa no bootstrap | **PASS** |
| READY só após verificações PASS | **PASS** |
| Invalidação de marcador antigo no início / em falha | **PASS** |
| Lock anti-concorrência `runtime/cds-install.lock` | **PASS** |
| Logs sem senha / URL completa (`redactSecrets`) | **PASS** |
| Sem Next / WinSW / drizzle-kit push | **PASS** |
| Sem alteração de migrations / schema / Electron / fiscal | **PASS** |
| Runner/health degradado intocado | **PASS** |

---

## 3. Arquivos

| Arquivo | Ação |
|---------|------|
| `scripts/install/orchestrate.mjs` | **Criado** |
| `tests/instalacao-03-orchestrate.test.mjs` | **Criado** |
| `tests/instalacao-03-orchestrate-integration.test.mjs` | **Criado** |
| `package.json` | `db:install`, `test:instalacao03` |
| `docs/CG-INSTALACAO-03-RELATORIO.md` | Este relatório |

**Reutilizados:** `postgres-provision.mjs`, `scripts/db/bootstrap.mjs`, `redact.mjs`.

---

## 4. Uso

```bash
pnpm db:install
pnpm db:install --check
pnpm db:install --dry-run
pnpm db:install --host 127.0.0.1 --port 5432 --database cds_Grafica --admin-user postgres
```

`--check` exige marcador READY + `db:check` com `pendentes=0` (não reaplica provision/bootstrap).  
`--dry-run` invalida READY, chama provision em dry-run e **não** executa bootstrap/READY.

---

## 5. Marcador `runtime/install-ready.json`

Gravação atômica (temp + rename). Conteúdo apenas metadados:

```json
{
  "status": "ready",
  "orchestrator": "CG-INSTALACAO-03",
  "schema": "public",
  "database": "cds_Grafica",
  "host": "127.0.0.1",
  "port": 5432,
  "appRole": "cds_grafica_app",
  "migrationsPending": 0,
  "bootstrapOk": true,
  "checkOk": true,
  "createdAt": "…",
  "postgresVersion": "…"
}
```

Sem senha, sem `DATABASE_URL`, sem connection string.

---

## 6. Testes

`pnpm test:instalacao03` → **15/15 PASS**  
Regressão `pnpm test:instalacao02` → **14/14 PASS**  
`pnpm exec tsc --noEmit` → **PASS**

| Caso | Resultado |
|------|-----------|
| Ordem das etapas | **PASS** |
| Falha provision / bootstrap / pendentes | **PASS** (sem READY) |
| Banco vazio/parcial | **PASS** (interrompe) |
| Reexecução idempotente | **PASS** |
| Marcador não sensível / invalidação | **PASS** |
| Lock concorrente | **PASS** |
| Sem start Next | **PASS** |
| Integração PG isolado | **IMPEDIMENTO** (`INSTALACAO02_ADMIN_URL` ausente) |

---

## 7. Integração

Sem `INSTALACAO02_ADMIN_URL` — impedimento registrado; **cds_Grafica oficial não usado** como descartável; integração end-to-end **não** declarada aprovada.

---

## 8. Proibições respeitadas

Sem migrations alteradas; sem schema.ts; sem dados oficiais; sem Electron/fiscal/DPAPI; sem instalar PostgreSQL; sem WinSW; comportamento do runner/health preservado.

---

## 9. Pendências

1. Gate do runner (`CDS_REQUIRE_DB_READY`) — sprint futura.  
2. Prova E2E com admin TTY + DB descartável.  
3. Integração WinSW pós-READY.

**Próxima sprint:** **não iniciada.**

---

## 10. Veredito

**APROVADA COM RESSALVA**

Orquestrador funcional e coberto por testes unitários. Ressalva: integração PostgreSQL real não comprovada neste lab (sem `INSTALACAO02_ADMIN_URL`).
