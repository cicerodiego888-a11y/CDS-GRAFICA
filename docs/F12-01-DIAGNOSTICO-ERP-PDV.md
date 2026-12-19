# F12-01 — DIAGNÓSTICO E CONTRATO OFICIAL DO F12 ERP–PDV

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico somente leitura — sem implementação, migrations, banco, Electron, PDV, estoque ou SEFAZ  
**Ambiente inspecionado:** working tree local `E:\PROJETOS CDS\CDS-GRAFICA`  
**HEAD local / `origin/main`:** `5e361a46b8dcd570ddfe95c742307b1bb8a226d1`  
**Referência CDS Sistemas:** cópia local `E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF`

**Veredito da sprint:** **APROVADO** (diagnóstico concluído; arquitetura atual **não** atende o contrato F12 ERP–PDV).  
**F12-02:** **não iniciada.** Aguardar auditoria do Product Owner.

---

## 0. Método e limites

- Inspeção de código local real (working tree), comparação com `git show HEAD` / `origin/main` e com o GitHub publicado.
- Nenhuma janela Electron foi aberta nesta sprint. A conclusão sobre “segunda BrowserWindow” vem do código: não existe criação de janela PDV e `setWindowOpenHandler` nega `window.open`.
- Testes PostgreSQL, SEFAZ e `electron:compile` **não** foram executados (este último reescreve `dist-electron/`).
- Nenhum arquivo de produção, schema ou banco foi alterado. Único arquivo criado: este documento.

---

## 1. Estado atual comprovado

| Tema | Estado comprovado |
|------|-------------------|
| Janela PDV independente | **Não existe.** Há uma única `BrowserWindow` (`mainWindow`). |
| Clique no menu PDV | Navegação Next.js na **mesma** janela: `Link href="/pdv"`. |
| `window.open` / IPC de módulo | `setWindowOpenHandler(() => ({ action: "deny" }))`. Preload **não** expõe abertura de PDV. |
| ERP e PDV simultâneos | **Impossível** no shell atual: ir ao PDV substitui o ERP na mesma janela. |
| Fechar PDV sem encerrar ERP | **Não aplicável** hoje — não há janela PDV separada. Fechar a única janela dispara `window-all-closed` → `app.quit()` (exceto darwin). |
| Estado F12 | `useState` no renderer (`F12Provider`). Sem `localStorage`, sem API, sem banco. |
| PDV consome F12? | **Não.** `pdv-operacao.tsx` não chama `useF12Contexto`. |
| Backend lê F12? | **Não.** APIs PDV usam sessão/cookie; finalização **sempre** baixa estoque **gerencial**. |
| Motor F×NF no PDV | Módulo puro existe (`fiscal-distribuicao-fxnf.ts`); **não** está ligado ao PDV. |

---

## 2. Fluxo real de abertura das janelas

### 2.1 Inicialização Electron (local)

1. `electron/main.ts` — `app.requestSingleInstanceLock()` (presente **somente** na working tree local; ausente em `HEAD`/`origin/main`).
2. `app.whenReady()` → `bootstrap()`.
3. `session.defaultSession.setPermissionRequestHandler` nega permissões extras.
4. `registerDesktopIpc` — canais `cds:desktop:getInfo`, `getConnection`, `retryConnection` apenas.
5. `connectToConfiguredServer()` — local: pode spawnar Next + probe PostgreSQL; GitHub `origin/main`: spawn `next dev` mais simples.
6. `showApplication()` → `createMainWindow()` → `loadURL(config.serverOrigin)` (ERP na origem Next).

Arquivos: `electron/main.ts` (`bootstrap`, `createMainWindow`, `showApplication`), `scripts/electron-dev.mjs`, `scripts/cds-start.mjs`.

### 2.2 Criação da janela principal

```164:201:electron/main.ts
function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: config.windowWidth,
    height: config.windowHeight,
    show: false,
    autoHideMenuBar: true,
    webPreferences: createSecureWebPreferences(preloadPath()),
  });
  // ...
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  return win;
}
```

Não há `pdvWindow`, `partition` customizada, nem segundo `new BrowserWindow` no shell.

`electron/security.ts`: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.

### 2.3 Carregamento do ERP

