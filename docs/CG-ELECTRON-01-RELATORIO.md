# CG-ELECTRON-01 — Diagnóstico e fundação Electron

**Data:** 2026-12-15  
**Projeto:** CDS Gráfica  
**Escopo:** Somente diagnóstico e planejamento. **Não** houve implementação Electron, instalador, migrations, alteração de login, auth, dados ou regras comerciais/fiscais.

---

## Veredito

A CDS Gráfica hoje é uma **aplicação web Next.js 16 (App Router) + PostgreSQL**. Não existe runtime Electron, preload, IPC nem empacotamento Windows.

A fundação desktop viável e alinhada à topologia pedida (PostgreSQL no servidor, terminais na LAN) é:

**Electron = casca desktop segura** que abre a UI via HTTP(S) no backend Next.js;  
**Next.js = aplicação real** (SSR, Server Actions, APIs, auth, Drizzle);  
**PostgreSQL = só no processo servidor Next**, nunca no renderer.

`pnpm typecheck` e `pnpm build` **passaram** neste ambiente. Não há bloqueio técnico imediato no build web; o bloqueio desktop é a **ausência total** da camada Electron.

---

## Etapa 1 — Diagnóstico

### 1.1 `package.json` e scripts

| Item | Estado |
|------|--------|
| Nome do pacote | `nextjs-postgresql-template` (ainda genérico) |
| Scripts web | `dev`, `build`, `start`, `lint`, `typecheck` |
| Scripts DB | `db:check`, `db:bootstrap` |
| Scripts Electron | **nenhum** |
| Dependência `electron` | **ausente** |
| `electron-builder` / Forge | **ausentes** |
| Lockfiles | `pnpm-lock.yaml` **e** `package-lock.json` (risco de empacotamento) |

### 1.2 Versões

| Runtime / lib | Versão observada |
|---------------|------------------|
| Node (máquina de build) | **v26.14.0** |
| pnpm | 12.26.0 |
| Next.js | **16.2.6** |
| React / React DOM | 19.2.6 |
| TypeScript | 5.9.3 |
| drizzle-orm / drizzle-kit | 0.45.2 / 0.31.10 |
| pg | 8.20.0 |
| `engines` em `package.json` | **não definido** |

**Risco:** Node 26 é mais novo que o Node embutido típico do Electron. Na arquitetura recomendada isso é mitigável porque o **Next sobe em processo Node do sistema/serviço**, e o Electron só hospeda a janela — desde que não se tente rodar o servidor Next *dentro* do binário Node do Electron sem validação.

### 1.3 Estrutura `src/app`

- App Router com ~46 `page.tsx`.
- Grupo autenticado `(app)/` (layout com sessão, sidebar, seed condicional).
- Rotas públicas relevantes: `/login`, `/configuracoes-avancadas`, `/aprovacao/[token]`.
- APIs: health, arquivos, fiscal (danfe/xml), central NF-e, relatórios, v1.
- Quase todas as rotas de negócio são **dinâmicas** (`ƒ` no build) — compatível com shell Electron apontando para servidor Next; **incompatível** com `next export` estático puro.

`next.config.ts` atual: apenas `allowedDevOrigins` para IPs de desenvolvimento. Sem `output: "standalone"` ainda.

### 1.4 Autenticação e sessões

| Aspecto | Implementação atual |
|---------|---------------------|
| Módulo | `src/lib/auth.ts` (`server-only`) |
| Cookie | `cds_sessao`, **httpOnly**, `sameSite: lax`, `secure` só se `NODE_ENV === "production"` |
| Persistência | Tabela `sessoes` no PostgreSQL (token aleatório, expiração 12h) |
| Senhas | scrypt + salt (`hashSenha` / `verificarSenha`) — só no servidor |
| Permissões | perfis + lista por módulo |

**Implicação Electron:** a sessão continua baseada em cookie HTTP para a origem do Next. O renderer Electron deve carregar **essa origem**; não reimplementar login no main/preload. A tela de login aprovada permanece intacta.

