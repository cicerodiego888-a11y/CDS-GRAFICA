# CG-ELECTRON-05 — Relatório: preparação do instalador Windows das estações

**Data:** 2026-12-15  
**Status:** implementação concluída em homologação/dev — **aguardar auditoria do Tech Lead e aprovação do PO**  
**Próxima sprint:** não iniciada (CG-ELECTRON-06 bloqueada)

---

## 1. Auditoria prévia (antes de implementar)

| Item | Achado |
|------|--------|
| Shell Electron | Presente (`electron/*`, `dist-electron/`, scripts `electron:dev|open|station`) |
| Segurança | `contextIsolation`, `sandbox`, `nodeIntegration: false` já aplicados |
| Empacotador | **Ausente** — sem `electron-builder` / Forge |
| Ícone customizado | **Ausente** (sem `.ico` de produto) |
| `package.json` | Sem `version` (exigido pelo builder) |
| Escopo do pacote | Thin-client: só shell; Next/Postgres ficam no servidor |

### Proposta mínima adotada

1. Adicionar **electron-builder 26.18.1** (alvo NSIS + `dir` x64).
2. Staging isolado (temp) com `package.json` sem `dependencies`, para não embutir Next/pg.
3. Preservar main/preload/IPC/segurança; forçar modo `station` quando `app.isPackaged`.
4. URL da estação via `CDS_ELECTRON_URL` ou `cds-station.json` (sem credenciais).
5. Documentar instalação/atualização/desinstalação; não instalar em máquina real nesta sprint.

---

## 2. Ferramenta de empacotamento

| Campo | Valor |
|-------|--------|
| Ferramenta | **electron-builder** `26.18.1` |
| Runtime | Electron `37.2.6` |
| Alvos Windows | NSIS (instalador) + `dir` (`win-unpacked`) |
| Arch | x64 |
| Assinatura de código | Não configurada (homologação) |
| Auto-update | Fora de escopo |

Orquestração: `pnpm electron:pack` → `scripts/electron-pack.mjs` (compile + staging + builder).

---

## 3. Arquivos criados e alterados

### Criados

| Arquivo | Papel |
|---------|--------|
| `electron-builder.yml` | Referência declarativa da política de pack |
| `electron/station-config.ts` | Resolução de URL (env / JSON / default) |
| `electron/cds-station.example.json` | Modelo de config da estação |
| `scripts/electron-compile.mjs` | `tsc` + cópia de `offline.html` |
| `scripts/electron-pack.mjs` | Staging thin-client + electron-builder |
| `tests/electron-packaging.test.mjs` | Testes de política/config/resolução de URL |
| `docs/CG-ELECTRON-05-INSTALACAO-ESTACAO.md` | Instalação / atualização / desinstalação |
| `docs/CG-ELECTRON-05-RELATORIO.md` | Este relatório |

### Alterados

| Arquivo | Mudança |
|---------|---------|
| `package.json` | `version` `0.5.0`, scripts `electron:pack` / compile, dep `electron-builder`, `allowScripts` p/ `electron-winstaller` |
| `electron/config.ts` | Modo empacotado = station; URL via `station-config`; sem spawn no pack |
| `electron/main.ts` | `app.isPackaged`, path de `offline.html`, log de source da URL |
| `scripts/electron-dev.mjs` | Usa `electron-compile.mjs` |
| `scripts/electron-open.mjs` | Idem |
| `scripts/electron-station.mjs` | Idem |
| `tests/electron-scaffold.test.mjs` | Assert do script compile |
| `tests/electron-station.test.mjs` | Assert de `!packaged` / env no spawn gate |
| `.gitignore` | `release/`, `build/electron/` |

**Não alterados (proibições respeitadas):** serviço WinSW, migrations, banco, autenticação, regras fiscais, porta do Next, arquitetura estação→Next→Postgres.

---

## 4. Resultado do build

