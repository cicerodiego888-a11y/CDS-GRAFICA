# CG-ELECTRON-02 — Scaffold Electron seguro

**Data:** 2026-12-15  
**Projeto:** CDS Gráfica  
**Escopo:** Estrutura inicial do shell Electron em desenvolvimento. Sem instalador, sem serviço Windows, sem alteração de auth, login, Postgres, migrations ou módulos comerciais.

---

## Veredito

Scaffold Electron **criado e validado** com isolamento de renderer:

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- Preload mínimo via `contextBridge` (`window.cdsDesktop`)
- Sem `DATABASE_URL`, filesystem ou `pg` no Electron
- Next.js permanece a aplicação; cookies httpOnly do backend são preservados pela sessão Chromium do Electron

Smoke (`CDS_ELECTRON_SMOKE=1`): renderer **sem** `require`/`process`, com `cdsDesktop` ativo.

---

## Arquivos criados

| Arquivo | Função |
|---------|--------|
| `electron/main.ts` | Processo principal: janela, readiness do Next, spawn opcional, quit limpo, smoke |
| `electron/preload.ts` | Preload isolado; expõe só `cdsDesktop` |
| `electron/config.ts` | URL de desenvolvimento (`CDS_ELECTRON_URL`, default `http://127.0.0.1:3000`) |
| `electron/security.ts` | `webPreferences` seguros |
| `electron/ipc.ts` | Canal allowlisted `cds:desktop:getInfo` |
| `tsconfig.electron.json` | Compile CJS → `dist-electron/` |
| `scripts/electron-dev.mjs` | Compila + Electron com spawn do Next (`CDS_ELECTRON_SPAWN_NEXT=1`) |
| `scripts/electron-open.mjs` | Compila + Electron contra Next já rodando |
| `tests/electron-scaffold.test.mjs` | Testes estáticos + compile do shell |

**Ajustes pontuais:**

- `package.json`: `main`, scripts Electron, `electron@37.2.6`, `allowScripts`
- `tsconfig.json`: exclui `electron/` e `dist-electron/` do typecheck Next
- `.gitignore`: `dist-electron/`

**Não alterados:** telas, auth, `src/lib/auth.ts`, schema, migrations, `.env.local`.

---

## Dependências instaladas

| Pacote | Versão | Tipo |
|--------|--------|------|
| `electron` | 37.2.6 | devDependency |

Comandos:

```bash
pnpm add -D electron@37.2.6
pnpm approve-builds electron
pnpm rebuild electron
```

**Nota de instalação do binário (Windows):** o `postinstall`/`extract-zip` do Electron não materializou `electron.exe` de forma confiável neste ambiente (cache parcial / falha de extração). O zip oficial `electron-v37.2.6-win32-x64.zip` já estava no cache local e foi extraído para o `dist` do pacote, gerando `path.txt` → `electron.exe`. Não é instalador de produto; apenas o runtime de desenvolvimento.

---

## Scripts / comandos

| Comando | Uso |
|---------|-----|
| `pnpm dev` | Next.js no navegador (inalterado) |
| `pnpm electron:compile` | Gera `dist-electron/` |
| `pnpm electron:typecheck` | Typecheck só do shell |
| `pnpm electron:dev` | Compila + sobe Next (se necessário) + Electron |
| `pnpm electron:open` | Compila + Electron contra Next já em `127.0.0.1:3000` |
| `pnpm test:electron` | Testes do scaffold |
| `pnpm typecheck` / `pnpm build` | Pipeline Next existente |

Variáveis do shell (sem credenciais):

| Variável | Efeito |
|----------|--------|
| `CDS_ELECTRON_URL` | Origem do Next (default `http://127.0.0.1:3000`) |
| `CDS_ELECTRON_SPAWN_NEXT` | `1` tenta spawn de `next dev` se a origem ainda não responder |
| `CDS_ELECTRON_SMOKE` | `1` valida isolamento e encerra |

---

## Arquitetura do scaffold

```text
electron:dev / electron:open
        │
        ▼
  dist-electron/main.js  ──spawn opcional──►  next dev (127.0.0.1:3000)
        │                                              │
        │                         HTTP + cookies httpOnly
        ▼                                              ▼
  BrowserWindow (sandbox, contextIsolation) ◄──── Next.js App Router
        │
        ▼
  preload.js → window.cdsDesktop.getInfo()  (IPC allowlisted)
```

Autenticação: inalterada. O renderer carrega a mesma origem Next; o cookie `cds_sessao` httpOnly continua sendo gerenciado pelo backend.

Encerramento: `before-quit` / `will-quit` encerram o filho Next **somente** se o Electron o tiver spawnado (`taskkill /t` no Windows).

---

## Resultados dos testes

| Teste | Resultado |
|-------|-----------|
| `pnpm test:electron` | **PASS** (3/3) |
| `pnpm electron:typecheck` | **PASS** |
| `pnpm typecheck` | **PASS** |
| `pnpm build` | **PASS** |
| Smoke Electron (`CDS_ELECTRON_SMOKE=1`, `SPAWN_NEXT=0`) | **PASS** — `hasRequire: false`, `hasProcess: false`, `hasCdsDesktop: true`, `canGetInfo: true` |
| Next no navegador (`pnpm dev` inalterado) | Script preservado; durante a sprint um `next dev` já escutava a porta 3000 e atendeu o `loadURL` do smoke. Probes HTTP posteriores a `/login` e `/api/health` **timeout** — coerente com Postgres em `192.168.0.13` inacessível (CG-BANCO-02), não com regressão do scaffold Electron |

### Evidência smoke

```text
CDS_ELECTRON_SMOKE: ok {
  hasRequire: false,
  hasProcess: false,
  hasCdsDesktop: true,
  canGetInfo: true
}
```

---

## Segurança (checklist da sprint)

| Requisito | Status |
|-----------|--------|
| Processo main | Sim |
| Preload isolado e mínimo | Sim |
| `contextIsolation` | Sim |
| `nodeIntegration` desabilitado | Sim |
| Sem Node/fs/Postgres no renderer | Sim (smoke + revisão de código) |
| Next em desenvolvimento | Sim (`electron:dev` / `electron:open`) |
| Scripts separados | Sim |
| Cookie httpOnly preservado | Sim (sem reimplementar auth; sessão Chromium padrão) |
| Encerramento de processos | Sim |
| Sem instalador / serviço Windows | Cumprido |
| Sem credenciais no Electron | Cumprido |

---

## Riscos residuais

1. Binário Electron pode precisar de re-extração após `pnpm install` limpo neste Windows.
2. SSR do Next continua dependente do Postgres; timeout de rede do banco afeta `/login` no browser e no Electron igualmente.
3. Produção/LAN/TLS/cookies `secure` ficam para sprints seguintes (CG-ELECTRON-03+).

---

## Próximo passo sugerido

**CG-ELECTRON-03** — modo estação (URL do servidor configurável), splash/erro de rede e health sem alterar login.