`mainWindow.loadURL(config.serverOrigin)` carrega o Next. Rotas autenticadas usam `src/app/(app)/layout.tsx`, que monta `F12Provider` + `Sidebar`.

### 2.4 Clique no item PDV

```16:16:src/components/sidebar.tsx
  { href: "/pdv", nome: "PDV", icone: "▦", permissao: "pdv.visualizar" },
```

O item é um `Link` Next.js. **Não** há `window.open`, `target="_blank"`, nem IPC.

`src/app/(app)/pdv/page.tsx` renderiza `PdvOperacao` **dentro do mesmo** `(app)/layout.tsx`. O PDV herda Sidebar, header e `F12Provider` da janela ERP.

### 2.5 Segunda BrowserWindow?

| Pergunta | Resposta comprovada |
|----------|---------------------|
| Existe segunda BrowserWindow real para o PDV? | **Não** |
| Abertura por `window.open`? | Tentativa seria **negada** |
| Abertura por IPC? | Preload só expõe `getInfo` / `getConnection` / `retryConnection` |
| Abertura por `BrowserWindow` no main? | Só `createMainWindow` |
| Nova rota na mesma janela? | **Sim — este é o comportamento real** |

**Não se afirma** que ERP e PDV possam ficar abertos juntos: o código impede isso.

### 2.6 Políticas de navegação

- `will-navigate`: permite `file:` e a origem `config.serverOrigin`; bloqueia outras origens.
- `setWindowOpenHandler`: **deny** incondicional — comprovantes, PDV, qualquer popup.
- GitHub `origin/main` e working tree local **coincidem** nesta política (`deny` + uma janela). A working tree altera spawn/backend local, não a política de janelas.

### 2.7 Comparação local × GitHub

| Item | Working tree local | `HEAD` = `origin/main` = GitHub `5e361a4` |
|------|--------------------|-------------------------------------------|
| `setWindowOpenHandler` deny | Sim | Sim |
| Uma `BrowserWindow` | Sim | Sim |
| Menu PDV = `Link /pdv` | Sim | Sim |
| F12 = `useState` no layout | Sim (arquivos F12 sem diff vs HEAD) | Sim |
| Single instance lock / `local-backend` | Sim (diff não commitado em `electron/main.ts`) | Não |
| PDV com finalização (PDV-11) | Sim (diff local em page/UI) | Página PDV mais antiga no commit |

A conclusão de “PDV não é janela independente” vale **tanto** no GitHub **quanto** no ambiente local.

### 2.8 Referência CDS Sistemas (não copiar)

No CDS Sistemas o PDV **é** janela independente:

- `frontend/shared/js/core.js` — `abrirModuloApp` / `window.open(..., 'cds-pdv')`.
- `electron-janelas-modulo.js` — `abrirJanelaModuloApp` cria `new BrowserWindow` por módulo (`pdv`/`erp`); `setWindowOpenHandler` redireciona PDV para essa janela em vez de deny total.
- Teste `tests/pdv/electron-janela-pdv-tela-cheia.test.js` exige `abrir-modulo-app` e `new BrowserWindow`.

A Gráfica **não** tem equivalente. Transportar SQLite/Express do CDS Sistemas está fora de escopo; a regra de negócio (PDV em janela própria + F12 oficial no backend) precisa ser adaptada a Electron + Next + PostgreSQL.

---

## 3. Autenticação entre janelas

Hoje há **uma** janela, portanto um único renderer e um único cookie jar da `session.defaultSession`.

Mecanismo atual (válido na mesma origem Next):

- Cookie `cds_sessao` — `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure` em production (`src/lib/session-cookie-options.ts`, `criarSessao` em `src/lib/auth.ts`).
- Sessão persistida na tabela `sessoes` (PostgreSQL).
- Layout `(app)` redireciona a `/login` se `getSessao()` falhar.
- APIs `/api/pdv/*` chamam `getSessao()`; 401 sem cookie.

**Se** no futuro existir segunda `BrowserWindow` na **mesma** `session.defaultSession` e mesma origem `http://127.0.0.1:3000`, o cookie httpOnly seria enviado automaticamente. Isso **não foi comprovado em runtime** porque a segunda janela não existe.

Não há IPC de autenticação. O renderer não vê o token (`httpOnly`).

