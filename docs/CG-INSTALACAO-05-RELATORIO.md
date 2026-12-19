# CG-INSTALACAO-05 — Homologação E2E (PostgreSQL + Windows)

**Data:** 2026-12-18 (continuação pós 05A/05B)  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-INSTALACAO-01 … 04; preparação 05A/05B  
**Tipo:** homologação end-to-end (sem ampliação funcional)

---

## Veredito

**APROVADA COM RESSALVA**

| Eixo | Resultado |
|------|-----------|
| PostgreSQL E2E real (isolado) | **PASS** (comprovado pelo lab + gate) |
| Gate READY real contra `cds_inst05_lab` | **PASS** (positivo + negativos) |
| Regressões automatizadas | **PASS** |
| Instalação/start WinSW operacional | **não executado** — incompatibilidade DPAPI × LocalService |
| Aprovação integral do serviço Windows | **não declarada** |

Banco oficial `cds_Grafica` e `.env.local` **intactos**. READY oficial ausente neste lab (não havia `runtime/install-ready.json`); READY homolog preservado.

---

## 1. PostgreSQL E2E real

Estado comprovado (isolamento 05B):

| Item | Valor |
|------|--------|
| Host / porta | `127.0.0.1:5432` |
| Database | `cds_inst05_lab` |
| Role | `cds_grafica_app` |
| PostgreSQL | 19.0 |
| Migrations | 19 aplicadas / pendentes = 0 |
| `db:install --check` | **PASS** (pré-comprovado) |
| Env isolado | `.env.homolog.inst05` |
| READY isolado | `runtime/homolog-inst05/install-ready.json` |
| Env oficial | `.env.local` → `cds_Grafica` / `cds_grafica_app` (metadados sem segredo) |

Marcador READY homolog (sem segredos):

```json
{
  "status": "ready",
  "database": "cds_inst05_lab",
  "host": "127.0.0.1",
  "port": 5432,
  "appRole": "cds_grafica_app",
  "migrationsPending": 0,
  "bootstrapOk": true,
  "checkOk": true,
  "postgresVersion": "19.0."
}
```

---

## 2. Interface real do ready-gate (auditoria)

| Item | Achado |
|------|--------|
| CLI dedicada | **Não existe** |
| API exportada | `validarReadyParaServico(opcoes, deps)` (+ helpers) |
| Ativação | `CDS_REQUIRE_DB_READY=1` via `gateAtivoNoAmbiente` |
| Caminho do marcador | `{runtimeDir}/install-ready.json` (`caminhoReady`) |
| `runtimeDir` default | `runtime/` |
| `envPath` default | `.env.local` |
| `DATABASE_URL` | `opcoes.databaseUrl` → senão `env.DATABASE_URL` → senão ler `envPath` |
| Identidade | Compara marker (`host`,`port`,`database`,`appRole`) × URL efetiva |
| Escritas | **Nenhuma** (SELECT 1 + `bootstrap.mjs --check`) |

Consumidor de produção (`production-runner.mjs`):

- Gate só com `CDS_REQUIRE_DB_READY=1` e sem `CDS_SERVER_TEST_CHILD=1`.
- Passa `runtimeDir` = `CDS_SERVER_RUNTIME_DIR` ou `runtime/`.
- Passa `envPath` **fixado** a `.env.local`.
- Passa `databaseUrl` = `process.env.DATABASE_URL`.
- XML WinSW define `CDS_REQUIRE_DB_READY=1`; **não** define `DATABASE_URL`.

Exercício homolog: API `validarReadyParaServico` com `runtimeDir`/`envPath`/`databaseUrl` do isolado — **sem flags inventadas** e **sem alteração de código de produção**. Script: `scripts/install/homolog-05-gate-e2e.mjs`.

---

## 3. Gate READY real (PostgreSQL homolog)

Ambiente do exercício: **somente** `.env.homolog.inst05` + `runtime/homolog-inst05/` + `cds_inst05_lab`.  
`.env.local` **não** carregado. READY oficial **não** usado.

| # | Caso | Resultado | Código |
|---|------|-----------|--------|
| 1 | READY válido + PG acessível + identidade OK | **PASS** | (ok) |
| 2 | READY ausente (dir temp vazio) | **PASS** (bloqueia) | `READY_AUSENTE` |
| 3 | READY adulterado (cópia temp `status=tampered`) | **PASS** (bloqueia) | `READY_INVALIDO` |
| 4 | Banco inacessível (porta 1, cópia marker alinhada) | **PASS** (bloqueia) | `BANCO_INACESSIVEL` |
| 5 | Identidade divergente (URL → `cds_Grafica`) | **PASS** (bloqueia) | `IDENTIDADE_INCOMPATIVEL` |
| 6a | Marcador com `migrationsPending≠0` (cópia) | **PASS** (bloqueia) | `READY_INVALIDO` / estrutura `MIGRATIONS_PENDENTES` |
| 6b | Check real no homolog | **PASS** | pendentes=0 |
| 6c | Gate bloqueia quando check reporta pendentes | **PASS** | `MIGRATIONS_PENDENTES` |

