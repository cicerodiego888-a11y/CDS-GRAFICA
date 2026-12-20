# F12-CDS-01 — Auditoria geral do F12 no CDS Sistemas

**Produto auditado:** CDS Sistemas  
**Caminho:** `C:\Users\User\Desktop\CDS SISTMAS`  
**Destino da referência:** CDS Gráfica  
**Tipo:** auditoria documental e técnica, somente leitura  
**Data:** 2026-12-19  
**Implementação:** nenhuma. Código, banco, migrations, bootstrap e configurações do CDS Sistemas não foram alterados. Testes não foram executados. SEFAZ não foi chamada.

A regra conferida é a informada nesta sprint:

- F12 ON: visão somente fiscal. Saldos, vendas, consultas, indicadores, relatórios, alertas e movimentações respeitam a visão fiscal. Informação gerencial não é exposta.
- F12 OFF: operação completa. Fiscal e gerencial ficam disponíveis, respeitando suas classificações.
- F12 não classifica produtos, pagamentos ou vendas. Ele alterna a visão operacional.

## Classificação

| Marca | Uso |
|-------|-----|
| CONFORME | O código aplica a regra conferida. |
| PARCIAL | Parte da regra está aplicada; outra parte não. |
| DIVERGENTE | O código comprovado contradiz a regra conferida. |
| AUSENTE | Não há proteção identificável. |
| NÃO COMPROVADO | O código lido não permite afirmar o comportamento. |

---

## A. Arquitetura geral do F12

O F12 do CDS Sistemas tem três camadas distintas.

1. **Política e persistência do estado.** `F12PolicyService`, `f12ModeloControle`, rotas `/api/f12` e a migração `migracaoF12Policy`. O estado fica em `configuracoes` (`f12_controle`, `f12_escopo_admin`, `f12_politica`, `f12_global_ativo`) e em `caixas.f12_ativo`.
2. **Apresentação.** O frontend espelha um estado em `localStorage.pdv_modo_fiscal_ativo` e usa esse espelho para textos, colunas e parâmetros de consulta.
3. **Filtro de dados.** Só algumas APIs consultam o F12 no servidor. Várias outras aceitam `modo_fiscal` enviado pelo cliente, ou não aplicam filtro.

O modelo oficial de controle é:

| Controle | Escopo | Estado efetivo | Quem altera pela tecla |
|----------|--------|----------------|------------------------|
| OPERADOR | nulo | `caixas.f12_ativo` do caixa | Operador do PDV no caixa do terminal; SUPER_ADMIN sempre |
| ADMINISTRADOR | TODOS | `f12_global_ativo` | Tecla bloqueada para ADMIN; SUPER_ADMIN altera o global |
| ADMINISTRADOR | INDIVIDUAL | `caixas.f12_ativo` | Tecla bloqueada para ADMIN; ADMIN usa a tela administrativa |

Compatibilidade legada: `POR_CAIXA` ↔ OPERADOR; `GLOBAL` ↔ ADMINISTRADOR + TODOS; `MODO_ADMIN` ↔ ADMINISTRADOR + INDIVIDUAL.

`resolverEstadoEfetivoF12` aplica essa matriz. `resolveF12Estado` devolve só o booleano efetivo do caixa. `obterEstadoGlobal` lê apenas `f12_global_ativo`, sem olhar controle nem caixa.

Há ainda um mecanismo legado: `configuracoes.modo_dashboard_fiscal`. A migração copia esse valor para `f12_global_ativo` uma vez. Depois disso, o PDV oficial ignora o legado. O ERP ainda grava `modo_dashboard_fiscal` ao alternar o estado global. O faturamento, quando a query omite `modo_fiscal`, lê `modo_dashboard_fiscal`, não `f12_global_ativo`.

---

## B. Funcionamento funcional ON/OFF

O comportamento não é uniforme.

**Onde a visão ON fica fiscal no backend, se o estado global estiver ON**

- Dashboard `/api/dashboard/resumo` e `/api/dashboard/margem-bruta/resumo`.
- Listagem, detalhe, detalhes, relatórios e relatório fiscal de `/api/vendas`.
- Consulta e registro de pagamento não fiscal em `/api/vendas/:id/pagamento-nao-fiscal`, com exceção da venda mista ainda com saldo B.

**Onde a visão depende do parâmetro do cliente**

- Produtos, busca, estoque baixo, vencimentos, relatório de estoque e ajuste por quantidade.
- Relatórios financeiros de resumo, receber e fluxo.
- Central de faturamento, se a query enviar `modo_fiscal`.
- Search MIB e Monitoring, pelo parâmetro recebido.

**Onde a interface esconde e a API devolve o dado completo**

- PDV pede catálogo e busca com `modo_fiscal=0` em qualquer modo. O rótulo de estoque no F12 ON mostra só o saldo fiscal, mas o JSON recebido contém saldo gerencial.
- Monitoring calcula escopos `nao_fiscal` no backend e a tela oculta widgets com `data-mon-nao-fiscal`.

**F12 OFF**

Nas rotas de vendas e dashboard, o estado global OFF devolve a operação completa, inclusive campos gerenciais. Nas rotas que confiam no cliente, OFF só ocorre se o cliente enviar `modo_fiscal` diferente de `1`.

**F12 e classificação**

O F12 não grava classificação de produto. No PDV, porém, o estado local decide o fluxo da venda: F12 ativo chama emissão fiscal; F12 inativo finaliza sem esse fluxo. Isso é comportamento de operação, separado da visão. A criação da venda no backend lê `emitir_fiscal` do corpo, não o estado F12.

---

## C. Fonte oficial do estado

Não há uma única fonte oficial em todos os módulos.

