# CG-PDV-01 — Diagnóstico de transporte do PDV

**Data:** 2026-12-17  
**Origem oficial (somente leitura):** `C:\Users\User\Desktop\CDS SISTMAS` (`cds-sistemas` 1.0.3)  
**Destino:** CDS Gráfica (`E:\PROJETOS CDS\CDS-GRAFICA`)  
**Tipo:** diagnóstico — **sem** implementação, migrations, alteração de banco/dados, SEFAZ ou TEF  

**Fora de escopo nesta sprint:** TEF e Central de Entrada (atualização posterior).  
**Não repetir:** conteúdo normativo de `CG-TRANS-01` / `CG-TRANS-02` (motores fiscais). Referências cruzadas apenas onde o PDV encosta no fiscal.

---

## 1. Veredito

**DIAGNÓSTICO CONCLUÍDO**

O PDV na origem é um módulo **completo e maduro** (UI Electron + núcleo transacional Express/SQLite). No Gráfica o **PDV de balcão está ausente**; o que existe é ERP comercial (catálogo, pedido→venda, financeiro ledger, estoques, snapshot NFC-e simulado).

Não há impedimento de leitura da origem. Bloqueios de **implementação futura** (não desta sprint): decisão de estoque na venda; modelo de sessão de caixa; adaptação SQLite/Express → Next/PostgreSQL/Drizzle; TEF adiado.

---

## 2. Componentes e arquivos da origem

