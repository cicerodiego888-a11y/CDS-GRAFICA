# CG-ELECTRON-05 — Auditoria final (somente leitura)

**Data:** 2026-12-15  
**Tipo:** revisão do código e artefatos efetivamente implementados — **sem alteração de código**, sem novo pack, sem instalação/desinstalação NSIS, sem WinSW, sem banco/migrations, sem CG-ELECTRON-06.  
**Parecer:** **APROVADO COM RESSALVAS MENORES**

---

## 1. Arquivos inspecionados

| Área | Arquivos |
|------|----------|
| URL / config | `electron/station-config.ts`, `electron/config.ts`, `electron/url.ts`, `electron/main.ts`, `electron/cds-station.example.json` |
| Segurança / IPC | `electron/security.ts`, `electron/preload.ts`, `electron/ipc.ts` |
| Conectividade | `electron/availability.ts`, `electron/offline.html`, trechos de `electron/main.ts` |
| Empacotamento | `electron-builder.yml`, `scripts/electron-pack.mjs`, `release/electron-builder.station.json`, `release/station-app/package.json` |
| Artefato | `release/station/win-unpacked/`, `resources/app.asar` (listagem + extração estática) |
| Docs / testes | `docs/CG-ELECTRON-05-RELATORIO.md`, `docs/CG-ELECTRON-05-INSTALACAO-ESTACAO.md`, `tests/electron-*.test.mjs` |

---

## 2. Configuração da URL — evidências

### 2.1 Precedência implementada

Ordem em `resolveStationServerOrigin` / `loadElectronConfig`:

1. **`CDS_ELECTRON_URL`** (`source: "env"`)
2. **`cds-station.json` ao lado do `.exe`** — somente se `packaged === true` (`source: "exe-config"`)
3. **`cds-station.json` em `userData`** (`source: "user-config"`)
4. **Default** `http://127.0.0.1:3000` (`source: "default"`)

`main.ts` passa `packaged: app.isPackaged`, `exeDir: dirname(process.execPath)` e `userDataDir` apenas quando empacotado.

### 2.2 Matriz de sondagens (módulos compilados, sem alterar código)

| Caso | Resultado |
|------|-----------|
| Variável definida | `http://192.168.0.50:3000`, `source=env` |
| Variável ausente + sem arquivos | `http://127.0.0.1:3000`, `source=default` |
| JSON válido ao lado do exe | `http://10.0.0.8:3000`, `source=exe-config` |
| Env vence JSON | origem do env |
| JSON inválido (sintaxe) | **erro explícito** — “Arquivo de configuração inválido (JSON)” |
| URL inválida no JSON (`ftp://`) | **erro explícito** — protocolo |
| URL inválida no env | **erro explícito** |
| URL com usuário/senha | **rejeitada** |
| exe-config antes de userData | confirma precedência |
| userData sem exe JSON | `source=user-config` |
| Empacotado + `SPAWN_NEXT=1` + `MODE=dev` | `mode=station`, `allowSpawnNext=false` |

### 2.3 Localhost em produção

| Expectativa da auditoria | Situação |
|--------------------------|----------|
| Localhost só em desenvolvimento | **Parcial** — o default `127.0.0.1:3000` ainda é aplicado quando empacotado **sem** env/JSON |
| Ausência de config → comportamento seguro e explícito | **Parcial** — não há tela dedicada “configure a URL”; o app inicia, sonda o default e, se inacessível, mostra `offline.html` com a URL usada e mensagem clara, **sem** fallback silencioso para outro host |

**R1 (ressalva):** em produção, ausência total de configuração cai no loopback de desenvolvimento. Operacionalmente deve-se exigir `CDS_ELECTRON_URL` ou `cds-station.json` (já documentado). Endurecimento (bloquear default quando `packaged`) fica para sprint futura autorizada.

---

## 3. Instalador NSIS — evidências (configuração; sem executar)

Fonte efetiva do último pack: `scripts/electron-pack.mjs` / `release/electron-builder.station.json` (espelho declarativo: `electron-builder.yml`).

| Requisito | Evidência | Status |
|-----------|-----------|--------|
| Diretório escolhido | `oneClick: false`, `allowToChangeInstallationDirectory: true` | OK |
| Atualização sobre instalação existente | NSIS padrão do electron-builder (mesmo `appId` / productName); sem customização destrutiva adicional | OK (por configuração; não homologado em máquina real) |
| Preservação de userData | `deleteAppDataOnUninstall: false` | OK |
| Preservação da config do servidor | Config fica em env / JSON ao lado do exe / `%APPDATA%` — fora do payload do instalador | OK |
| Desinstalação | Desinstalador NSIS gerado; atalho/app listados como “CDS Grafica Estacao” | OK (config) |
| Sem remoção indevida de dados | `deleteAppDataOnUninstall: false`; JSON ao lado do exe não é userData do Electron | OK |

**Não executado nesta auditoria:** instalação NSIS, desinstalação, upgrade in-place em máquina real (proibido pelo escopo).

Instalador presente: `release/station/CDS Grafica Estacao-0.5.0-win-x64.exe`.

---

## 4. Conteúdo do pacote — `release/station/win-unpacked/`

### 4.1 Ausências comprovadas