READY homolog **intacto** após os negativos (cópias temporárias apenas).

Somente leitura: confirmado pelo código do gate (sem provision/migrations write).

---

## 4. Compatibilidade WinSW × DPAPI

| Item | Evidência |
|------|-----------|
| `tools/winsw/WinSW.exe` | **Presente** |
| SHA-256 | `224BC2A25E9A7897CD465FA77E1E042D8FE317E48AB45C6F8AE1F15452F8F99A` |
| Corresponde a WinSW v2.15.0 `WinSW-x64.exe` (05A) | **Sim** |
| Conta Windows atual / store | `DESKTOP-0S2VI75\User` (`whoami`) |
| Store fiscal | `C:\ProgramData\CDS Grafica\secrets\cds-fiscal-key.v1` (**existe**) |
| Algoritmo | `windows-dpapi-current-user` (`DPAPI` scope **CurrentUser**) |
| Conta default WinSW | `NT AUTHORITY\LocalService` (`install-service.ps1` / comentários do XML) |
| XML | `CDS_REQUIRE_DB_READY=1`; sem `DATABASE_URL`; sem conta embutida (conta via `sc config`) |
| Serviço `CDSGraficaNext` | **não instalado** nesta sprint |

### Decisão arquitetural (para o PO)

**LocalService não recupera a chave DPAPI CurrentUser** criada pela conta `User`.

Por isso nesta etapa:

- **Não** foi executado `install-server.ps1`
- **Não** foi instalado nem iniciado WinSW
- **Não** foi alterada a conta Windows
- **Não** houve migração/regeneração de chave

Opções futuras (fora desta sprint), a escolher pelo PO:

1. Rodar o serviço sob a **mesma conta Windows** que possui o store DPAPI (com ACLs mínimas).  
2. Redesenhar proteção da chave (ex. LocalMachine / segredo de serviço) — mudança arquitetural.  
3. Adiar serviço WinSW e operar Next via processo interativo da conta `User` (`start-next-with-fiscal-key` / runner sem LocalService).

Gate + runner: com flag ativa, validam READY/`DATABASE_URL` do ambiente do **processo**. Dev local sem a flag continua sem gate. Homolog isolado **não** é o path default do XML (`runtime/` + `.env.local`).

---

## 5. Regressões automatizadas

```text
pnpm test:instalacao05     → 3/3 PASS
pnpm test:instalacao04     → 17/17 PASS
pnpm test:instalacao03     → 20/20 PASS
pnpm test:instalacao02     → 14/14 PASS
pnpm test:windows-service  → 12/12 PASS
pnpm exec tsc --noEmit     → PASS
```

---

## 6. Pendências operacionais

1. **WinSW × DPAPI:** decisão de conta/serviço antes de qualquer `install-server` / start.  
2. **Path de serviço vs isolado:** runner usa `.env.local` + `runtime/` (ou `CDS_SERVER_RUNTIME_DIR`); XML não carrega `.env.homolog.inst05`.  
3. Harness antigo `INSTALACAO02_ADMIN_URL` permanece irrelevante para o fluxo TTY + `--env-file` já homologado.  
4. Limpeza futura do lab: dropar só `cds_inst05_lab` / artefatos homolog quando o PO autorizar — **não** feito aqui.  
5. CG-INSTALACAO-06: **não iniciada**.

---

## 7. Proibições respeitadas

| Proibição | Status |
|-----------|--------|
| Alterar `cds_Grafica` / `.env.local` / READY oficial | Não |
| Rotacionar senha da role | Não |
| Migrations / schema | Não |
| Operações fiscais / alterar DPAPI / chave | Não |
| Instalar ou iniciar serviço Windows | Não |
| Improvisar flags inexistentes no gate | Não — API exportada |

---

## 8. Confirmação ao PO

- Homologação **PostgreSQL + gate READY** em ambiente isolado: **comprovada**.  
- Homologação **operacional WinSW/serviço**: **bloqueada por arquitetura DPAPI × LocalService** — ressalva explícita.  
- Sem aprovação integral do stack serviço+fiscal sob a conta default.

**Veredito final: APROVADA COM RESSALVA**