Comunicação entre janelas: **inexistente** (não há segunda janela nem canal F12).

---

## 4. Origem e armazenamento atual do F12

### 4.1 Respostas técnicas

| # | Pergunta | Resposta |
|---|----------|----------|
| 1 | Onde o F12 nasce? | `F12Provider` em `src/components/f12-contexto.tsx`: `useState(inicialF12Ativo)` com default `false`. Layout passa empresa/unidade/caixa; **não** passa estado persistido. Tecla F12 e botão `F12Controle` alternam o boolean. |
| 2 | Onde fica armazenado? | Memória React da árvore `(app)/layout`. Sem storage, cookie, IPC ou tabela. |
| 3 | Sobrevive a F5? | **Não.** Remount → `inicialF12Ativo = false`. |
| 4 | Sobrevive a fechar/reabrir janela? | **Não.** Novo processo/renderer → default OFF. |
| 5 | Segunda janela consulta o mesmo estado? | **Não há segunda janela.** Se existisse outro documento Next, teria **outro** `F12Provider` isolado. React **não** é compartilhado entre BrowserWindows. |
| 6 | ERP altera F12 com PDV aberto — PDV recebe? | Hoje PDV e ERP são a **mesma** árvore React na rota `/pdv`, então o botão F12 do header **ainda aparece** e o estado visual do layout muda. O **motor de venda PDV ignora** esse boolean. Em janelas separadas, **não haveria** sincronização. |
| 7 | Alcance com várias janelas/terminais? | Por documento/renderer. Dois browsers ou duas estações = estados independentes. Layout ainda mostra `unidade`/`caixa` = `"Não identificado"`. |
| 8 | Fonte oficial no backend? | **Não.** Não há `/api/f12`, tabela, nem leitura de F12 em `getSessao`. |
| 9 | Backend determina o modo sem confiar no renderer? | **Não.** Finalização PDV não recebe nem consulta F12. Sempre baixa `estoque_gerencial_saldos`. |
| 10 | Solução mínima segura? | Estado oficial no **servidor** (sessão autenticada + escopo empresa/terminal/caixa), lido pelo backend nas operações de estoque/venda. UI só espelha. Ver §8. |

### 4.2 O que o F12 faz hoje (somente visual ERP)

`src/lib/contexto-f12.ts`:

- ON (`f12Ativo=true`) → contextos visíveis `["fiscal"]`.
- OFF → `["fiscal", "gerencial"]`.

Consumo real no app:

- `F12Controle` no header do layout.
- Relatórios: `F12Secao` / `F12CsvRelatorios` em `src/app/(app)/relatorios/page.tsx`.
- Testes em `tests/f12-contexto.test.ts` comprovam o filtro **visual**, e que alternar F12 **não** mexe em saldos.

Telas de produtos (`produtos-comerciais`, gráficos) **não** leem F12 e **não** exibem saldo fiscal vs gerencial do ledger.

PDV lista e baixa **somente** saldo gerencial (`pdv-produtos-db.ts`, `pdv-carrinho-db.ts`, `pdv-venda-finalizar-db.ts`). Serviço gráfico: sem saldo. Insumos: fora da query PDV.

Há dois modelos de estoque no schema:

- `estoque_saldos.contexto IN ('fiscal','gerencial')` — usado por produção/estoque operação; **entrada de produto acabado recusa** `f12Ativo` como fonte (`estoque-operacao.ts`, `FONTE_PROIBIDA`).
- `estoque_gerencial_saldos` — ledger exclusivo do PDV atual.

**Não** se deve presumir que `estoque_gerencial_*` ≡ saldo não fiscal do motor CDS Sistemas, nem que `estoque_saldos.contexto=gerencial` ≡ o mesmo ledger. Qualquer mapa oficial fica para sprint posterior, com decisão explícita.

### 4.3 Por que o estado atual não sincroniza

1. F12 é estado React local, não um recurso de servidor.
2. Não há canal Electron entre janelas (e não há duas janelas).
3. O PDV de venda não lê F12; mesmo na mesma árvore, ligar F12 **não** muda baixa, catálogo nem totais.
4. `localStorage` não é usado hoje — e **não** atende segurança: o renderer pode alterar; o backend não pode confiar; F5/outra janela/estação divergem.

---