| Item proibido | Resultado |
|---------------|-----------|
| Next.js (`node_modules/next`) | Ausente |
| Cliente PostgreSQL (`pg`) | Ausente |
| `node_modules` no app | Ausente |
| `DATABASE_URL` no asar | Ausente (scan UTF-8) |
| `postgres://` no asar | Ausente |
| `.env` / `.env.local` | Ausentes |
| Certificados (`*.pem` / `*.key` / `*.pfx`) | 0 arquivos |
| Source maps no asar | Ausentes |

`package.json` dentro do asar: `dependencies: {}`, `main: dist-electron/main.js`.

### 4.2 Presenças necessárias

| Item | Presente |
|------|----------|
| `CDS Grafica Estacao.exe` | Sim |
| `resources/app.asar` | Sim |
| `dist-electron/main.js`, `preload.js`, `security.js`, `ipc.js`, `config.js`, `station-config.js`, `availability.js`, `url.js`, `offline.html` | Sim |
| `electron/offline.html` | Sim |
| Runtime Electron (dll/pak) | Sim |

---

## 5. Segurança — evidências no artefato empacotado

Extração estática de `app.asar` (somente leitura):

| Controle | Evidência no asar |
|----------|-------------------|
| `contextIsolation: true` | `dist-electron/security.js` |
| `nodeIntegration: false` (+ worker/subFrames false) | Idem |
| `sandbox: true` | Idem |
| Preload mínimo | `cdsDesktop` via `contextBridge`; canais `getInfo` / `getConnection` / `retryConnection` |
| IPC allowlisted | Mesmos três canais em `ipc.js` / `preload.js` |
| Sem `pg` / credenciais de banco no shell | Sem imports; scan asar limpo |

`spawnNextDev` existe no `main.js` empacotado, mas só roda se `config.mode === "dev" && config.allowSpawnNext`. Com `app.isPackaged`, `loadElectronConfig` força `mode=station` e `allowSpawnNext=false` (sondagem desta auditoria).

Smoke runtime do `.exe` **não reexecutado nesta auditoria** (restrição de não instalar/executar aplicativo nesta fase). Evidência de smoke da implementação (CG-ELECTRON-05): `CDS_ELECTRON_SMOKE=1` → isolamento OK (`hasRequire/hasProcess` false, `cdsDesktop` OK), `packaged=true`, `spawn=false`.

---

## 6. Conectividade — evidências

| Cenário | Evidência | Status |
|---------|-----------|--------|
| Servidor online | `probeServerAvailability` → `kind: "online"`; `canLoadApplication` true; teste de estação | OK |
| Health degradado | `reachable_degraded` ainda permite abrir a UI; mensagem explícita | OK |
| Servidor inacessível | `unreachable` → `showOfflinePage` em modo station | OK |
| Botão “Tentar novamente” | `offline.html` → `cdsDesktop.retryConnection` → `retryConnectionFromRenderer` | OK |
| Sem spawn local do Next (estação/pack) | Gate `allowSpawnNext`; packaged força false | OK |
| Sem conexão direta ao PostgreSQL | Shell só faz HTTP ao Next (`/api/health` + `loadURL`); sem `pg` | OK |
| Sem fallback silencioso de host | Log + hint na offline page | OK |

---

## 7. Testes executados nesta auditoria

| Comando | Resultado |
|---------|-----------|
| `pnpm electron:typecheck` | **PASS** |
| `pnpm test:electron` (11) | **PASS 11/11** |
| Sondagens manuais de precedência/URL (Node, módulos `dist-electron`) | **PASS** (matriz §2.2) |
| Inspeção/extração estática de `app.asar` | **PASS** |
| Instalação/desinstalação NSIS | **Não executada** (proibido) |
| Novo `electron:pack` | **Não executado** (proibido) |

---

## 8. Riscos e ressalvas

| ID | Severidade | Descrição |
|----|------------|-----------|
| **R1** | Menor | Default `http://127.0.0.1:3000` ainda vale quando empacotado sem config — não é “localhost só em dev”. Mitigação operacional: exigir env/JSON. |
| **R2** | Menor | JSON/URL inválidos abortam o bootstrap com throw (explícito, porém sem UI dedicada de “config inválida”). |
| **R3** | Menor | Sem ícone de produto / sem Authenticode — SmartScreen possível em estações reais. |
| **R4** | Informativo | Upgrade NSIS in-place e preservação real de atalhos/userData **não** foram homologados em máquina física nesta auditoria. |
| **R5** | Informativo | Smoke runtime do `.exe` nesta auditoria ficou restrito a evidência estática + registro da sprint; revalidação runtime pode ser pedida na homologação operacional. |

Nenhum risco crítico de vazamento de segredo de servidor no pacote foi encontrado.

---

## 9. Parecer final

O contrato da **CG-ELECTRON-05** está **cumprido** para empacotamento thin-client Windows, segurança do shell, conteúdo do pacote sem stack de servidor, NSIS configurado para escolha de diretório e preservação de userData, e conectividade estrita ao Next configurado.

**APROVADO COM RESSALVAS MENORES (R1–R5)** — principal ponto de atenção: default loopback em pacote sem configuração explícita.

**Aguardando aprovação do Tech Lead e do PO.**  
Nenhum serviço WinSW foi ativado; nenhum instalador foi executado; CG-ELECTRON-06 não iniciada.