| Módulo | Fonte usada no código | Marca |
|--------|----------------------|-------|
| API `/api/f12/contexto/:caixaId` e `/estado/:caixaId` | `resolverContextoF12`: controle + escopo + global ou caixa | CONFORME para a política |
| PDV, inicialização e sincronização | `F12PolicyResolver.resolveF12Estado(caixaId)` → contexto efetivo | CONFORME |
| ERP, inicialização e sincronização | `GET /api/f12/estado-global`, que lê só `f12_global_ativo` | PARCIAL |
| Tecla F12 no ERP | Lê e grava o estado global, depois também `PUT /api/configuracoes/modo_dashboard_fiscal` | PARCIAL |
| Dashboard e vendas | `F12PolicyService.obterEstadoGlobal()`, só `f12_global_ativo` | PARCIAL |
| Produtos, financeiro, caixa, search | `req.query` / `req.body.modo_fiscal` | DIVERGENTE |
| Faturamento sem query | `modo_dashboard_fiscal` | DIVERGENTE |
| Monitoring | `query.modo_fiscal` entra no contexto; as consultas lidas não usam esse campo para omitir escopo gerencial | DIVERGENTE |
| Apresentação geral | `localStorage.pdv_modo_fiscal_ativo`, salvo no PDV quando `window.__cdsF12EstadoEfetivo` já foi confirmado | PARCIAL |

Quando o controle é `ADMINISTRADOR` + `TODOS`, o estado efetivo coincide com `f12_global_ativo`. Nesse modelo, dashboard e vendas acompanham o mesmo interruptor do ERP.

Quando o controle é `OPERADOR` ou `ADMINISTRADOR` + `INDIVIDUAL`, o estado efetivo do PDV é `caixas.f12_ativo`. Dashboard e vendas continuam lendo só o global. O código permite que o caixa esteja OFF e a API de vendas responda como ON, ou o inverso. Isso é DIVERGENTE em relação a uma fonte oficial única.

`GET /api/f12/estado-global` devolve o flag bruto. Não devolve o estado efetivo do modelo.

---

## D. Matriz de conformidade por módulo

| # | Área | ON comprovado | OFF comprovado | Marca |
|---|------|---------------|----------------|-------|
| 1 | Dashboard principal | `/resumo` e margem leem o F12 global, ignoram `modo_fiscal` da query, omitem totais gerenciais e respondem 503 se o estado não puder ser lido. Releem o estado ao final e respondem 409 se mudou. | Global OFF devolve fiscal, não fiscal e totais. | PARCIAL — autoridade é o global, não o estado efetivo do caixa |
| 2 | Produtos e cadastro | Listagem e detalhe usam `req.query.modo_fiscal`. Com parâmetro `1`, `estoque_exibido` vira saldo fiscal, mas a resposta ainda inclui `saldo_nao_fiscal`, `estoque_atual` e `reservado_nao_fiscal`. | Parâmetro diferente de `1` devolve os dois saldos. | DIVERGENTE |
| 3 | Consulta de produtos | Busca operacional, consulta PDV e MIB usam o parâmetro do cliente. O PDV envia `modo_fiscal=0` sempre. O filtro SQL de catálogo por modo fiscal é vazio: produto não fiscal continua pesquisável. | Mesma consulta completa. | DIVERGENTE para ocultação gerencial; o catálogo completo no PDV é o comportamento atual, não uma visão só fiscal |
| 4 | Estoque fiscal e gerencial | A UI do PDV mostra só saldo fiscal quando o estado local está ON. A API de produtos, com o parâmetro que o PDV envia, devolve os dois saldos. | UI mostra F, NF e total. | PARCIAL na UI; DIVERGENTE na API |
| 5 | Ajustes de estoque | `POST` de ajuste não lê F12. Se vier só `quantidade` e `modo_fiscal` do body for `1`, o ajuste cai no saldo fiscal; senão, no não fiscal. `tipo_saldo` explícito prevalece. | Sem `modo_fiscal=1`, quantidade sem tipo ajusta o saldo não fiscal. | DIVERGENTE |
| 6 | Histórico de estoque | `GET /api/produtos/:id/historico-estoque` faz `SELECT *` de `produtos_ajustes_estoque` e devolve as linhas sem filtro F12. | Mesma resposta. | AUSENTE |
| 7 | Alertas de estoque baixo | `/estoque/baixo` e `/vencimentos/alertas` usam o parâmetro do cliente. Com `1`, o SQL compara `saldo_fiscal` e filtra `item_fiscal`. A resposta passa por `normalizarProdutoResposta` e ainda leva saldo não fiscal. O dashboard, no global ON, usa saldo fiscal e omite `saldo_nao_fiscal` no alerta. | Parâmetro `0` usa `estoque_atual`. | PARCIAL no dashboard; DIVERGENTE nas rotas de produtos |
| 8 | PDV | Estado local vem do contexto do caixa. Rótulo de estoque no ON mostra só fiscal. Catálogo e busca pedem dados completos. Validação local de quantidade usa saldo fiscal + não fiscal mesmo com F12 ON. Identificação por código, no frontend, descarta produto `item_fiscal = 0` se o F12 local estiver ON. Finalização com F12 local ON segue o fluxo fiscal. | Operação completa na UI. | PARCIAL |
| 9 | Histórico de vendas | `GET /api/vendas` lê o global. ON mantém venda fiscal e mista, troca o total pela parcela fiscal e remove campos gerenciais. Query `modo_fiscal` não entra nessa decisão. | Global OFF devolve a venda completa. | PARCIAL — conforme se o global for a visão desejada; não segue o caixa |
| 10 | Detalhes da venda | ON devolve 404 para venda não fiscal, sanitiza venda mista, itens e pagamentos fiscais. Falha de leitura do global responde 503. | OFF devolve itens e pagamentos completos. | PARCIAL pelo mesmo motivo do global |
| 11 | Vendas mistas | ON mostra a mista com total, itens e pagamentos fiscais. O pagamento B continua permitido se a venda estiver `aguardando_nao_fiscal` ou ainda tiver saldo não fiscal. | OFF mostra as duas parcelas. | PARCIAL — a visão fiscal da mista existe; o recebimento B permanece acessível com F12 global ON |
| 12 | Financeiro | Listagens e `/financeiro/dashboard` não leem F12 nem `modo_fiscal`. Relatórios de resumo e fluxo leem o parâmetro do cliente e, mesmo com `1`, ainda devolvem `recebimentos_venda.nao_fiscal` ou `entradas_venda.nao_fiscal`. | Sem o parâmetro, a visão é a completa, porque o padrão do relatório é o valor não reconhecido como fiscal. | DIVERGENTE |
| 13 | Contas a receber | `/financeiro/receber`, `/contas-receber` e `/api/contas-receber` não filtram por F12. O relatório `/relatorios/receber` filtra pelo parâmetro do cliente e ainda devolve `valor_nao_fiscal` e `valor_total`. O dashboard omite o bloco de contas a receber quando o global está ON. | Listagens completas. | PARCIAL no dashboard; DIVERGENTE nas listagens e no relatório |
| 14 | Contas a pagar | `/financeiro/pagar`, `/contas-pagar` e `/relatorios/pagar` não leem F12. O dashboard omite o bloco de contas a pagar quando o global está ON. | Listagens completas. | PARCIAL no dashboard; AUSENTE nas demais rotas |
| 15 | Fluxo de caixa | Relatório de fluxo financeiro usa o parâmetro do cliente para o campo `entradas`, mas devolve também as entradas não fiscais. Movimentos de `financeiro` entram inteiros. | Completo. | DIVERGENTE |
| 16 | Movimentações de caixa | `GET /api/caixa/movimentacoes/:caixa_id` devolve as movimentações da sessão sem filtro F12. `GET /api/caixa/por-data` lê `modo_fiscal`, padrão `0`, e repassa a `calcularResumoCaixa`. `FechamentoCaixaResumoService` não lê `modo_fiscal` e consolida fiscal e não fiscal. | Mesma consolidação completa. O padrão da query já é `0`. | DIVERGENTE |
| 17 | Relatórios comerciais | Relatórios de vendas leem o global e ignoram o parâmetro do cliente. | Global OFF mantém a visão comercial. | PARCIAL pelo uso do global |
| 18 | Relatórios fiscais | `/api/vendas/relatorio/fiscal` lê o global. Com global ON, força tipo A e remove campos não fiscais da resposta. | Global OFF respeita o tipo pedido e mantém a parcela não fiscal. | PARCIAL pelo uso do global |
| 19 | Relatórios de estoque | `/api/produtos/relatorio-estoque` usa o parâmetro do cliente. Mesmo com `1`, a resposta inclui `saldo_nao_fiscal`, `estoque_atual` e `reservado_nao_fiscal`. A UI pede o parâmetro a partir do `localStorage`. | Completo. | DIVERGENTE |
| 20 | Monitoramento e indicadores | Backend monta indicadores fiscais e não fiscais. `modoFiscalUi` é gravado no contexto e não foi encontrado em filtro de provider. | A tela mostra os dois escopos se `shouldShowNaoFiscal()` for verdadeiro. | DIVERGENTE |
| 21 | Widgets e alertas | A UI de monitoring oculta itens `scope === 'nao_fiscal'` e elementos `data-mon-nao-fiscal`. A API `/api/monitoring/summary` continua podendo devolver esses itens. Alertas de produto no dashboard seguem o global. | Widgets gerenciais reaparecem na UI. | PARCIAL — ocultação de interface |
| 22 | Exportações e consultas auxiliares | Relatório de estoque, histórico de estoque, busca por código `SELECT *`, recuperação de vendas interrompidas e preparação de NF-e de devolução não aplicam a visão F12 no código atual. A recuperação seleciona `valor_fiscal` e `valor_nao_fiscal`. | Consultas completas. | AUSENTE ou DIVERGENTE |
| 23 | APIs dessas áreas | Ver seção E. | | PARCIAL no conjunto |