Raiz: `C:\Users\User\Desktop\CDS SISTMAS\`

### 2.1 Interface e shell

| Componente | Arquivos |
|------------|----------|
| Shell PDV Electron | `electron-pdv.js` → `electron-common.js` (módulo `pdv`) |
| Tela / app | `frontend/pdv/index.html`, `frontend/pdv/pages/pdv.html`, `frontend/pdv/js/app.js` |
| Núcleo UI venda | `frontend/pdv/js/pdv.js` (~13k linhas) — carrinho, barras, descontos, idempotência client, terminal/caixa, finalização |
| Vendas / histórico UI | `frontend/pdv/js/vendas.js`, `frontend/shared/js/vendasHistoricoUi.js` |
| Caixa UI | `frontend/pdv/js/caixa.js`, `frontend/shared/js/obterCaixaAtual.js`, `frontend/shared/js/fechamentoCaixaV2Ui.js` |
| Busca produtos | `frontend/shared/js/pdvBuscaProduto.js`, `buscaProdutoTexto.js`, `resolverBuscaCadastroProdutos.js` |
| Composição item | `frontend/shared/js/PDVItemCompositionService.js` (+ espelho `backend/services/pdv/PDVItemCompositionService.js`) |
| Terminal / F12 | `frontend/pdv/js/terminalContextBootstrap.js`, `nomeTerminalPdv.js`, `f12FonteEstadoPdv.js`, `F12PolicyResolver.js`, `modoFiscalHelpers.js` |
| Pagamentos (não TEF) | `pdvPagamentoSequencial.js`, `pdvRecebimentoSequencialUi.js`, `pdvCreditoParcelas.js`, `cds-formas-pagamento.js` |
| TEF (inventário only) | `pdvTef*.js`, `pdvSeqMultiTefProtecao.js`, `pdvPagamentoSequencialEletronico.js` — **NÃO TRANSPORTAR nesta trilha** |

### 2.2 Backend — venda, caixa, estoque PDV

| Papel | Arquivos |
|-------|----------|
| Rotas venda | `backend/rotas/vendas.js` — `POST /` → criar venda; caixa obrigatório se origem PDV |
| Porta aplicação | `backend/services/vendas/VendaApplicationService.js` → `VendaPagamentoService` |
| Contrato / contexto | `VendaContract.js`, `VendaContext.js`, `VendaOrigin.js` |
| Idempotência | `vendaIdempotencia.js` (`idempotency_key` + fingerprint SHA-256) |
| Núcleo pagamento/finalização | `VendaPagamentoService.js` (~2.2k linhas) — `BEGIN IMMEDIATE`, baixa estoque dual, financeiro, chama fiscal |
| Fiscal pós-venda | `VendaFiscalService.js` — `emitirFiscalSeSolicitado` → NFC-e |
| Financeiro venda | `VendaFinanceiroService.js`, `recebimentoPagamento.js` |
| Cancel/devolução | `VendaCancelamentoService.js`, `VendaDevolucaoService.js` |
| Rotas caixa | `backend/rotas/caixa.js`, `caixas.js` |
| Middleware caixa | `backend/middleware/validarCaixaAberto.js` |
| Fechamento | `backend/services/caixa/FechamentoCaixa*.js`, `ReconciliacaoVendaCaixa.js`, `ValidacaoIdentidadeVenda.js` |
| MPFC / F×NF | `backend/services/mpfc/**`, `fiscalNaoFiscal/**` |
| Estoque na venda | `backend/services/estoque/transferenciaNaoFiscalParaFiscalPdv.js`, `vendaSemEstoqueElegibilidade.js`, configs `pdv*.js` |
| Preço | `PdvPrecoCadastroService.js`, `MotorPrecoAtacado.js` |

### 2.3 Persistência origem

- SQLite (`database.js` / `%PROGRAMDATA%\MercantilFiscal\...`) — **incompatível** com destino; lógica de negócio é o alvo de adaptação, não o runtime SQLite.
- Tabelas conceituais usadas pelo PDV: vendas (+ idempotency), itens, caixas/terminais/sessões, movimentos, estoque `saldo_fiscal` / `saldo_nao_fiscal`, `nfce_notas`.

### 2.4 Testes na origem (somente inventário — **não executados** nesta sprint)

| Suite | Qtde arquivos | Nota |
|-------|---------------|------|
| `tests/pdv/**` | **40** | Busca, pagamento misto, cupom, composição, Electron janela, etc. |
| `tests/caixa/**` | **11** | Fechamento v2, impressora, conciliação |
| Estoque ligados ao PDV | vários em `tests/estoque/*pdv*`, `*venda*` | Baixa, venda sem estoque, FXNF |
| TEF | múltiplos | Fora de escopo |

**Regra:** não rodar esses testes contra a cópia Desktop (podem gravar estado). Reexecução futura só em cópia descartável ou no Gráfica.

---

## 3. Componentes e arquivos existentes no destino

### 3.1 Scorecard Gráfica (PDV-related)

| Capacidade | Estado | Arquivos / evidência |
|------------|--------|----------------------|
| Cadastro produtos comerciais | **EXISTE** | `src/app/(app)/produtos-comerciais/**`, `src/lib/produtos-comerciais-cadastro.ts` |
| Código de barras / unidades | **EXISTE** | `itens.codigo_barras` (unique empresa), `pricing.ts` UNIDADES |
| Natureza fiscal | **EXISTE** | `itens.natureza_fiscal`; guards mercadoria×serviço |
| Pedidos / orçamentos | **EXISTE** | `src/app/(app)/pedidos/**`, schema `pedidos` / `pedido_itens` |
| Venda snapshot (via pedido) | **EXISTE** | `vendas` / `venda_itens`, `src/lib/vendas/core.ts`, `importacao.ts` — `chaveImportacao` única |
| Estoque fiscal legado papelaria | **EXISTE** | `itens.saldo_estoque`, `/estoque` |
| Estoque gerencial | **EXISTE** | `estoque_gerencial_*`, `src/lib/estoque-gerencial*.ts` |
| Financeiro / movimentos caixa | **PARCIAL** | `movimentos_caixa`, `financeiro/actions.ts` (`movimentoCaixaAction`) — **sem** sessão/terminal/operador |
| Recebimentos com idempotência | **EXISTE** (pedido) | `pagamentos_recebimentos.chave_idempotencia` |
| Usuários / permissões | **EXISTE** (sem `pdv.*`) | `src/lib/auth.ts` |
| F12 visual | **PARCIAL** | `f12-contexto.tsx` — caixa placeholder |
| Rota / UI PDV balcão | **AUSENTE** | nenhum `src/app/**/pdv/**` |
| Sessão de caixa | **AUSENTE** | |
| Baixa estoque na venda balcão | **AUSENTE** | |
| Encaminhamento NFC-e real | **AUSENTE** | só simulação + snapshot elegibilidade |
| Snapshot NFC-e | **PARCIAL** | `nfce-venda-snapshot*.ts` — amarrado a pedido/venda importada |
| Custódia A1/CSC/chave | **EXISTE** | preservar (CG-FISCAL-*); PDV não altera |

### 3.2 Lacuna central

Não há módulo PDV. O fluxo comercial oficial é **orçamento/pedido → importação venda → (opcional) NFC-e simulada**. Balcão Sistemas não tem equivalente.

---

## 4. Matriz de transporte

| Componente | Origem | Destino | Classificação | Arquivos-chave |
|------------|--------|---------|---------------|----------------|
| Catálogo / barras / preços base | produtos API + busca PDV | `produtos-comerciais` | **REAPROVEITAR** | Destino: cadastro comerciais. Origem UI busca: **ADAPTAR** lógica de `pdvBuscaProduto.js` |
| Unidades / NCM/CFOP opcional | cadastro origem | classificação fiscal Gráfica | **REAPROVEITAR** | `classificacao-fiscal.ts` |
| Natureza mercadoria/serviço | `item_fiscal` / MPFC | `naturezaFiscal` + guards | **REAPROVEITAR** + **COMPLEMENTAR** política “gerencial fora do XML” | |
| Pedido gráfico / produção | N/A PDV | pedidos Gráfica | **REAPROVEITAR** (fluxo paralelo; PDV não substitui) | |
| UI PDV (HTML/Electron 13k) | `frontend/pdv/**` | ausente | **ADAPTAR** → Next App Router (não copiar HTML cru) | |
| Carrinho / qty / desconto / totais | `pdv.js` | ausente | **TRANSPORTAR** (regras) + **ADAPTAR** UI | |
| Idempotência venda | `vendaIdempotencia.js` + client | `chaveImportacao` / `chave_idempotencia` recebimentos | **ADAPTAR** padrão para venda balcão | |
| Núcleo finalização atômica | `VendaPagamentoService` | ausente balcão | **TRANSPORTAR** + **ADAPTAR** (tx Drizzle/PG) | |
| Sessão caixa / terminal / operador | `rotas/caixa*`, middleware | só ledger tipos abertura/fechamento | **TRANSPORTAR** modelo + **ADAPTAR** schema PG | **COMPLEMENTAR** `movimentos_caixa` |
| Fechamento / reconciliação | `FechamentoCaixa*` | insert manual | **TRANSPORTAR** + **ADAPTAR** | |
| Formas pagamento (dinheiro/crédito/PIX info) | sequencial + formas | recebimentos pedido | **COMPLEMENTAR** / **ADAPTAR** para balcão | |
| TEF Destaxa / pinpad | `services/tef`, `pdvTef*` | ausente | **NÃO TRANSPORTAR** (esta etapa) | |
| Baixa estoque dual SQLite | `saldo_fiscal`/`nao_fiscal` | dois ledgers sem regra venda | **ADAPTAR** após **decisão PO** — **não** segundo motor | |
| MPFC / segregação F×NF | `mpfc/**`, `fiscalNaoFiscal/**` | parcial (natureza) | **ADAPTAR** se PO exigir dualidade Sistemas; senão política Gráfica | |
| Encaminhamento NFC-e | `VendaFiscalService` | simulação + snapshot | **COMPLEMENTAR** gancho; motor real = trilha CG-TRANS (não simular como real) | |
| Shell Electron PDV full | `electron-pdv.js` | thin-client HTTP | **NÃO TRANSPORTAR** backend embutido; estação Gráfica já definida | |
| SQLite / ProgramData | `database.js` | PostgreSQL/Drizzle | **NÃO TRANSPORTAR** | |
| Permissões `pdv.*` | origem | ausentes | **TRANSPORTAR** nomes/escopos + **ADAPTAR** em `auth.ts` | |
| Testes PDV origem | `tests/pdv`, `tests/caixa` | sem suite PDV | **ADAPTAR** reescrever em vitest/node do Gráfica | |
| Cupom térmico / impressão local | impressão origem | parcial | **ADAPTAR** depois do comercial | |
| Multi-caixa avançado | `multiCaixa` utils | ausente | **ADAPTAR** fase 2 (PO) | |

---

## 5. Dependências e incompatibilidades

| Origem | Destino | Ação |
|--------|---------|------|
| Express + SQLite callbacks | Next Route Handlers + Drizzle + PG | Reescrever porta; preservar contratos |
| Electron UI monolítica | React/Next | UI nova; reaproveitar **comportamentos** |
| Caixa amarra venda | Ledger sem sessão | Novo modelo `sessao_caixa` (migration **futura**, não agora) |
| Estoque dual Sistemas | Gerencial + legado papelaria | **PO decide** fonte de baixa |
| TEF no meio do pagamento | Fora | Fluxos manuais/informados primeiro |
| NFC-e imediata no `criarVenda` | Motor real ainda não transportado | Gancho `emitir_fiscal` / fila; **não** emitir simulado como “oficial” |
| Senha A1 / paths PFX | Custódia Gráfica | Não tocar no padrão Sistemas |

---

## 6. Contrato do PDV no Gráfica (proposto)

### 6.1 Fluxo integrado

```
PRODUTOS (catálogo comerciais ativos + barras)
  → CARRINHO (linhas com qty, preço, desconto item/venda)
  → DESCONTOS E TOTAIS (autorização por permissão)
  → PAGAMENTO (formas não-TEF; status INFORMADO→CONFIRMADO)
  → FINALIZAÇÃO ATÔMICA DA VENDA
  → MOVIMENTAÇÃO DE ESTOQUE (ledger escolhido pelo PO)
  → LANÇAMENTOS FINANCEIROS (movimentos_caixa + recebimentos)
  → SNAPSHOT COMERCIAL/FISCAL IMUTÁVEL
  → ENCAMINHAMENTO FISCAL (fila/flag)
  → NFC-e quando aplicável (motor real da trilha TRANS — mercadoria classificada apenas)
```

### 6.2 Regras de integridade

| Risco | Contrato |
|-------|----------|
| Venda duplicada | `idempotency_key` obrigatória no commit; unique por empresa; replay devolve mesma resposta se fingerprint igual; conflito 409 se payload diverge |
| Atomicidade | Uma transação PG: inserir venda+itens+pagamentos+movimentos+baixa estoque **ou** rollback total |
| Falha de pagamento | Não confirma venda; não baixa estoque; não gera movimento de entrada; carrinho permanece recuperável (opcional draft TTL) |
| Baixa duplicada de estoque | Baixa só no commit confirmado; movimento estoque com `referencia_venda_id` único; idempotência impede segundo commit |
| Mercadoria × serviço × não fiscal | `naturezaFiscal` no item; serviço → fora NFC-e; não fiscal/gerencial → fora payload fiscal; mercadoria sem NCM/CFOP → bloqueia encaminhamento fiscal (não inventar) |
| Snapshots históricos | `vendas`/`venda_itens` (e campos fiscais snapshot) imutáveis após confirmação; alterações de cadastro não reescrevem venda |
| Dados gerenciais no XML | Filtro explícito: só linhas `naturezaFiscal=mercadoria` elegíveis; saldo gerencial **não** autoriza inclusão no documento |
| NFC-e preparada | Flag `emitir_fiscal` + snapshot congelado; integração chama porta do motor (TRANS); **proibido** tratar `NFCE_SIMULADA` como autorização |

### 6.3 Relação com pedido existente

- Pedido gráfico / produção: **permanece** fluxo atual.  
- PDV balcão: origem nova (`origem=pdv` ou equivalente), **sem** exigir `pedidoId` obrigatório **ou** com pedido sintético mínimo — **decisão PO** (ver §10).  
- NFC-e snapshot atual exige `pedidoId`; precisa **COMPLEMENTAR** contrato para venda balcão sem quebrar importação.

---

## 7. Integrações necessárias (futuras sprints)

1. UI Next `/pdv` (ou rota autorizada) + APIs server.  
2. Schema sessão caixa / terminal / vínculo operador (migration futura).  
3. Extensão venda balcão + idempotência.  
4. Serviço único de commit (estoque + financeiro + snapshot).  
5. Permissões `pdv.abrir`, `pdv.vender`, `pdv.desconto`, `pdv.cancelar`, `caixa.abrir/fechar`.  
6. Gancho NFC-e (após motor TRANS); sem simulação “oficial”.  
7. Histórico/relatório caixa.  
8. TEF + Central Entrada — **depois**.

---

## 8. Testes: existentes e lacunas

| Lado | Situação |
|------|----------|
| Origem | 40 PDV + 11 caixa (+ estoque/venda) — referência comportamental; não executar na cópia Desktop |
| Destino | Suites comerciais, fiscal cadastro, pagamentos pedido, `nfce-venda-snapshot` — **sem** PDV |
| Lacuna | Testes de commit atômico balcão, sessão caixa, idempotência PDV, segregação fiscal no carrinho, não-baixa em falha de pagamento |

---

## 9. Riscos técnicos

1. Portar `pdv.js` monolítico sem redesenhar → dívida e bugs.  
2. Arrastar TEF “sem querer” via dependências de pagamento.  
3. Duplicar catálogo ou segundo ledger de estoque.  
4. Amarração atual venda↔pedido quebrar balcão ou NFC-e snapshot.  
5. Emitir simulada no lugar do motor real.  
6. Sessão caixa inconsistente com `movimentos_caixa` existentes.  
7. Multi-tenant / um banco por cliente — todo unique index deve incluir `empresa_id`.

---

## 10. Pontos que dependem do PO

1. **Fonte de estoque na venda de revenda:** legado `/estoque` (`itens.saldo_estoque`), só `estoque_gerencial` (`produto_comercial`), ou sincronização explícita.  
2. **Venda balcão exige pedido?** Pedido sintético vs. relaxar FK `vendas.pedido_id` (impacta snapshot NFC-e).  
3. **Escopo do 1º PDV:** só mercadoria comercial (papelaria) vs. misturar serviços gráficos no mesmo carrinho.  
4. **Multi-caixa / multi-terminal** no dia 1 ou fase 2.  
5. **Desconto:** quem autoriza (perfil / senha gerente).  
6. **Quando ligar NFC-e automática** vs. emissão assistida pós-venda.

---

## 11. Sequência mínima de implementação (após aprovação)

1. Decisões PO (§10).  
2. Schema sessão caixa + permissões `pdv.*` / `caixa.*` (migration dedicada).  
3. API commit venda balcão atômica (sem UI rica).  
4. UI PDV mínima: busca barras, carrinho, totais, pagamento não-TEF, finalização.  
5. Baixa estoque no ledger escolhido + movimentos financeiros.  
6. Snapshot + gate fiscal (mercadoria classificada).  
7. Histórico e fechamento de caixa.  
8. Gancho NFC-e real (trilha TRANS) — **sem** TEF.  
9. TEF + Central Entrada em sprint própria.

**Não iniciar implementação nesta sprint.**

---

## 12. O que preservar no Gráfica (PDV)

- Cadastro `produtos-comerciais` (não criar segundo).  
- Ledgers de estoque existentes (escolher um na venda; não fundir cegamente).  
- `movimentos_caixa` imutável + estorno por lançamento inverso.  
- Idempotência de recebimentos / `chaveImportacao` como padrão.  
- Guards `naturezaFiscal` e custódia fiscal.  
- Fluxo pedido gráfico intacto.  
- Thin-client Electron HTTP já implantado.

---

## 13. Veredito final

**DIAGNÓSTICO CONCLUÍDO**

Origem Desktop mapeada (somente leitura). Destino sem PDV de balcão, com base comercial/fiscal aproveitável. Matriz e contrato prontos para auditoria do PO. TEF excluído. Nenhuma implementação iniciada.

**Arquivo:** `docs/CG-PDV-01-DIAGNOSTICO-TRANSPORTE.md`