## 5. Comparação com a regra oficial do PO

| Regra PO | Comportamento atual | Gap |
|----------|---------------------|-----|
| F12 ON — ERP só fluxo fiscal; cadastro completo permanece | Relatórios ocultam seções gerenciais. Cadastro de produtos **não** aplica F12. | Telas de produto/estoque ERP incompletas vs regra |
| F12 ON — produtos mostram só saldo fiscal; zero se não houver; não ocultar item | Listagens de cadastro não mostram saldo fiscal; PDV mostra `saldoGerencial` | Não implementado |
| F12 ON — PDV prioriza saldo fiscal; motor F×NF; preservar parcelas | PDV baixa só gerencial; motor F×NF existe isolado, desligado do PDV | Não implementado |
| F12 ON — itens gerenciais fora do documento fiscal | PDV nem emite documento (`fiscalStatus: nao_emitido`) | Segregação F×NF não ligada |
| F12 OFF — ERP fluxo completo; saldos separados; não somar | Relatórios mostram gerencial+fiscal. Cadastros não separam saldos. PDV só gerencial | Parcial no visual de relatórios |
| F12 OFF — venda toda gerencial/não fiscal; consumir gerencial; **não** consumir fiscal | PDV **já** consome só ledger gerencial e não emite NF. Não lê F12 — o comportamento coincide por ausência de modo fiscal, não por contrato F12 | Contrato oficial ausente; modo ON quebraria a regra se só “ligar o boolean” |
| Sem transferência automática | PDV não transfere. Motor F×NF transportado sem transferência | Preservar |
| Natureza fiscal ≠ contexto de saldo | PDV classifica origem de catálogo, não F12 | Preservar |
| Serviços gráficos sem baixa física | `servico_grafico` pula baixa | Atende |
| Insumos fora do PDV | Query PDV não lê `materiais` | Atende |
| Venda mista quando modo fiscal permitir | PDV atual não monta parcelas F×NF | Não implementado |

**Atenção de nomenclatura:** no CDS Sistemas o par é `saldo_fiscal` / `saldo_nao_fiscal` e `vendaFiscal`. Na Gráfica o PO fala fiscal / **gerencial**. O contrato F12-02 deve mapear isso de forma explícita, sem alias silencioso.

No CDS Sistemas, F12 ON **não** tira produto `item_fiscal=0` da busca (`tests/pdv/f12-exibicao-somente-a.test.js`); só muda o saldo **exibido** (`pdvEstoqueDisponivel` usa `saldo_fiscal`). A regra PO da Gráfica é compatível com isso: não ocultar cadastro.

F12 OFF no CDS Sistemas: `vendaFiscal=false` faz o distribuidor **priorizar não fiscal**. A regra PO da Gráfica é mais estrita: venda OFF **não consome fiscal de jeito nenhum**. Isso deve constar no aceite da sprint de motor/PDV, não ser “aproximado” pelo default do distribuidor.

---

## 6. Referências exatas

### 6.1 CDS Gráfica (local)

| Arquivo | Função / trecho | Papel |
|---------|-----------------|--------|
| `electron/main.ts` | `createMainWindow`, `setWindowOpenHandler` deny, `showApplication`, `window-all-closed` | Shell de uma janela |
| `electron/preload.ts` | `cdsDesktop` | Sem API de janela PDV |
| `electron/ipc.ts` | 3 canais desktop | Sem F12 |
| `electron/security.ts` | `createSecureWebPreferences` | Isolamento renderer |
| `src/components/sidebar.tsx` | `MENU` `href: "/pdv"` | Abre PDV na mesma janela |
| `src/app/(app)/layout.tsx` | `F12Provider` | Estado F12 do ERP |
| `src/app/(app)/pdv/page.tsx` | `PdvPage` | PDV dentro do layout ERP |
| `src/components/f12-contexto.tsx` | `useState`, keydown F12 | Fonte atual do F12 |
| `src/lib/contexto-f12.ts` | `contextosVisiveis` | Semântica visual ON/OFF |
| `src/lib/auth.ts` | `COOKIE_SESSAO`, `getSessao` | Auth por cookie httpOnly |
| `src/components/pdv-operacao.tsx` | `saldoGerencial` | PDV sem F12 |
| `src/lib/pdv-venda-finalizar-db.ts` | baixa gerencial; `fiscalStatus: "nao_emitido"` | Venda sempre gerencial |
| `src/lib/fiscal-distribuicao-fxnf.ts` | motor F×NF puro | Ainda não ligado ao PDV |
| `src/lib/fiscal-segregar-documento.ts` | segregação fail-closed | Ainda não ligada ao PDV/XML |