Cadastro de produto: a listagem com `modo_fiscal=1` não remove o produto não fiscal. `filtroSqlModoFiscalProduto` devolve string vazia. A visão ON de produtos, quando o parâmetro chega, altera o saldo exibido e não a presença do item.

---

## E. Auditoria das APIs

### E.1 API de estado

Todas as rotas abaixo exigem token (`app.use('/api/f12', verificarToken, f12Routes)`).

| Rota | Autoridade | Observação | Marca |
|------|------------|------------|-------|
| `GET /contexto/:caixaId` | Backend, contexto efetivo | Falha de banco responde erro; não inventa estado | CONFORME |
| `GET /estado/:caixaId` | Mesmo contexto | Compatibilidade | CONFORME |
| `GET /politica`, `GET /info` | Modelo persistido | Qualquer autenticado lê | PARCIAL |
| `GET /estado-global` | Só `f12_global_ativo` | Não é o estado efetivo do caixa | PARCIAL |
| `GET /caixas` | Lista `f12_ativo` de todos os caixas | Só `verificarToken`; sem `exigirAdmin` | PARCIAL |
| `PUT /caixas/:id/alternar` | `executarToggleF12` + `autorizarToggleF12` | Permissão decidida no backend | CONFORME |
| `PUT /caixas/:id/estado` | `autorizarDefinirEstadoCaixa` | OPERADOR pode definir o caixa permitido; ADMIN só em INDIVIDUAL, salvo SUPER_ADMIN | CONFORME |
| `PUT /estado-global` | `verificarToken` + `exigirAdmin` + `autorizarDefinirEstadoGlobal` | | CONFORME |
| `PUT /controle` e `PUT /politica` | `exigirAdmin` | | CONFORME |

### E.2 APIs de consulta