**Risco LAN:** com `secure: true` em production sobre HTTP puro na rede local, o cookie pode **não** ser gravado. Planejar TLS interno ou política explícita de cookie para ambiente LAN (sprint futura de rede — sem alterar auth nesta sprint).

### 1.5 PostgreSQL e variáveis de ambiente

| Variável | Uso | Exposta ao cliente? |
|----------|-----|---------------------|
| `DATABASE_URL` | `src/db/index.ts`, bootstrap, Drizzle Kit | **Não** (só servidor) |
| `CDS_MODO` | `real` / `demonstracao` | Não (`process.env` server) |
| `CDS_FISCAL_ENCRYPTION_KEY` | envelopes fiscais | Não |
| `NEXT_PUBLIC_*` | **nenhuma** no código | — |

Pool Drizzle no servidor Node. Não há cliente `pg` no browser. `window.*` no frontend limita-se a print, timers, sessionStorage de chaves de pagamento e F12 — sem banco.

### 1.6 Dependências × Electron

| Pacote | Compatibilidade desktop |
|--------|-------------------------|
| Next 16 + RSC + Server Actions | Exige **servidor Node**; não empacotar como site estático |
| `pg`, `drizzle-orm`, `server-only` | Somente no processo Next/servidor |
| `node-forge`, fiscais | Servidor; não no renderer |
| `sharp` (transitivo Next) | Nativo — exige unpack no instalador futuro |
| `electron-to-chromium` no lock | **Não** é runtime Electron (Browserslist) |

Estado: **zero** arquivos `electron/**`. Auditorias anteriores (Sprint 0 / auditoria geral) já registravam a mesma lacuna.

### 1.7 Testes desta sprint

| Comando | Resultado |
|---------|-----------|
| `pnpm typecheck` | **OK** |
| `pnpm build` | **OK** (Next 16.2.6 / Turbopack) |

Não foram instaladas dependências Electron (proibido implementar nesta sprint).

---

## Etapa 2 — Arquitetura recomendada

### 2.1 Papéis

```text
┌───────────────────── SERVIDOR (gráfica) ─────────────────────┐
│  PostgreSQL 14+                                              │
│       ↑                                                      │
│  Next.js (next start / serviço Windows)  ← DATABASE_URL      │
│       ↑ HTTP LAN (ex.: http://192.168.x.x:3000)              │
└───────┼──────────────────────────────────────────────────────┘
        │
   ┌────┴────┐
   │         │
 Terminal  Terminal / caixa (Electron BrowserWindow → URL do Next)
 Servidor também pode ter Electron “kiosk” apontando para localhost
```

| Camada | Responsabilidade |
|--------|------------------|
| **Electron Main** | Ciclo de vida da janela, spawn/monitor do Next **só se for modo all-in-one**, IPC mínimo, impressão nativa futura, quit limpo |
| **Preload** | `contextBridge` com API **mínima** e tipada (ex.: versão app, abrir pasta, print nativo) |
| **Renderer** | Chromium do Electron carregando a UI Next — **sem** Node, **sem** `pg` |
| **Next.js** | Toda regra de negócio, auth, Server Actions, APIs, Drizzle |
| **PostgreSQL** | Dados; escuta local no servidor; acesso LAN só se política de rede autorizar o **servidor Next**, não as estações |

### 2.2 Modelo escolhido para a topologia pedida

**Backend central na LAN (Modelo B da Sprint 0), com casca Electron nas estações.**

Motivo: a Etapa 3 exige PostgreSQL no computador servidor, conexão local nesse servidor e terminais pela rede — isso é **um Next + um Postgres**, vários Electron thin-client.

**Não misturar** em produção: “cada terminal com Postgres próprio” + “servidor central” ao mesmo tempo.

Modo opcional **all-in-one no servidor** (Electron sobe Next standalone em localhost e a janela aponta para `127.0.0.1`): útil para a máquina principal; terminais continuam apontando para o IP do servidor.

