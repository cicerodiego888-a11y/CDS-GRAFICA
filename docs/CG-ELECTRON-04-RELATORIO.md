# CG-ELECTRON-04 — Preparação do serviço Windows

**Data:** 2026-12-15  
**Projeto:** CDS Gráfica  
**Status:** Preparação concluída — **serviço NÃO instalado e NÃO ativado**.  
**Não iniciado:** CG-ELECTRON-05.

---

## Veredito

A CDS Gráfica ficou preparada para rodar o **Next.js em produção** sob um serviço Windows (WinSW), com:

- runner de produção (`server:start`) com **lock anti-duplicata**, **logs** e **encerramento controlado**;
- artefatos de **instalação/remoção** protegidos por `-ConfirmInstall` / `-ConfirmUninstall` (sem confirmação → exit 2);
- bind configurável (`CDS_SERVER_HOST` / `CDS_SERVER_PORT`) **sem IP definitivo fixo**;
- `DATABASE_URL` apenas no ambiente do servidor (nunca no Electron / XML de env);
- health monitor que **registra banco degradado sem derrubar** o processo (evita restart contínuo por Postgres).

Esta sprint **não** instalou, iniciou nem registrou o serviço no SCM do Windows.

---

## 1. Auditoria prévia

| Item | Achado |
|------|--------|
| Scripts | `dev` / `build` / `start` existentes; Electron 02/03 preservados |
| `next.config.ts` | Sem `output` antes → agora `standalone` (preparação) |
| Produção | `next start` disponível; runner prefere `next start` (pnpm-friendly) e aceita standalone opcional |
| Variáveis | `DATABASE_URL`, `CDS_MODO`, fiscais no servidor; estações usam `CDS_ELECTRON_URL` |
| Health | `/api/health` faz `select 1` — 500 = degradado, processo Next permanece vivo |
| IP | Nenhum IP de LAN fixado |

---

## 2. Arquivos criados e alterados

### Criados

| Arquivo | Função |
|---------|--------|
| `scripts/server/production-runner.mjs` | Start produção + lock + logs + health warn + shutdown |
| `scripts/server/stop-production.mjs` | Encerramento do runner gerenciado |
| `scripts/server/lib/logger.mjs` | Log JSON em `logs/` + stdout |
| `scripts/server/lib/process-lock.mjs` | Lock/PID exclusivos |
| `scripts/windows-service/cds-grafica-next.xml.template` | Template WinSW |
| `scripts/windows-service/prepare-layout.ps1` | Gera XML **sem** instalar |
| `scripts/windows-service/install-service.ps1` | Instala só com `-ConfirmInstall` |
| `scripts/windows-service/uninstall-service.ps1` | Remove só com `-ConfirmUninstall` |
| `tests/windows-service-runner.test.mjs` | Testes da preparação |
| `docs/CG-ELECTRON-04-RELATORIO.md` | Este relatório |

### Alterados

| Arquivo | Mudança |
|---------|---------|
| `next.config.ts` | `output: "standalone"` |
| `package.json` | `server:start`, `server:stop`, `service:*`, `test:windows-service` |
| `.gitignore` | `runtime/`, `logs/` |

**Não alterados:** auth, login, migrations, schema, `.env.local`, Electron de estação (exceto convivência de scripts), módulos comerciais/fiscais.

---

## 3. Execução do Next.js (produção)

```bash
pnpm build
pnpm server:start    # production-runner
pnpm server:stop
```

Comportamento do runner:

- Carrega `.env.local` se presente (servidor).
- Bind: `CDS_SERVER_HOST` (default `0.0.0.0`) + `CDS_SERVER_PORT` (default `3000`).
- Recusa segunda instância (`exit 2`, código `EALREADY`).
- Logs em `logs/cds-grafica-next.log`.
- PID/lock em `runtime/`.
- `SIGINT` / `SIGTERM` / `SIGBREAK` → encerramento controlado.
- Monitor de `/api/health`: `online` ou **warn** `reachable_degraded` (banco); **não** encerra o serviço por DB.
- Modo opcional `CDS_SERVER_MODE=standalone` se `.next/standalone` existir.

---

## 4. Serviço Windows (preparado, não ativado)