| API | Lê F12 no servidor | Aceita parâmetro do cliente | Falha de estado bloqueia | Marca |
|-----|--------------------|-----------------------------|---------------------------|-------|
| `GET /api/dashboard/resumo` | Sim, global | Ignora `modo_fiscal` | 503; mudança durante a consulta: 409 | PARCIAL |
| `GET /api/dashboard/margem-bruta/resumo` | Sim, global | Ignora o parâmetro | 503 e 409 | PARCIAL |
| `GET /api/vendas` e detalhes | Sim, global | Testes enviam `modo_fiscal=0`; a rota não usa esse query para decidir | 503 | PARCIAL |
| `GET /api/vendas/relatorio/*` | Sim, global | Ignora o parâmetro nas rotas lidas | 503 | PARCIAL |
| `GET /api/vendas/recuperacao/interrompidas` | Não | Não | Não | AUSENTE |
| `GET /api/vendas/:id/nfe-devolucao/preparar` | Não | Não | Não | AUSENTE |
| `GET /api/produtos` e demais leituras de produto | Não | Sim | Não | DIVERGENTE |
| `GET /api/produtos/codigo/:codigo` | Não | Não | Não | AUSENTE — `SELECT *` |
| `GET /api/produtos/:id/historico-estoque` | Não | Não | Não | AUSENTE |
| `POST` ajuste de estoque | Não | `body.modo_fiscal` escolhe o saldo quando não há `tipo_saldo` | Não | DIVERGENTE |
| `GET /api/financeiro/relatorios/resumo\|receber\|fluxo` | Não | Sim | Não | DIVERGENTE |
| `GET /api/financeiro/receber\|pagar\|dashboard` | Não | Não | Não | AUSENTE |
| `GET /api/caixa/por-data` | Não | Sim, padrão `0`; o serviço de resumo não usa o valor | Não | DIVERGENTE |
| `GET /api/caixa/movimentacoes/:caixa_id` | Não | Não | Não | AUSENTE |
| `GET /api/faturamento/vendas-faturadas` | Só se a query omitir o parâmetro; aí lê `modo_dashboard_fiscal` | Sim, e o parâmetro prevalece | Falha de leitura vira OFF | DIVERGENTE |
| `POST /api/search` | Não | `body.modo_fiscal` | Não | DIVERGENTE |
| `GET /api/monitoring/summary` | Não | Query lida para `modoFiscalUi` | Não | DIVERGENTE |

### E.3 Perguntas de segurança

**O backend é a autoridade do estado F12?**  
Na alteração do estado, sim: toggle, estado de caixa, estado global e controle passam pelas funções de autorização. Na visão dos dados, só dashboard e vendas consultam o F12 no servidor, e consultam o global. CONFORME na mutação da política. PARCIAL ou DIVERGENTE na visão.

**Parâmetro do frontend altera a visão?**  
Sim, nas APIs que leem `modo_fiscal`. Comprovado em produtos, financeiro, faturamento, search e caixa/por-data.

**`modo_fiscal=0` obtém dado gerencial com F12 ON?**  
Em vendas e dashboard, não: essas rotas não usam o parâmetro e aplicam o global. Em produtos, sim: a rota usa o query e, mesmo com `modo_fiscal=1`, ainda devolve campos gerenciais. No PDV, a própria tela pede `modo_fiscal=0`.

**`modo_fiscal=1` restringe a visão com F12 OFF?**  
Em vendas e dashboard, não, porque o query é ignorado. Em produtos e relatórios financeiros, sim: o cliente consegue pedir a visão fiscal mesmo que o estado oficial esteja OFF. Isso restringe a apresentação daquele cliente; não altera o estado persistido.

**Falha ao consultar o estado bloqueia?**  
Dashboard e vendas: sim, 503, antes de devolver os dados. Produtos, financeiro, caixa, monitoring e faturamento: não há essa confirmação. No PDV, se o contexto não volta, a sincronização não troca o estado; o valor já espelhado em memória ou `localStorage` continua sendo o que `modoFiscalAtivoSistema` usa, até existir `__cdsF12EstadoEfetivo`. Se a confirmação inicial falha, `carregarModoFiscalInicial` registra o aviso e retorna sem gravar um estado novo.

**Cache e localStorage**  
`F12PolicyResolver` guarda contexto em memória para a UI. `_fallbackParaLocalStorage` lê a chave e devolve `null`, não o booleano. Isso é apresentação, não autoridade da API de política. As APIs de produto e financeiro não consultam esse cache; elas obedecem o parâmetro que a UI monta a partir do `localStorage`. `modoFiscalQueryParam` cai no `localStorage` se `modoFiscalAtivoSistema` não existir.

**Mudança de estado durante a consulta**  
Dashboard relê o global e responde 409 se mudou. Vendas lê o global uma vez no início e não relê antes de responder. Resultado misturado em vendas: NÃO COMPROVADO em execução; a ausência da releitura está comprovada.

**Listagem, detalhe, relatório e exportação usam a mesma regra?**  
Não. Vendas e dashboard usam o global. Produtos usam o parâmetro. Financeiro operacional não filtra. Caixa não filtra. Relatório de estoque devolve campos gerenciais mesmo com o parâmetro fiscal.

**SQL devolve coluna gerencial escondida só na interface?**  
Sim. Exemplos: resposta de produto com `saldo_nao_fiscal`; monitoring com escopo `nao_fiscal`; PDV com catálogo `modo_fiscal=0`; relatório financeiro que ainda inclui o total não fiscal.

**Logs e mensagens**  
Falha de F12 em vendas é registrada com `console.error` e a resposta ao cliente é a mensagem genérica de indisponibilidade. Não foi encontrada, nessas rotas, devolução do payload gerencial junto com o 503. `GET /api/f12/caixas` devolve o estado F12 de todos os caixas a qualquer usuário autenticado. Auditoria de alteração F12 grava ação e novo estado, não o conteúdo gerencial das consultas.

---

## F. Auditoria das consultas SQL

