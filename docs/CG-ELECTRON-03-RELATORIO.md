# CG-ELECTRON-03 — Modo estação e conexão com servidor

**Data:** 2026-12-15  
**Projeto:** CDS Gráfica  
**Status:** Implementado — aguardando auditoria/aprovação do PO.  
**Não iniciado:** CG-ELECTRON-04.

---

## Veredito

O Electron passa a operar como **estação cliente** configurável:

- URL do Next.js central via `CDS_ELECTRON_URL` (default de desenvolvimento `http://127.0.0.1:3000` só se a variável estiver ausente).
- Modo `station` **não** inicia Next.js.
- Sem fallback silencioso para outro host/porta quando o servidor configurado falha.
- Probe em `/api/health` distingue **rede inacessível** de **servidor alcançável com health degradado** (ex.: banco).
- Página `electron/offline.html` com mensagem clara e botão “Tentar novamente”.
- Isolamento do renderer preservado (`contextIsolation`, `sandbox`, `nodeIntegration=false`).

---

## Arquivos

### Criados

| Arquivo | Função |
|---------|--------|
| `electron/url.ts` | Validação http/https; rejeita credenciais na URL |
| `electron/availability.ts` | Probe `/api/health` → `online` / `reachable_degraded` / `unreachable` |
| `electron/offline.html` | UI de indisponibilidade (modo estação) |
| `scripts/electron-station.mjs` | Entrada `pnpm electron:station` |
| `scripts/electron-station-smoke.mjs` | Smokes automatizados da estação |
| `tests/electron-station.test.mjs` | Testes de URL, availability e modo estação |
| `docs/CG-ELECTRON-03-RELATORIO.md` | Este relatório |

### Alterados

| Arquivo | Mudança |
|---------|---------|
| `electron/config.ts` | `mode` (`dev`\|`station`), `serverOrigin`, `allowSpawnNext` |
| `electron/main.ts` | Fluxo estação, offline page, navegação restrita à origem configurada |
| `electron/ipc.ts` | Canais `getConnection` e `retryConnection` |
| `electron/preload.ts` | Expõe os novos métodos allowlisted |
| `scripts/electron-dev.mjs` | Define `CDS_ELECTRON_MODE=dev` |
| `scripts/electron-open.mjs` | Define `CDS_ELECTRON_MODE=station` |
| `package.json` | Script `electron:station`; `test:electron` inclui o novo teste |
| `tests/electron-scaffold.test.mjs` | Asserção de `getConnection` no preload |

**Não alterados:** autenticação, login, migrations, schema, `.env.local`, telas comerciais, módulos de negócio. O endpoint `/api/health` existente foi **reutilizado** sem mudança de código Next.

---

## Configuração

| Variável | Papel |
|----------|-------|
| `CDS_ELECTRON_URL` | Origem do Next central (http/https). Sem IP definitivo fixo no código. |
| `CDS_ELECTRON_MODE` | `station` ou `dev` |
| `CDS_ELECTRON_SPAWN_NEXT` | Spawn de `next dev` apenas em modo `dev` com valor `1` |

Comandos:

```bash
pnpm electron:dev       # desenvolvimento local (pode spawnar Next)
pnpm electron:open      # estação contra Next já no ar
pnpm electron:station   # modo estação explícito
pnpm dev                # Next no navegador (inalterado)
```

Exemplo estação LAN (IP a definir pelo PO/ops — não gravado no código):

```bash
set CDS_ELECTRON_URL=http://<host-do-servidor>:3000
pnpm electron:station
```

---

## Disponibilidade e health

Endpoint usado: `GET /api/health` (já existia).

| Resposta | Classificação | Comportamento da estação |
|----------|---------------|---------------------------|
| HTTP 200 + `{ ok: true }` | `online` | Carrega a URL do servidor |
| Qualquer resposta HTTP com health não-ok (ex. 500) | `reachable_degraded` | Carrega a app; log avisa possível problema de banco — **não** trata como falha de rede |
| Timeout / connection refused / DNS | `unreachable` | Página offline; **sem** fallback para outro host |

### Limitação do health atual (diagnóstico)

`/api/health` executa `select 1` no PostgreSQL. Se o Next estiver no ar e o banco cair, o health retorna 500 — a estação classifica como `reachable_degraded` e ainda abre a UI.  

**Proposta (não implementada nesta sprint):** endpoint leve só de “processo Next vivo” (sem DB), reservando o health atual para dependências. Isso exigiria alteração mínima em rota de API e deve ser aprovado antes — **não** foi feito agora para não tocar módulos de negócio.

---

## Segurança

| Controle | Status |
|----------|--------|
| `contextIsolation` / `sandbox` / `nodeIntegration=false` | Preservados |
| Preload mínimo | Sim (`getInfo`, `getConnection`, `retryConnection`) |
| IPC allowlisted | Sim |
| Validação de protocolo URL | http/https; sem userinfo |
| Navegação fora da origem configurada | Bloqueada no `will-navigate` |
| Sem filesystem / pg / `DATABASE_URL` / senhas no Electron | Confirmado |

---

## Testes e evidências

| Comando | Resultado |
|---------|-----------|
| `pnpm electron:typecheck` | **PASS** |
| `pnpm typecheck` | **PASS** |
| `pnpm build` | **PASS** |
| `pnpm test:electron` | **PASS** (8/8) |
| `node scripts/electron-station-smoke.mjs` | **PASS** (3 smokes) |
| `pnpm dev` (script) | Preservado no `package.json` |

### Smokes

1. **Servidor indisponível** (`http://127.0.0.1:9`, mode=station)  
   - `availability: unreachable`  
   - Mensagem: sem fallback silencioso  
   - Isolamento do renderer OK  

2. **Localhost / URL configurada online** (health 200)  
   - `availability: online`  
   - Shell usou exatamente a origem configurada  

3. **LAN simulada degradada** (health 500 / `ok:false`)  
   - `availability: reachable_degraded`  
   - Mensagem menciona problema interno/banco, não rede  
   - App ainda carregada; isolamento OK  

---

## Limitações

1. Persistência de URL da estação em arquivo local de instalação **não** foi criada (apenas env) — adequado para esta sprint; UI de configuração fica para depois, se o PO pedir.
2. Health acoplado ao banco limita a granularidade; proposta de endpoint “alive” acima.
3. IP definitivo de produção **não** foi escolhido (conforme proibição).
4. CG-ELECTRON-04 (standalone/serviço Windows) **não** iniciada.

---

## Aceite (checklist)

| Critério | Estado |
|----------|--------|
| Typecheck Electron | OK |
| Typecheck Next | OK |
| Build | OK |
| Testes Electron | OK |
| URL localhost | OK (smoke) |
| URL servidor simulada | OK (smoke + testes de parse LAN) |
| Servidor indisponível | OK |
| Sem fallback silencioso | OK |
| Isolamento renderer | OK |
| `pnpm dev` no navegador | Script intacto |

Aguardando auditoria e aprovação do PO antes de CG-ELECTRON-04.