### 6.2 CDS Sistemas (referência de regra, não de stack)

| Arquivo | Papel |
|---------|--------|
| `backend/services/F12PolicyService.js` | Estado oficial no servidor (SQLite `configuracoes`) |
| `backend/rotas/f12.js` | API `/api/f12/contexto/:caixaId` autenticada |
| `frontend/shared/js/F12PolicyResolver.js` | Cliente; backend é fonte; `localStorage` **não** é verdade (`_fallbackParaLocalStorage` retorna `null`) |
| `frontend/shared/js/f12FonteEstadoPdv.js` | PDV usa F12Policy; legado não sobrescreve |
| `backend/services/distribuidorEstoqueVenda.js` | `vendaFiscal` prioriza fiscal ou não fiscal |
| `backend/services/fiscal/xmlBuilder.js` | `assertConjuntoFiscalIsolado` antes do XML |
| `electron-janelas-modulo.js` | PDV em BrowserWindow própria |
| `tests/f12-fonte-estado-pdv.test.js` | Fonte única PDV |
| `tests/produtos/f12-produtos-estoque.test.js` | F12 ON → só saldo fiscal na API |
| `tests/pdv/estoque-busca-f12-duplo-saldo.test.js` | Exibição vs elegibilidade |

---

## 7. Riscos técnicos

1. **Falso compartilhamento:** colocar F12 em `localStorage` “resolveria” duas janelas na mesma origem, mas o PDV/backend continuariam sem autoridade — venda fiscal poderia divergir do modo oficial.
2. **Confiar no renderer:** enviar `f12Ativo` no POST de finalizar permite ao cliente forçar modo fiscal/OFF.
3. **Uma janela hoje:** qualquer desenho que assuma ERP+PDV simultâneos **não** funciona até existir segunda BrowserWindow allowlisted (não reabrir `window.open` genérico).
4. **Dois ledgers de estoque** na Gráfica (`estoque_saldos` vs `estoque_gerencial_*`) — risco de baixar o contexto errado se o mapa F12 for improvisado.
5. **Layout ERP no PDV:** a rota `/pdv` usa Sidebar completa; janela PDV futura precisa de shell próprio, senão o operador continua no ERP.
6. **Sessão 12h / cookie lax:** segunda janela na mesma session Electron tende a herdar login; partição diferente **quebraria** a sessão.
7. **F12 OFF vs default atual:** o PDV já é gerencial; o risco maior é F12 ON sem motor, persistência de parcelas e recusa de item gerencial no XML.
8. **Working tree ≠ GitHub:** diagnóstico de janelas é o mesmo; não usar relatórios PDV-11 como prova de janela independente.

---

## 8. Proposta mínima de arquitetura (não implementar nesta sprint)

### 8.1 Princípios

- Fonte oficial do F12 no **backend**, autenticada, escopo mínimo: `empresaId` + terminal/caixa da sessão PDV (hoje caixa/unidade ainda são placeholder — F12-02 deve definir o identificador sem inventar `caixaId`).
- Renderer **nunca** é autoridade para baixa de estoque ou composição fiscal.
- `localStorage` / `sessionStorage` no máximo cache de UI, descartável, nunca entrada de API de venda.
- Sem transferência automática entre estoques.
- Electron: segunda `BrowserWindow` **explícita** para PDV; manter deny de `window.open` arbitrário.
- Mesma `session.defaultSession` e mesma origem, para reutilizar `cds_sessao`.

### 8.2 Componentes mínimos F12-02 (proposta)

1. Persistência servidor do modo F12 (tabela ou coluna de política — **somente após aprovação PO**; esta sprint não cria).
2. API autenticada `GET/PUT` do estado, com permissão de quem pode alternar (hoje qualquer um com teclado alterna o visual).
3. IPC Electron allowlisted: `abrirPdv` / `focarPdv` / evento `f12-alterado` opcional para UI; o PDV **sempre** reconsulta o GET oficial.
4. Janela PDV carrega `/pdv` (ou rota dedicada) **sem** depender do estado React do ERP.
5. Finalização PDV lê F12 no servidor e aplica o contrato ON/OFF (sprint de motor, **depois** do contrato de estado — não misturar com F12-02 se o PO quiser fatiar).