| Consulta | Filtro F12 | Colunas gerenciais | Marca |
|----------|------------|--------------------|-------|
| Dashboard resumo de vendas | Expressões e `AND valor fiscal > 0` quando o global está ON | Resposta omite splits gerenciais no ON | CONFORME para o global |
| Dashboard estoque baixo | `saldo_fiscal` e `item_fiscal = 1` no ON; SQL ainda seleciona `saldo_nao_fiscal` | Resposta omite `saldo_nao_fiscal` no ON | CONFORME na resposta |
| Dashboard contas a receber/pagar | SQL soma o financeiro sem recorte fiscal | Bloco omitido da resposta no ON | PARCIAL |
| Vendas listagem | Conta itens com `quantidade_fiscal > 0` no ON; filtro da venda não fiscal ocorre depois, em memória | SQL ainda lê `valor_nao_fiscal`; a resposta ON remove o campo | CONFORME na resposta |
| Vendas detalhe | Itens e pagamentos filtrados na resposta | SQL lê a venda completa | CONFORME na resposta |
| Relatórios de vendas | SQL fiscal quando o global está ON | Relatório de mais vendidos no ON ainda projeta quantidade e total fiscais, sem a coluna não fiscal | CONFORME na resposta |
| Produtos listagem/detalhe | Nenhum filtro de F12; query do cliente só muda `estoque_exibido` | `p.*` e normalização mantêm saldos gerenciais | DIVERGENTE |
| Relatório de estoque | Query do cliente só muda `estoque_exibido` | SQL seleciona `saldo_nao_fiscal`; resposta inclui o campo | DIVERGENTE |
| Estoque baixo e vencimentos | Query do cliente altera a expressão de saldo | Resposta normalizada ainda contém saldo não fiscal | DIVERGENTE |
| Histórico de ajustes | `SELECT *` | Inclui saldos anteriores e posteriores | AUSENTE |
| Financeiro receber/fluxo | `modo_fiscal` do cliente restringe recebimentos de venda | Resposta ainda pode incluir o mapa não fiscal | DIVERGENTE |
| Financeiro listagens | Sem filtro | Valores completos | AUSENTE |
| Caixa resumo | Parâmetro recebido e não aplicado pelo serviço | Consolidação inclui `nao_fiscal` | DIVERGENTE |
| Faturamento | Com modo fiscal verdadeiro, exige `nfe_notas` | Critério é existência de NF-e, não o estado global | PARCIAL |
| Monitoring financeiro | Providers agregam `valor_fiscal` e `valor_nao_fiscal` | Os dois escopos saem na API | DIVERGENTE |
| Busca MIB / operacional | `modoFiscal` entra na chave de cache; `_filtroFiscal` devolve string vazia | Catálogo não some; saldo da resposta depende da normalização do parâmetro | DIVERGENTE |

`reportFiscalHelpers.js` é o ponto reutilizável de SQL fiscal: valor da venda, valor do item, quantidade e filtro de itens. Dashboard e relatórios de vendas usam esses helpers depois de resolver o global. Produtos e financeiro não passam por essa resolução.

---

## G. Auditoria de permissões

| Ação | Regra no código | Marca |
|------|-----------------|-------|
| Tecla F12 | Backend calcula `podeAlterar`. SUPER_ADMIN sempre. OPERADOR: caixa permitido. ADMINISTRADOR: tecla negada, salvo SUPER_ADMIN. | CONFORME |
| ADMIN versus SUPER_ADMIN | `isAdmin` não libera a tecla no controle ADMINISTRADOR. | CONFORME |
| Estado global | ADMIN só em ADMINISTRADOR + TODOS; SUPER_ADMIN sempre. Rota também usa `exigirAdmin`. | CONFORME |
| Estado de caixa pela API administrativa | SUPER_ADMIN sempre. OPERADOR no caixa permitido. ADMIN em ADMINISTRADOR + INDIVIDUAL. Global TODOS recusa estado por caixa. | CONFORME |
| Alterar modelo de controle | `exigirAdmin`. | CONFORME |
| Ler contexto e estado | Qualquer usuário autenticado. | PARCIAL |
| Listar F12 de todos os caixas | Qualquer usuário autenticado em `GET /api/f12/caixas`. | PARCIAL |
| `PUT /api/configuracoes/:chave` | Depois das chaves com guarda específica, a rota grava qualquer chave, inclusive `f12_global_ativo`, `f12_controle` e `modo_dashboard_fiscal`, sem a matriz F12. A rota exige token, não a autorização de `f12ModeloControle`. | DIVERGENTE |
| Frontend | `alternarModoFiscalComPolitica` usa `contexto.podeAlterar` e não concede perfil localmente. Se o contexto falha, `podeAlterar` fica falso. | CONFORME |

A tecla F12 no ERP não passa por `alternarModoFiscalComPolitica`. Ela chama `definirEstadoGlobal`. Operador comum recebe recusa do backend nesse PUT, porque a rota exige admin e a autorização exige o modelo TODOS ou SUPER_ADMIN.

---

## H. Matriz de testes existentes

Nenhum teste foi executado nesta sprint. A tabela registra o que cada arquivo declara.