### 2.3 Comunicação entre processos

| Canal | Uso permitido |
|-------|----------------|
| HTTP(S) renderer → Next | Login, páginas, Server Actions, APIs — **canal principal** |
| IPC preload → main | Só utilidades desktop (info app, diálogos, impressão nativa futura) |
| Main → PostgreSQL | **Proibido** como caminho de negócio; opcional só health interno se Next estiver down |
| Renderer → PostgreSQL | **Proibido** |

### 2.4 Inicialização e encerramento (planejado)

**Estação (thin client):**

1. Main lê URL do servidor (config local não versionada / variável de instalação).
2. Cria `BrowserWindow` com flags seguras.
3. `loadURL(servidorNext)`.
4. Quit: fecha janela; não derruba o Next do servidor.

**Servidor all-in-one (futuro):**

1. Main sobe `node .next/standalone/...` (ou serviço Windows separado — preferível em produção).
2. Aguarda `/api/health`.
3. Abre janela em localhost.
4. Quit: encerra filho Next se o Electron o tiver spawnado; Postgres permanece como serviço do SO.

### 2.5 Preparação para instalador Windows (ainda não criar)

Planejar (sprints seguintes):

- `electron-builder` → alvo NSIS (ou MSI depois).
- Artefato: casca Electron + config da URL do servidor (estações).
- Servidor: instalador/serviço separado para Node+Next **ou** empacote standalone; Postgres fora do Electron (instalação oficial PostgreSQL).
- Assinatura de código e auto-update: posteriores.

---

## Etapa 3 — PostgreSQL na arquitetura desktop

| Requisito | Como a arquitetura atende |
|-----------|---------------------------|
| Postgres no PC servidor | Serviço Windows/PostgreSQL; database oficial (ex. `cds_grafica`) |
| Conexão local do servidor | `DATABASE_URL` só no host Next do servidor (`127.0.0.1` ou socket) |
| Terminais na LAN | Acessam **Next** (`http://IP:porta`), não a porta 5432 |
| Credenciais fora do frontend | Sem `NEXT_PUBLIC_` de banco; env só no processo servidor |
| Sem PG no renderer | `nodeIntegration: false` + nenhum bridge de SQL |

Firewall sugerido (operacional, não código): liberar porta HTTP do Next na LAN; **não** expor `5432` às estações, salvo administração explícita.

---

## Etapa 4 — Segurança (contrato)

| Controle | Obrigatório |
|----------|-------------|
| `contextIsolation: true` | Sim |
| `nodeIntegration: false` | Sim |
| `sandbox: true` | Preferencial, validar com preload |
| Preload mínimo | Sem `require`, sem `fs`, sem string SQL |
| Senhas / `DATABASE_URL` | Nunca no código; nunca no renderer |
| Auth existente | Intocada; cookie httpOnly permanece a fonte de sessão |
| Login UI | Sem alteração nesta e nas sprints Electron até ordem explícita |

---

## Dependências necessárias (próximas sprints — não instaladas agora)

| Pacote | Papel |
|--------|-------|
| `electron` (dev) | Runtime desktop |
| `electron-builder` (dev) | Empacote Windows (quando autorizado) |
| TypeScript build do main/preload | `tsconfig.electron.json` ou pasta compilada `dist-electron` |
| Opcional: `next-electron-rsc` | Só se a decisão for embutir Next no protocolo Electron sem porta; **não** é o caminho preferido para multi-terminal LAN |

Também planejar:

- `output: "standalone"` em `next.config.ts` (quando for empacotar o servidor).
- Definir `engines.node` compatível com o Node de produção do servidor (não necessariamente o Node 26 da estação de desenvolvimento).
- Unificar lockfile (preferir **pnpm** já em uso nos scripts da equipe) antes do builder.

---

## Arquivos que precisarão ser criados (futuro)