### 8.3 Por que não localStorage como solução definitiva

| Critério | localStorage |
|----------|----------------|
| Duas BrowserWindows mesma origem | Compartilha valor, **não** autoridade |
| Backend decide modo | Não |
| Renderer adulterável | Sim |
| Multi-estação | Não sincroniza |
| CDS Sistemas | Explicitamente não é fonte (`F12PolicyResolver._fallbackParaLocalStorage` → `null`) |

---

## 9. Contrato de comunicação recomendado ERP ↔ PDV

### 9.1 Janelas

```
ERP (BrowserWindow principal)
  --IPC cds:pdv:abrir-->  Main process
                            cria/foca pdvWindow
                            loadURL(origin + "/pdv")
                            mesma session.defaultSession
PDV fecha → só pdvWindow.destroy(); ERP permanece
ERP fecha → política a definir (sugerido: fechar PDV também OU impedir fechar ERP com venda PDV aberta)
```

`setWindowOpenHandler` continua `deny`, exceto allowlist futura se o PO autorizar comprovante.

### 9.2 Estado F12

```
UI ERP / tecla F12
  → PUT /api/f12/estado   { ativo: boolean, terminalId? }
  ← { ativo, podeAlterar, escopo, atualizadoEm }

UI PDV (e ERP)
  → GET /api/f12/estado
  ← mesmo payload
  → (opcional) poll ou evento; em falha de rede: fail-closed no PDV (não vender no modo presumido)

POST /api/pdv/vendas/finalizar
  → NÃO aceitar f12Ativo do body como autoridade
  → servidor relê o estado oficial e aplica:
       ON  = venda fiscal-prioritária + motor F×NF + documento só com parcela fiscal
       OFF = venda gerencial; baixa somente gerencial; zero consumo fiscal
```

### 9.3 Regras ON/OFF (reprodução do PO)

**F12 LIGADO — modo fiscal**

- ERP: fluxo fiscal visível; cadastro completo; saldo **somente fiscal** (ausente → 0); item permanece listado.
- PDV: prioridade saldo fiscal; motor de referência; parcelas quantidade/valor F e gerencial preservadas; item só gerencial **não** entra em documento fiscal.

**F12 DESLIGADO — modo gerencial**

- ERP: fluxo completo; saldos gerencial e fiscal **separados**; nunca somados como um estoque.
- PDV: venda gerencial/não fiscal; baixa prioriza e consome gerencial; **não** consome fiscal mesmo com os dois saldos positivos.

**Invariantes**

- Sem transferência automática.
- Natureza fiscal do produto ≠ contexto do saldo.
- Serviço gráfico: sem baixa física.
- Insumo: fora do catálogo PDV.
- Modo fiscal: composição mista permitida na **mesma venda**, com segregação no documento.

---

## 10. Critérios de aceite sugeridos para F12-02

A F12-02 **não** deve ligar motor de estoque/XML/SEFAZ. Aceite mínimo sugerido:

1. Clique PDV no Electron abre/foca **segunda** `BrowserWindow`; ERP permanece aberto.
2. Fechar PDV não encerra ERP nem o processo Next.
3. `window.open` genérico continua negado.
4. PDV autentica com o mesmo cookie de sessão (mesma session/origem).
5. `GET /api/f12/estado` é a fonte; F5 e reabrir janela preservam o modo.
6. Alternar F12 no ERP: PDV obtém o novo valor por GET (e evento, se houver) sem compartilhar React.
7. `POST` de venda **ignora** F12 vindo do cliente.
8. Sem `localStorage` como autoridade.
9. Sem transferência de estoque; sem migration além do que o PO aprovar para persistir o modo.
10. Testes estáticos/unitários da política de janela + API; sem SEFAZ.

Motor F×NF no PDV, saldos nas telas de produto e XML ficam para sprints seguintes, com este contrato já oficial.

---

## 11. Validação executada