| Arquivo | Cenário | Área | ON | OFF | Tipo |
|---------|---------|------|----|-----|------|
| `tests/f12-policy.test.js` | Política, global, caixa, toggle, permissão | Controle | Estado global ou do caixa conforme política | Idem | Backend com banco mock/real do serviço |
| `tests/f12-modelo-controle.test.js` | Mapeamento legado, estado efetivo, migração | Controle | OPERADOR usa caixa; TODOS usa global | Idem | Backend + leitura de fonte |
| `tests/f12-permissoes.test.js` | Matriz SUPER_ADMIN, ADMIN, OPERADOR | Permissões | Toggle conforme controle | Idem | Unidade + leitura de fonte |
| `tests/f12-api.test.js` | Rotas `/api/f12` | API de estado | Leitura e alteração | Idem | HTTP; depende do servidor e de tokens de teste |
| `tests/f12-caixa-identificacao.test.js` | Terminal → caixa, nunca terminal como caixa | PDV | Consulta o caixa resolvido | Idem | Frontend isolado + leitura de fonte |
| `tests/f12-fonte-estado-pdv.test.js` | PDV ignora legado; ERP pode usar legado | Fonte do PDV | F12 prevalece | F12 prevalece | Unidade frontend |
| `tests/f12-isolamento-erp.test.js` | ERP não resolve caixa; admin usa endpoints oficiais | ERP | Tecla ERP sem caixa | Idem | Leitura de fonte |
| `tests/f12-roteamento-modulo.test.js` | Afirma que o ERP alterna só o modo visual legado e não chama `F12PolicyResolver` | ERP | Inverte storage local | Idem | Leitura de fonte. O `core.js` atual, em `alternarModoFiscalLegadoSessao`, chama `F12PolicyResolver.definirEstadoGlobal`. O teste e o código atual não descrevem o mesmo fluxo. |
| `tests/dashboard/f12-isolation.test.js` | Resumo e margem seguem o global e ignoram query | Dashboard | Visão fiscal; 503; 409 | Visão completa mesmo com query `1` | Integração HTTP + SQLite |
| `tests/vendas/f12-vendas-isolamento.test.js` | Lista, detalhe, relatórios, pagamento B, 503 | Vendas | Filtra e sanitiza; query `0` não abre a visão | Completo | Integração HTTP + SQLite |
| `tests/produtos/f12-produtos-estoque.test.js` | Espera que produtos ignorem `modo_fiscal=0`, omitam saldo gerencial e leiam F12 global | Produtos | Payload fiscal opaco | Dois saldos | Integração HTTP com mock de `F12PolicyService`. O `produtos.js` atual não importa `F12PolicyService` e não contém `req.f12GlobalAtivo`. |
| `tests/pdv/estoque-busca-f12-duplo-saldo.test.js` | PDV pede `modo_fiscal=0`; rótulo ON só mostra fiscal; validação usa F+NF | PDV | Exibição fiscal; venda ainda usa os dois saldos | Completo | Leitura de fonte |
| `tests/pdv/f12-exibicao-somente-a.test.js` | MIP continua achando produto B com modo fiscal | PDV / identificação backend | Produto B encontrado | Produto B encontrado | Unidade backend |
| `tests/pdv/f12-hotfix-02c-validacao-opaca.test.js` | Espera validação opaca e `req.f12GlobalAtivo` em `produtos.js` | PDV | Não expor quantidade gerencial | Bloqueio local | Leitura de fonte + função extraída. `validarDisponibilidadePdvBackend` e `req.f12GlobalAtivo` não estão no `pdv.js` / `produtos.js` atuais. |
| `tests/pdv/f12-transferencia-nao-fiscal-fiscal.test.js` | Transferência NF → fiscal conforme F12 e configuração | PDV / estoque | Pergunta transferência se a config estiver ativa | Não pergunta | Unidade do fluxo de transferência |
| `tests/faturamento/f12-runtime-isolado.test.js` | Leitura do modo operacional | Faturamento | Flag verdadeira | Flag falsa | Unidade. O serviço lê `modo_dashboard_fiscal`. |
| `tests/faturamento/f12-nfe-devolucao-venda-isolamento.test.js` | Espera middleware `exigirEstadoGlobalF12` nas rotas de devolução | NF-e devolução | Sanitiza | Completo | Unidade + leitura de fonte. A rota atual `GET /:id/nfe-devolucao/preparar` chama o serviço sem esse middleware. |

Há ainda testes de produto e estoque que citam F12 sem serem a suíte principal: `tests/estoque/sprint9-saldo-pdv-consistencia.test.js`, `tests/estoque/sprint11-pdv-disponibilidade-fxnf.test.js`, `tests/produtos/gestao-estoque-duplo-cadastro-erp.test.js`, `tests/produtos/lista-estoque-ux.test.js`, `tests/produtos/sprint71-otimizacao-lista.test.js`, `tests/fiscal/fechamento-fiscal-dia-menu-desativado.test.js`, `tests/electron/release-composition.test.js`.

---

## I. Divergências encontradas

### I.1 Visão de produtos não é decidida pelo F12 do servidor

- Arquivo: `backend/rotas/produtos.js`
- Funções: `isModoFiscalQuery`, `normalizarProdutoResposta`, `GET /`, `GET /:id`, `GET /busca-operacional`, `GET /consulta-pdv/buscar`, `GET /relatorio-estoque`, `GET /estoque/baixo`, `GET /vencimentos/alertas`
- Consulta: listagem `SELECT p.*`; relatório seleciona `p.saldo_nao_fiscal`
- Comportamento: a visão depende de `req.query.modo_fiscal`. Com o parâmetro fiscal, a resposta continua contendo `saldo_nao_fiscal`, `estoque_atual` e `reservado_nao_fiscal`.
- Marca: DIVERGENTE

### I.2 PDV pede a visão completa em qualquer modo

- Arquivo: `frontend/pdv/js/pdv.js`, `frontend/shared/js/pdvBuscaProduto.js`
- Funções: `urlProdutosPdv`, busca F1, `consulta-pdv/buscar`, `busca-operacional`
- Comportamento: as URLs fixam `modo_fiscal=0`. `pdvRotuloEstoque` esconde o saldo não fiscal na tela quando o F12 local está ON. O JSON já chegou com os dois saldos.
- Marca: DIVERGENTE para a regra de não expor informação gerencial; a ocultação é de interface

### I.3 Dashboard e vendas usam o global, não o estado efetivo do caixa

- Arquivos: `backend/rotas/dashboard.js` (`obterEstadoF12Global`), `backend/rotas/vendas.js` (`obterModoFiscalGlobal`)
- Função de origem: `F12PolicyService.obterEstadoGlobal`
- Comportamento: a consulta não chama `resolverContextoF12` e não recebe caixa. No controle por caixa, o PDV e essas APIs podem divergir.
- Marca: DIVERGENTE em relação à fonte efetiva do PDV; CONFORME apenas quando o modelo é global

### I.4 ERP sincroniza pelo estado global

- Arquivo: `frontend/shared/js/core.js`
- Funções: `carregarModoFiscalInicial`, `sincronizarEstadoF12Global`, `alternarModoFiscalLegadoSessao`
- Comportamento: o ERP lê e grava `f12_global_ativo`. Não lê o contexto do caixa. Depois de alternar, também grava `modo_dashboard_fiscal`.
- Marca: PARCIAL

### I.5 Faturamento aceita o parâmetro e, sem ele, lê o flag legado

