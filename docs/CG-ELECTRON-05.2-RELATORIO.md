  # CG-ELECTRON-05.2 — Relatório: reempacotamento e verificação do instalador

  **Data:** 2026-12-15  
  **Status:** reempacotamento concluído — **aguardar auditoria e aprovação**  
  **Próxima sprint:** não iniciada (CG-ELECTRON-06 bloqueada)

  ---

  ## Versão

  | Campo | Valor |
  |-------|--------|
  | Versão gerada | **0.5.0** (sem incremento — já vigente em `package.json`) |
  | Electron | 37.2.6 |
  | electron-builder | 26.18.1 |

  ---

  ## Instalador e artefatos

  | Artefato | Caminho |
  |----------|---------|
  | Instalador NSIS | `release/station/CDS Grafica Estacao-0.5.0-win-x64.exe` (~89,5 MiB) |
  | Pasta portátil | `release/station/win-unpacked/` |
  | Executável | `release/station/win-unpacked/CDS Grafica Estacao.exe` |

  Comando executado (autorizado): `pnpm electron:pack`.  
  **NSIS não foi instalado nem executado** nesta sprint.

  ---

  ## configure.html no pacote

  Listagem de `resources/app.asar`:

  - `dist-electron/configure.html` — **presente**
  - `electron/configure.html` — **presente**
  - `dist-electron/offline.html` — presente
  - demais módulos do shell (`main.js`, `station-config.js`, `config.js`, …) — presentes

  ---

  ## Smoke do executável empacotado (sem NSIS)

  Ambiente: `win-unpacked`, **sem** `CDS_ELECTRON_URL`, **sem** `cds-station.json` ao lado do exe, `CDS_ELECTRON_SMOKE=1`.

  ```text
  Electron mode=station packaged=true server=(none) source=none spawn=false
  Estação sem configuração. Defina CDS_ELECTRON_URL ou crie cds-station.json ...
  CDS_ELECTRON_SMOKE: ok {
    packaged: true,
    serverOrigin: null,
    configIssue: 'missing',
    isolation: hasRequire=false, hasProcess=false, cdsDesktop=true
  }
  exit=0
  ```

  **Confirmação:** pacote empacotado **não** usa localhost quando não há configuração; exige config explícita (correção 05.1 incorporada).

  ---

  ## Ausência de componentes / segredos do servidor

  | Item | Resultado |
  |------|-----------|
  | Next.js em `win-unpacked` | Ausente |
  | `pg` / PostgreSQL client | Ausente |
  | `node_modules` do app | Ausente |
  | `DATABASE_URL` no asar | Ausente |
  | `postgres://` no asar | Ausente |
  | `.env` / `.env.local` | Ausentes |
  | Certificados (`*.pem` / `*.key` / `*.pfx`) | 0 |
  | Staging `dependencies` | `{}` |

  ---

  ## Testes

  | Comando | Resultado |
  |---------|-----------|
  | `pnpm electron:typecheck` | **PASS** |
  | `pnpm test:electron` | **PASS 14/14** |

  ---

  ## Limitações

  1. Sem assinatura Authenticode / ícone customizado (pendências anteriores).
  2. Smoke cobriu ausência de config; não revalidou LAN real contra Next central nesta sprint.
  3. CG-ELECTRON-06 não iniciada.

  ---

  ## Parecer

  Instalador **0.5.0** regenerado com a correção CG-ELECTRON-05.1 (`configure.html` + config obrigatória em produção). Testes e smoke do `win-unpacked` aprovados; sem stack/segredos de servidor no pacote.

  **Aguardando auditoria do Tech Lead e aprovação do PO.**