```text
pnpm electron:pack
→ electron:compile ok
→ electron-builder 26.18.1 / Electron 37.2.6
→ packaging win32 x64
→ building nsis
→ electron:pack ok
```

Conteúdo do `app.asar` (somente thin-client):

- `package.json` (dependencies vazias)
- `dist-electron/*.js` + `offline.html`
- `electron/offline.html`

**Ausentes no asar:** `node_modules`, Next.js, `pg`, `.env`, source maps, `DATABASE_URL`, `postgres://`.

---

## 5. Localização do instalador gerado

| Artefato | Caminho |
|----------|---------|
| Instalador NSIS | `release/station/CDS Grafica Estacao-0.5.0-win-x64.exe` (~89,5 MiB) |
| Pasta portátil | `release/station/win-unpacked/` |
| Executável | `release/station/win-unpacked/CDS Grafica Estacao.exe` |
| Espelho de staging (auditoria) | `release/station-app/` |

> Esta sprint **não** executou o instalador NSIS em máquina real; validação via `win-unpacked` + smoke.

---

## 6. Configuração da URL na estação

Precedência:

1. Variável de ambiente `CDS_ELECTRON_URL`
2. `cds-station.json` ao lado do `.exe` (somente empacotado)
3. `%APPDATA%\CDS Grafica Estacao\cds-station.json`
4. Default de desenvolvimento `http://127.0.0.1:3000`

Detalhes operacionais: `docs/CG-ELECTRON-05-INSTALACAO-ESTACAO.md`.

---

## 7. Testes realizados

| Teste | Resultado |
|-------|-----------|
| `pnpm electron:typecheck` | **PASS** |
| `pnpm test:electron` (11 testes: scaffold + station + packaging) | **PASS 11/11** |
| `pnpm electron:pack` | **PASS** |
| Smoke do exe empacotado (`CDS_ELECTRON_SMOKE=1`, URL inacessível) | **PASS** — `packaged=true`, `mode=station`, `spawn=false`, isolamento OK (`hasRequire/hasProcess` false, `cdsDesktop` OK), sem fallback silencioso |
| Varredura asar (`DATABASE_URL` / `postgres://` / `.map`) | **PASS** (ausentes) |
| Presença de `next` / `.env` em `win-unpacked` | **PASS** (ausentes) |

Comandos de desenvolvimento preservados: `pnpm dev`, `electron:dev`, `electron:open`, `electron:station`.

---

## 8. Segurança preservada

| Controle | Status |
|----------|--------|
| `contextIsolation: true` | Preservado |
| `nodeIntegration: false` | Preservado |
| `sandbox: true` | Preservado |
| Preload allowlisted | Preservado |
| Sem credenciais de servidor no pacote | Confirmado |
| Sem spawn de Next no pacote | Confirmado (`allowSpawnNext=false`) |

---

## 9. Limitações e pendências

1. **Ícone de produto:** builder usou ícone padrão do Electron.
2. **Assinatura Authenticode:** não configurada; Windows pode exibir SmartScreen.
3. **Auto-update:** não implementado.
4. **Instalação NSIS em máquina real:** não executada (proibida nesta sprint); smoke só em `win-unpacked`.
5. **URL obrigatória em produção:** default loopback ainda existe se nada for configurado — operação deve definir `CDS_ELECTRON_URL` ou `cds-station.json`.
6. **Homologação LAN** contra Next central real: pendente de ambiente/aprovação.
7. **CG-ELECTRON-06:** não iniciado.

---

## 10. Parecer

Preparação do empacotamento Windows da estação **concluída em desenvolvimento/homologação**, alinhada à arquitetura aprovada (Electron → Next central → PostgreSQL no servidor), sem incluir segredos nem o stack de servidor no pacote.

**Aguardando auditoria do Tech Lead e aprovação do PO** antes de instalar em estações reais ou iniciar CG-ELECTRON-06.