- Arquivo: `backend/services/faturamento/FaturamentoService.js`
- Funções: `listarVendasFaturadas`, `modoOperacionalFiscalAtivo`
- Consulta: com modo fiscal, `EXISTS nfe_notas`
- Comportamento: `query.modo_fiscal` prevalece. Se omitido, lê `modo_dashboard_fiscal`. Falha de leitura devolve OFF.
- Marca: DIVERGENTE

### I.6 Financeiro operacional sem visão F12; relatórios confiam no cliente e ainda expõem não fiscal

- Arquivo: `backend/rotas/financeiro.js`
- Rotas: `/receber`, `/pagar`, `/dashboard`, `/relatorios/resumo`, `/relatorios/receber`, `/relatorios/fluxo`, `/relatorios/pagar`
- Comportamento: listagens não filtram. Relatórios usam `req.query.modo_fiscal`. Resumo e fluxo, mesmo em modo fiscal, devolvem os totais não fiscais de venda.
- Marca: DIVERGENTE

### I.7 Caixa não aplica a visão F12

- Arquivos: `backend/rotas/caixa.js`, `backend/services/caixa/FechamentoCaixaResumoService.js`
- Rota: `GET /por-data`, `GET /movimentacoes/:caixa_id`, `GET /fechamento/:caixa_id`
- Comportamento: `modo_fiscal` é lido em `/por-data` e repassado. O serviço de resumo não usa `options.modo_fiscal`. A consolidação inclui valores não fiscais. Movimentações saem sem filtro.
- Marca: DIVERGENTE

### I.8 Monitoring oculta na interface

- Arquivos: `backend/monitoring/MonitoringContext.js`, providers de monitoring, `frontend/erp/js/cds-monitoring-engine.js`
- Comportamento: a API monta escopo não fiscal. A tela remove widgets quando `shouldShowNaoFiscal()` é falso. Esse helper lê o contexto de rótulos, alimentado pelo modo local.
- Marca: DIVERGENTE

### I.9 Ajuste de estoque aceita `modo_fiscal` do corpo

- Arquivo: `backend/rotas/produtos.js`, `executarAjusteEstoque`
- Comportamento: sem `tipo_saldo`, `modo_fiscal` do body decide se a quantidade ajusta saldo fiscal ou não fiscal. O F12 persistido não é consultado.
- Marca: DIVERGENTE

### I.10 Configuração genérica pode gravar chaves F12

- Arquivo: `backend/rotas/configuracoes.js`, `PUT /:chave`
- Comportamento: chaves F12 não estão na lista de guardas específicas. A gravação genérica não chama `autorizarDefinirEstadoGlobal` nem `autorizarDefinirModeloControle`.
- Marca: DIVERGENTE

### I.11 Consultas auxiliares sem filtro

- `GET /api/produtos/codigo/:codigo`: `SELECT *`, sem F12.
- `GET /api/produtos/:id/historico-estoque`: `SELECT *`, sem F12.
- `GET /api/vendas/recuperacao/interrompidas`: seleciona `valor_nao_fiscal`, sem F12.
- `GET /api/vendas/:id/nfe-devolucao/preparar`: não confirma F12.
- Marca: AUSENTE

### I.12 Testes de produtos, PDV opaco, devolução e roteamento ERP não batem com o código atual

- Os testes existem e descrevem uma proteção mais estrita.
- O código atual de produtos, PDV e devolução não contém os símbolos que esses testes procuram.
- Marca: DIVERGENTE entre teste e código. Não foi executado; a divergência é de leitura de fonte.

### I.13 PDV ON ainda opera com saldo gerencial

- Arquivo: `frontend/pdv/js/pdv.js`, `validarEstoqueVenda`
- Comentário no código: `F12 não bloqueia produto só com saldo NF`. A quantidade é comparada com o saldo total.
- Isso não é classificação feita pelo F12. É uso do saldo gerencial durante a visão ON.
- Marca: DIVERGENTE em relação à regra de saldo exclusivamente fiscal na visão ON

### I.14 Identificação no PDV e busca não usam o mesmo critério

- Backend MIP, coberto por `f12-exibicao-somente-a.test.js`: produto B continua encontrado.
- Frontend `pdv.js`, após identificar: se o F12 local está ON e `item_fiscal = 0`, a resposta é tratada como não encontrada.
- Catálogo: `pdvProdutoPermitidoNoModoAtual` devolve verdadeiro para qualquer produto.
- Marca: PARCIAL — os caminhos não aplicam a mesma regra

---

## J. Lacunas de cobertura

Não há, na suíte F12 lida, teste que cubra ao mesmo tempo o código atual e estas áreas:

- Financeiro operacional e relatórios, com F12 global ON e `modo_fiscal=0`.
- Contas a receber e contas a pagar fora do dashboard.
- Caixa, movimentações e fechamento.
- Monitoring: a API devolver ou não o escopo não fiscal.
- Estado por caixa diferente do global, com PDV, dashboard e vendas na mesma sessão.
- `PUT /api/configuracoes/f12_global_ativo` por usuário autenticado sem perfil admin.
- Recuperação de venda interrompida e NF-e de devolução no código atual.
- Exportação ou relatório de estoque com campos gerenciais.
- Falha do F12 nas APIs que hoje não leem o estado.
- Mudança do F12 no meio de uma consulta de vendas.

Os testes de dashboard e vendas cobrem bem o global, o 503 e a recusa do parâmetro do cliente. Essa cobertura não se estende aos demais módulos.

---

## K. Componentes e serviços reutilizáveis

Estes pontos são referência útil para o CDS Gráfica, sem copiar o comportamento divergente:

| Componente | O que já resolve |
|------------|------------------|
| `backend/lib/f12ModeloControle.js` | Controle, escopo, estado efetivo e matriz de permissão, com SUPER_ADMIN separado de ADMIN |
| `backend/services/F12PolicyService.js` | Persistência, contexto do caixa e toggle autorizado |
| `backend/rotas/f12.js` | API de leitura e alteração, com auditoria da mudança de estado |
| `backend/lib/migracaoF12Policy.js` | Coluna `caixas.f12_ativo`, chaves de configuração e migração idempotente |
| `frontend/shared/js/F12PolicyResolver.js` | Cliente da política; falha de rede não transforma `localStorage` em booleano oficial |
| `frontend/shared/js/f12FonteEstadoPdv.js` | PDV não deixa o mecanismo legado sobrescrever o F12 |
| Resolução Terminal → Caixa | O caixa do F12 vem do terminal, não do id do terminal |
| `backend/rotas/dashboard.js` | Leitura do estado no servidor, 503, releitura e 409, omissão de campos gerenciais na resposta |
| `backend/rotas/vendas.js` | Mesma leitura no servidor; lista, detalhe e relatório sanitizam a venda mista |
| `backend/services/reportFiscalHelpers.js` | Expressões SQL de valor e quantidade fiscal |
| `tests/dashboard/f12-isolation.test.js` e `tests/vendas/f12-vendas-isolamento.test.js` | Modelo de teste: query do cliente não abre a visão, falha bloqueia, OFF permanece completo |

Não reutilizar como autoridade:

- `modo_fiscal` de query ou body.
- `localStorage.pdv_modo_fiscal_ativo`.
- `modo_dashboard_fiscal`.
- `GET /api/f12/estado-global` quando o estado efetivo puder ser por caixa.
- Ocultação só de CSS ou de coluna na tela.

---

## L. Recomendações arquiteturais para o CDS Gráfica

Estas recomendações são técnicas. Não alteram a regra de negócio do CDS Gráfica e não autorizam implementação nesta sprint.

1. Uma função de servidor deve resolver o estado efetivo, no mesmo critério da política. Toda consulta de visão chama essa função. O cliente não envia o modo.
2. Se a visão for por caixa, dashboard, vendas, estoque, financeiro e caixa precisam do mesmo contexto de caixa. O flag global só vale quando a política for global.
3. A resposta ON remove campos gerenciais. Não basta trocar o rótulo. SQL de leitura ON não deve projetar saldo ou valor gerencial.
4. Falha ao confirmar o estado responde indisponível e não devolve a consulta. Mudança de estado no meio da consulta invalida a resposta, como o dashboard já faz.
5. Listagem, detalhe, relatório, alerta, exportação e consulta auxiliar usam a mesma função. Rota de detalhe não pode ser mais aberta que a listagem.
6. `localStorage` e cache de frontend servem só para redesenhar a tela depois que o servidor confirmou o estado.
7. Permissão de alterar F12 fica na API de política. Rota genérica de configuração não grava chave F12.
8. F12 não classifica item, pagamento ou venda. A classificação, se existir, é dado da operação. A visão só escolhe o que a consulta devolve.
9. Testes de visão devem chamar a API com o estado persistido ON e com parâmetro de cliente contrário, e afirmar ausência dos campos gerenciais. Teste que só lê a tela não cobre a API.
10. O CDS Gráfica hoje bloqueia a finalização quando o F12 da sessão está ligado. Essa diferença em relação ao CDS Sistemas é de produto e fica fora desta auditoria. A referência útil é a visão e a autoridade do estado, não o fluxo de emissão do PDV maduro.

---

## Arquivos examinados

Backend:

- `backend/services/F12PolicyService.js`
- `backend/lib/f12ModeloControle.js`
- `backend/lib/migracaoF12Policy.js`
- `backend/rotas/f12.js`
- `backend/rotas/dashboard.js`
- `backend/rotas/vendas.js`
- `backend/rotas/produtos.js`
- `backend/rotas/financeiro.js`
- `backend/rotas/caixa.js`
- `backend/rotas/faturamento.js`
- `backend/rotas/search.js`
- `backend/rotas/configuracoes.js`
- `backend/rotas/contas_receber.js`
- `backend/rotas/alertas.js`
- `backend/server.js`
- `backend/middleware/auth.js`
- `backend/services/reportFiscalHelpers.js`
- `backend/services/relatorios/RelatorioVendasService.js`
- `backend/services/dashboard/MargemBrutaRealService.js`
- `backend/services/faturamento/FaturamentoService.js`
- `backend/services/caixa/FechamentoCaixaResumoService.js`
- `backend/services/busca-operacional-produtos/BuscaOperacionalProdutosService.js`
- `backend/services/vendas/vendaRecuperacaoConsulta.js`
- `backend/monitoring/MonitoringContext.js`
- `backend/monitoring/MonitoringRouter.js`
- `backend/monitoring/providers/FinanceiroProvider.js`
- `backend/motores/mib/SearchEngine.js`
- `backend/motores/mib/core/QueryOptimizer.js`
- `backend/motores/mib/enterprise/providers/ProductProvider.js`
- `backend/database.js` (chaves `modo_dashboard_fiscal`)

Frontend:

- `frontend/shared/js/core.js`
- `frontend/shared/js/F12PolicyResolver.js`
- `frontend/shared/js/modoFiscalHelpers.js`
- `frontend/shared/js/f12FonteEstadoPdv.js`
- `frontend/shared/js/pdvBuscaProduto.js`
- `frontend/shared/js/vendasHistoricoUi.js`
- `frontend/shared/services/AdaptiveLabelService.js`
- `frontend/erp/js/dashboard.js`
- `frontend/erp/js/produtos.js`
- `frontend/erp/js/financeiro-relatorios.js`
- `frontend/erp/js/faturamento.js`
- `frontend/erp/js/f12-admin.js`
- `frontend/erp/js/cds-monitoring-engine.js`
- `frontend/pdv/js/pdv.js`

Testes: os 17 arquivos `*f12*` listados na seção H, mais a leitura das asserções principais.

## Encerramento

A auditoria F12-CDS-01 termina neste relatório. O CDS Sistemas tem política de estado e permissão no backend, e tem visão fiscal fechada no dashboard e nas consultas de vendas quando o estado global está ligado. A mesma regra não está aplicada em produtos, PDV, financeiro, caixa, monitoring e várias consultas auxiliares. Parte dessas áreas depende de parâmetro do cliente ou esconde o dado só na interface.

Nenhuma divergência foi corrigida. Aguardando auditoria do Tech Lead.