Mecanismo: **WinSW** (binário a ser colocado em `tools/winsw/WinSW.exe` na homologação).

| Comando | Efeito nesta sprint |
|---------|---------------------|
| `pnpm service:prepare` | Gera `runtime/windows-service/CDSGraficaNext.xml` — **OK executar** |
| `pnpm service:install` | **Recusa** sem `-ConfirmInstall` (exit 2) |
| `pnpm service:uninstall` | **Recusa** sem `-ConfirmUninstall` (exit 2) |

Política WinSW no template:

- `startmode=Automatic` + `delayedAutoStart`
- `onfailure`: restart 15s → restart 60s → **none**
- `resetfailure=1 hour`
- Conta sugerida: `NT AUTHORITY\LocalService` (menor privilégio; não LocalSystem)

Reinício contínuo por Postgres: **mitigado** porque falha de banco deixa o Next vivo (health 500) e o monitor só gera log.

---

## 5. Configuração

| Onde | O quê |
|------|--------|
| Servidor | `DATABASE_URL`, `CDS_SERVER_HOST`, `CDS_SERVER_PORT`, chaves fiscais |
| Estações | `CDS_ELECTRON_URL` → URL do Next central |
| Electron | Sem credenciais / sem Postgres |

IP definitivo: **não escolhido**. Homologação deve definir host/porta com autorização do PO.

---

## 6. Testes

| Comando | Resultado |
|---------|-----------|
| `pnpm test:windows-service` | **PASS** 6/6 |
| `pnpm typecheck` | **PASS** |
| `pnpm electron:typecheck` | **PASS** |
| `pnpm test:electron` | **PASS** 8/8 |
| `pnpm build` | **PASS** (com `output: "standalone"`) |
| `pnpm service:prepare` | Layout XML gerado; serviço não instalado |
| `pnpm service:install` (sem confirmação) | Exit 2 — instalação recusada |

Cobertura dos testes: artefatos, logger/lock, recusa install/uninstall, prepare-layout, start/stop + logs + duplicata + recuperação, garantia de não-exit por health degradado.

Scripts preservados: `pnpm dev`, `electron:dev`, `electron:open`, `electron:station`.

---

## 7. Limitações e riscos

1. **WinSW.exe não está no repositório** — obter binário oficial na homologação.
2. **Standalone + pnpm** pode exigir cópia dereferenciada de `node_modules` no deploy; runner default usa `next start`.
3. Conta `LocalService` precisa de ACL de leitura na pasta do app e escrita em `logs/` / `runtime/`.
4. Firewall Windows deve liberar a porta do Next na LAN (sem expor `5432`).
5. Health atual continua acoplado ao Postgres — endpoint “alive” sem DB permanece proposta da CG-ELECTRON-03 (não implementado aqui).
6. `server:stop` no Windows usa `taskkill /T /F` (adequado a ops; WinSW usa stop nativo no serviço real).

---

## 8. Instruções de homologação (futuro — não executar agora)

1. `pnpm build` no servidor.
2. Colocar `WinSW.exe` em `tools/winsw/`.
3. Definir `DATABASE_URL` e bind (`CDS_SERVER_HOST`/`PORT`) no ambiente do servidor.
4. `pnpm service:prepare` e revisar o XML gerado.
5. Com autorização do PO:  
   `powershell -File scripts/windows-service/install-service.ps1 -ConfirmInstall`
6. `Start-Service CDSGraficaNext` (somente após revisão).
7. Validar: `GET /api/health`, login no browser, `pnpm electron:station` com `CDS_ELECTRON_URL` apontando ao servidor.
8. Simular DB down: serviço deve **permanecer up**; health degradado; estações ainda alcançam o Next.

---

## Aceite

| Critério | Estado |
|----------|--------|
| Preparar serviço Windows | Sim (artefatos) |
| Não instalar/ativar | Cumprido |
| Typecheck / build / testes | OK |
| Logs / start-stop / anti-duplicata / recovery | OK |
| Sem restart contínuo por Postgres | Desenhado + testado no runner |
| Preservar `pnpm dev` e Electron | Sim |
| Não iniciar CG-ELECTRON-05 | Cumprido |

Aguardando auditoria e aprovação do PO.