| Comando | Resultado |
|---------|-----------|
| `git rev-parse HEAD` / `origin/main` / `git ls-remote origin HEAD` | `5e361a46b8dcd570ddfe95c742307b1bb8a226d1` |
| `git diff HEAD -- src/components/f12-contexto.tsx src/lib/contexto-f12.ts src/app/(app)/layout.tsx` | vazio (F12 igual ao commit) |
| `git diff origin/main -- electron/main.ts` | working tree local diverge (backend local / single instance); política de janela igual |
| `npx tsx --test tests/f12-contexto.test.ts` | **12/12 PASS** |
| `node --experimental-strip-types --test tests/f12-contexto.test.ts` | FALHOU resolução (`f12-contexto` sem extensão) — limitação do runner, não do produto |
| `node --test tests/pdv-ui.test.mjs` | **4/4 PASS** (PDV na mesma app; menu `/pdv`) |
| Fetch GitHub `electron/main.ts`, `sidebar.tsx`, `f12-contexto.tsx` | Confirma deny, Link `/pdv`, F12 em `useState` |

**Não executado:** abertura real do Electron/GUI; testes Postgres; `electron:compile`; SEFAZ.

**Limitação:** sem prova visual de clique; a evidência é o código-fonte local + GitHub.

---

## 12. Arquivos examinados

**Gráfica:** `electron/main.ts`, `preload.ts`, `ipc.ts`, `security.ts`, `config.ts`, `url.ts`, `dist-electron/main.js` (deny compilado), `scripts/electron-dev.mjs`, `src/components/f12-contexto.tsx`, `src/lib/contexto-f12.ts`, `src/app/(app)/layout.tsx`, `src/app/layout.tsx`, `src/components/sidebar.tsx`, `src/app/(app)/pdv/page.tsx`, `src/components/pdv-operacao.tsx`, `src/lib/auth.ts`, `src/lib/session-cookie-options.ts`, `src/app/login/actions.ts`, `src/lib/pdv-produtos.ts`, `src/lib/pdv-produtos-db.ts`, `src/lib/pdv-carrinho.ts`, `src/lib/pdv-carrinho-db.ts`, `src/lib/pdv-venda-finalizar.ts`, `src/lib/pdv-venda-finalizar-db.ts`, rotas `src/app/api/pdv/**`, `src/app/(app)/relatorios/page.tsx`, `src/app/(app)/produtos-comerciais/page.tsx`, `src/app/(app)/estoque-gerencial/page.tsx`, `src/lib/estoque-operacao.ts`, `src/db/schema.ts` (estoque), `tests/f12-contexto.test.ts`, `tests/pdv-ui.test.mjs`, `package.json`, `docs/CG-PDV-01-DIAGNOSTICO-TRANSPORTE.md`.

**CDS Sistemas:** `F12PolicyResolver.js`, `f12FonteEstadoPdv.js`, `F12PolicyService.js`, `backend/rotas/f12.js`, `distribuidorEstoqueVenda.js`, `xmlBuilder.js`, `electron-janelas-modulo.js`, `frontend/shared/js/core.js`, testes F12/PDV/janela citados, `docs/F12_QUICK_START.md`.

---

## 13. Pendências

- PO definir escopo do F12 na Gráfica: global da empresa, por terminal ou por caixa (CDS Sistemas usa caixa).
- PO definir mapa oficial entre ledgers Gráfica e pares fiscal/gerencial do contrato.
- PO autorizar persistência servidor (hoje inexistente).
- Identificar unidade/caixa reais (hoje placeholder no layout).
- F12-02 **não** iniciar sem aprovação.

---

## 14. Conclusão

O ambiente local **não** abre o PDV em janela independente: o menu navega para `/pdv` na mesma `BrowserWindow`, e popups estão negados. O F12 é boolean React volátil, só visual, invisível ao backend e ignorado pela venda. ERP e PDV **não** compartilham estado React entre janelas porque a segunda janela não existe; mesmo na mesma janela, o PDV operacional não consome o F12.

A arquitetura mínima segura é: **janela PDV allowlisted** + **estado F12 no servidor** + **backend como único juiz do modo na venda**. `localStorage` não atende.

**Veredito da entrega F12-01: APROVADO.**  
**Próxima sprint F12-02: não iniciada.**