```text
electron/main.ts              # processo principal
electron/preload.ts           # contextBridge mínimo
electron/ipc.ts               # canais allowlist + validação
electron/config.ts            # URL do Next / modo estação|servidor
electron/security.ts          # webPreferences padrão seguro
# opcionais posteriores:
electron/printer.ts
electron/updater.ts
electron-builder.yml          # só na sprint de instalador
tsconfig.electron.json
scripts/electron-dev.mjs      # sobe Next + Electron em dev
```

Ajustes pontuais futuros (sem tocar login/UI):

- `package.json`: scripts `electron:dev`, `electron:build` (quando autorizado).
- `next.config.ts`: `output: "standalone"` + `serverExternalPackages` se necessário.
- Documento de instalação LAN (URL do servidor, firewall, serviço Windows).

**Não criar agora** (esta sprint).

---

## Riscos e incompatibilidades

| Risco | Severidade | Mitigação |
|-------|------------|-----------|
| App Router + Server Actions sem servidor Node | Alta | Nunca usar `next export`; Electron carrega URL do Next |
| Cookie `secure` em production + HTTP LAN | Alta | TLS interno ou política de cookie LAN documentada |
| Node 26 no dev ≠ Node do Electron / servidor | Média | Next em Node LTS do servidor; Electron só shell |
| Dual lockfile npm+pnpm | Média | Padronizar pnpm antes do builder |
| `sharp` / nativos no standalone | Média | `asarUnpack` no builder futuro |
| Expor Postgres na LAN | Alta | Firewall; só Next na LAN |
| Duplicar regras no main Electron | Alta | Proibido; negócio só no Next |
| Health `/api/health` revela DB down | Baixa | Usar no main para gate de splash; não expor detalhes |
| Impressão só `window.print()` | Média | Aceitável no início; IPC de impressão nativa depois |
| Banco oficial ainda sem bootstrap (CG-BANCO-02) | Alta p/ deploy | Independente do Electron; resolver conexão/host Postgres |

---

## Plano das próximas sprints

| Sprint | Objetivo |
|--------|----------|
| **CG-ELECTRON-02** | Scaffold seguro: `electron/main` + `preload` + flags; dev apontando para `next dev`; sem instalador |
| **CG-ELECTRON-03** | Modo estação: config da URL do servidor; health check; splash/erro de rede; sem mudar login |
| **CG-ELECTRON-04** | Servidor: `output: "standalone"`, script/serviço Windows para Next; documentação LAN/firewall |
| **CG-ELECTRON-05** | Cookies/TLS/LAN: validar sessão em HTTP/HTTPS local sem alterar fluxo de login |
| **CG-ELECTRON-06** | Empacote NSIS estação (thin client); sem Postgres embutido |
| **CG-ELECTRON-07+** | Impressão nativa, updater assinado, ícones, nome do produto, TEF/hardware se houver escopo |

Ordem sugerida: **02 → 03 → 04 → 05**, depois instalador (**06**). Não avançar instalador enquanto o banco oficial e a URL LAN estáveis não estiverem ok.

---

## Respostas objetivas da entrega

| Pergunta | Resposta |
|----------|----------|
| Arquitetura recomendada | Electron thin-client + Next central na LAN + Postgres só no servidor |
| Dependências necessárias | `electron`, `electron-builder` (depois), tooling TS do main; opcional standalone Next |
| Arquivos a criar | `electron/main.ts`, `preload.ts`, `ipc.ts`, `config.ts`, `security.ts`, configs/scripts |
| Riscos principais | SSR obrigatório; cookies secure/LAN; Node mismatch; dual lockfile; Postgres exposto |
| Implementação nesta sprint | **Nenhuma** — só este relatório |

---

## Conformidade com proibições

- Migrations / dados / auth / login / fiscal / SEFAZ / instalador / remoção de deps: **não realizados**.
- Entrega: `docs/CG-ELECTRON-01-RELATORIO.md`.
