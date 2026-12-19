# CG-INSTALACAO-04 — Integração WinSW e gate READY

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-INSTALACAO-01 … 03A  
**Tipo:** integração Windows (WinSW) + gate de inicialização

---

## 1. Diagnóstico do instalador (Etapa 1)

| Pergunta | Achado |
|----------|--------|
| Tecnologia | **Não há Inno/NSIS/MSI** no repositório. Instalação Windows = **PowerShell + WinSW** |
| Ponto de entrada | `scripts/windows-service/install-service.ps1` (só WinSW); **novo** `install-server.ps1` (fluxo completo) |
| WinSW | Template `cds-grafica-next.xml.template` → `runtime/windows-service/CDSGraficaNext.xml` + cópia de `WinSW.exe` |
| Como o Next sobe | WinSW executa `node scripts/server/production-runner.mjs` |
| Atualização | Serviço já registrado → stop/uninstall/reinstall do artefato WinSW |
| Prompt admin PG | `postgres-provision.mjs` exige **TTY** (prompt oculto). Funciona em **console PowerShell interativo**. |

### Impedimento — instalador gráfico / silencioso

Não existe instalador gráfico no repo. Sessão **não interativa** (`UserInteractive = false`) **não** pode solicitar senha administrativa com segurança.

**Política respeitada:** não foi criado transporte improvisado de senha (arg/env/arquivo).  
`install-server.ps1` aborta com mensagem de impedimento se a sessão não for interativa.

---

## 2. Sequência efetiva da instalação

```text
pnpm service:install-server -ConfirmInstall
  │
  ├─ 1. Stop CDSGraficaNext (se existir)
  ├─ 2. pnpm db:install          (prompt admin TTY → bootstrap → READY)
  ├─ 3. pnpm db:install --check  (pendentes=0 + READY)
  ├─ 4. Validar runtime/install-ready.json
  ├─ 5. install-service.ps1 -ConfirmInstall  (WinSW; NÃO start)
  └─ 6. CDSGraficaNext.exe start             (somente após READY)
         └─ production-runner (CDS_REQUIRE_DB_READY=1) → gate → Next
```

Falha em 2/3/4 → **não** instala/inicia WinSW incompatível; serviço permanece parado.  
Sem rollback destrutivo de banco.

---

## 3. Gate de inicialização

| Item | Comportamento |
|------|----------------|
| Ativação | `CDS_REQUIRE_DB_READY=1` no XML WinSW |
| Dev local | Flag **ausente** → gate **skipped** (`pnpm server:start` / `server:dev` OK) |
| Módulo | `scripts/install/ready-gate.mjs` |
| Checagens | READY presente/válido; identidade host/port/db/role vs `DATABASE_URL`; `SELECT 1`; `db:check` read-only (`pendentes=0`) |
| Escritas | **Nenhuma** (sem provision/migrations no start) |

Evidência: runner recusa start com `process.exit(1)` e log `inicialização recusada pelo gate READY` quando o gate falha.

---

## 4. Senha administrativa

| Canal | Permitido? |
|-------|------------|
| Prompt oculto Node (TTY) via `db:install` | **Sim** |
| Argumento CLI / env (`CDS_ADMIN_PASSWORD`, `PGPASSWORD`, …) | **Não** — `install-server.ps1` aborta se detectar |
| XML WinSW / Electron | **Não** |

---

## 5. Arquivos

| Arquivo | Ação |
|---------|------|
| `scripts/install/ready-gate.mjs` | **Criado** |
| `scripts/server/production-runner.mjs` | Gate quando `CDS_REQUIRE_DB_READY=1` |
| `scripts/windows-service/cds-grafica-next.xml.template` | `CDS_REQUIRE_DB_READY=1` |
| `scripts/windows-service/install-server.ps1` | **Criado** — fluxo completo |
| `scripts/windows-service/install-service.ps1` | Stop/reinstall; não inicia; nota READY |
| `tests/instalacao-04-ready-gate.test.mjs` | **Criado** |
| `tests/instalacao-04-windows-install.test.mjs` | **Criado** |
| `package.json` | `service:install-server`, `test:instalacao04` |
| `docs/CG-INSTALACAO-04-RELATORIO.md` | Este relatório |

**Reutilizados:** `orchestrate.mjs`, `postgres-provision.mjs`, `bootstrap.mjs`.  
**Não alterados:** migrations, schema, Electron, fiscal/DPAPI, banco oficial.

---

## 6. Testes

```text
pnpm test:instalacao04     → 17/17 PASS
pnpm test:instalacao03     → 20/20 PASS
pnpm test:instalacao02     → 14/14 PASS
pnpm test:windows-service  → 12/12 PASS
pnpm exec tsc --noEmit     → PASS
```

| Caso | Resultado |
|------|-----------|
| READY válido → gate OK | **PASS** |
| READY ausente/inválido | **PASS** (bloqueia) |
| Banco inacessível | **PASS** (bloqueia) |
| Identidade incompatível | **PASS** (bloqueia) |
| Migrations pendentes | **PASS** (bloqueia) |
| Dev sem flag | **PASS** (gate skipped) |
| Ordem install-server | **PASS** |
| Falha db não inicia WinSW | **PASS** (estrutural) |
| Sem segredos em XML/script | **PASS** |
| Regressão runner WinSW | **PASS** |

### Integração PostgreSQL real

`INSTALACAO02_ADMIN_URL` **ausente** → **impedimento** registrado; `cds_Grafica` oficial **não** usado; integração E2E **não** homologada nesta sprint.

---

## 7. Confirmações

- Banco oficial: **não alterado**.  
- Serviço não inicia Next antes do READY (flag no XML + gate no runner).  
- Health degradado em runtime: **preservado** (sem exit por health).  
- Próxima sprint: **não iniciada**.

---

## 8. Veredito

**APROVADA COM RESSALVA**

Integração WinSW + gate READY implementada para console interativo. Ressalvas: (1) sem instalador gráfico — senha só via TTY; (2) E2E PostgreSQL real não comprovado sem admin descartável.
