# AUDITORIA COMPLEMENTAR — Catálogo e fronteiras de estoque

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Tipo:** somente leitura (sem migration, seed, movimento de saldo, recebimento real ou correção)  
- **Escopo:** PDV, catálogo `itens`, insumos `materiais`, compras e Central de Entradas NF-e  

---

## 1. Veredicto

Não existe PDV implementado. Não há rota `/pdv`, item de menu, Server Action de balcão nem API de venda avulsa. O que existe hoje é:

| Domínio | Onde vive | Estoque |
|---|---|---|
| Insumos de produção | `materiais` + contrato operacional 2F–2K | `estoque_saldos` (após 0011/0012) e legado `materiais.saldo` no cadastro |
| Papelaria / revenda | `itens` com `produto_revenda = true` | `itens.saldo_estoque` via `estoque-papelaria` |
| Gráfica (produto/serviço) | `itens` (vários `tipo`) | sem baixa de PDV; consumo de insumos via ficha + OP |
| “Venda” persistida | `vendas` / `venda_itens` | só snapshot derivado de **pedido**; exige `pedido_id NOT NULL` |

A finalidade comercial hoje se apoia principalmente no boolean `produtoRevenda` e nos flags `permiteOrcamento` / `permiteVendaDireta`. Isso **não** é a mesma coisa que `naturezaFiscal` (NF-e vs NFS-e). Várias fronteiras exigidas pelo Tech Lead **não** estão fechadas no backend.

---

## 2. A — PDV real

### 2.1 O que foi procurado

- Rotas/páginas sob `pdv`, `venda*`, `caixa`, `pos`: **nenhuma**.
- Menu em `src/components/sidebar.tsx`: sem PDV; há Pedidos, Estoque, Compras, Central de Entradas, Fiscal.
- APIs: sem `/api/**/venda*`; há importação de pedido → venda e indicadores agregados.
- Busca por nome/código/código de barras em contexto de caixa: **inexistente**.

### 2.2 Por que o PDV “não apareceu” na árvore

Não está em outro módulo oculto. Ele **não foi construído**. O roadmap (`docs/SPRINT-0-CONTRATOS-ARQUITETURA.md`, Sprint 3) e relatórios PAP/2F/2J marcam PDV como fora de escopo. O que existe com nome parecido:

1. **Importação pedido → venda** (`src/lib/vendas/core.ts`, `src/lib/vendas/importacao.ts`, action em pedidos).  
   - `vendas.pedido_id` é **obrigatório**.  
   - `origem` só `importacao_automatica` | `importacao_manual`.  
   - Não baixa estoque de papelaria nem de materiais.

2. **Pedido direto / “venda direta”** (`criarPedidoDiretoAction`, `adicionarItemPedidoAction`).  
   - Fluxo comercial gráfico (orçamento/pedido/OP), não balcão.  
   - UI filtra `permiteVendaDireta`; backend valida o mesmo flag.  
   - **Não** filtra `produtoRevenda = false`.  
   - Sempre cria `ordens_producao` na abertura do pedido.

3. **Movimentação manual de papelaria** em `/estoque` (`movimentarEstoquePapelariaAction`).  
   - Não é venda; é ajuste de `itens.saldo_estoque` para `produtoRevenda`.

4. **NFC-e simulada / emissão a partir de pedido** (`fiscal/*`, `nfce-*`).  
   - Parte de pedido/itens fiscais; não é PDV.

### 2.3 Fechamento de venda e estoque

Não há carrinho, fechamento de caixa, formas de pagamento de balcão nem baixa atômica de estoque de revenda na confirmação de venda. A baixa de papelaria, quando ocorre, é **manual** no estoque. A baixa de insumos ocorre na **produção** (reserva/consumo 2H) ou perda apontada — nunca no PDV.

---

## 3. B — Catálogo `itens`

### 3.1 Arquivos

| Arquivo | Função |
|---|---|
| `src/app/(app)/itens/page.tsx` | Listagem + busca |
| `src/app/(app)/itens/novo/page.tsx`, `[id]/page.tsx`, `form.tsx` | Cadastro / detalhe / ficha técnica UI |
| `src/app/(app)/itens/actions.ts` | `salvarItemAction`, `adicionarFichaAction`, `removerFichaAction` |
| `src/lib/catalogo-produtos.ts` | Unicidade código / código de barras |
| `src/db/schema.ts` → `itens`, `fichaTecnica` | Modelo |

### 3.2 Campos de finalidade vs fiscal

| Campo | Papel atual no código |
|---|---|
| `produtoRevenda` | Marca papelaria; estoque em `saldo_estoque`; Central NF-e só mapeia esses; UI mostra “Papelaria” |
| `tipo` | Classificação operacional livre (`produto_grafico`, `servico`, `acabamento`, …); **não** governa PDV (inexistente) nem bloqueia ficha |
| `permiteOrcamento` | Backend em `orcamentos/actions`; UI de orçamento filtra |
| `permiteVendaDireta` | Backend em `pedidos/actions`; UI de pedido filtra |
| `naturezaFiscal` | `mercadoria` → NF-e / `servico` → NFS-e; emissão fiscal; **proibida** como fonte de contexto de estoque operacional (2F) |

**Conclusão:** finalidade comercial (`produtoRevenda` + flags de uso) ≠ natureza fiscal. Misturar os dois em regras futuras de estoque quebraria o contrato 2F.

### 3.3 Consultas sem filtro de finalidade

| Local | Filtro |
|---|---|
| `/itens` listagem | empresa (+ busca); **sem** `produtoRevenda` / `tipo` |
| Pedido — combo de itens | `ativo` + `permiteVendaDireta`; **aceita revenda** |
| Orçamento — combo | `ativo` + `permiteOrcamento`; **aceita revenda** |
| Precificação | todos os itens da empresa |
| Estoque papelaria | **só** `produtoRevenda = true` |
| Central Entradas — produtos | **só** `produtoRevenda = true` + ativo |

### 3.4 Ficha técnica e revenda

`adicionarFichaAction` valida empresa do item e do material, mas **não** rejeita `produtoRevenda = true`. Um produto de papelaria pode receber composição de insumos e, se entrar em pedido/OP, disparar reserva/consumo na produção.

---

## 4. C — Insumos `materiais`

### 4.1 Cadastro e fluxos

| Fluxo | Arquivos | Observação |
|---|---|---|
| Cadastro / saldo inicial legado | `estoque/actions.ts` → `salvarMaterialAction` | Ainda grava `materiais.saldo` (fora do contrato 2K de movimentação) |
| Movimentação / inventário operacional | `movimentarEstoqueAction` → serviço 2J | Contexto fiscal/gerencial; não usa `materiais.saldo` |
| Compras | `criarCompraAction` / `receberCompraAction` | Itens de compra são **sempre** `materialId`; recebimento → `receberCompraMateriais` |
| Ficha técnica | `itens/actions.ts`, detalhe do item | Só `materiais` |
| Produção | `producao-estoque.ts`, `producao/actions.ts` | Reserva/consumo/perda via 2F/2H |
| Pedido/orçamento custo | `comercial.ts`, actions | Lê ficha + `materiais.custoMedio` legado para previsão |

### 4.2 Materiais no PDV

Confirmado: nenhum fluxo de venda/balcão consulta `materiais` como linha comercial. Materiais aparecem em estoque, compras, ficha e produção.

### 4.3 Revenda na produção

- Pedido direto e aprovação de orçamento **sempre** criam OP.  
- Produção consome ficha do `pedido_itens.item_id` sem checar `produtoRevenda`.  
- Risco: revenda com ficha (ou sem ficha, OP vazia de material) misturada ao fluxo gráfico.

---

## 5. D — Compras e Central de Entradas NF-e

### 5.1 Compras internas

- Escopo exclusivo de **insumos** (`materiais`).  
- Não associa `itens` de revenda.  
- Recebimento 2K: entradas no ledger operacional por contexto explícito + conta a pagar.  
- Separação insumos vs comerciais: **por módulo** (compras = materiais; Central = mapeamento a revenda).

### 5.2 Central de Entradas

| Peça | Papel |
|---|---|
| `central-entradas-nfe` (página + API) | Importação/listagem XML |
| `central-entradas-revisao.ts` | Revisão e mapeamento linha NF-e → `itens.id` |
| `listarProdutosPapelaria` / `salvarMapeamentoItem` / `concluirRevisao` | Exigem `produtoRevenda = true` e ativo |

**Lacunas:**

1. Revisão **não** mapeia para `materiais` (insumos).  
2. Conclusão da revisão **não** gera recebimento de estoque de papelaria nem de insumos (só valida mapeamento).  
3. Não há ramificação “esta linha é insumo / esta é revenda” no mesmo documento.  
4. Produtos gráficos (`produtoRevenda = false`) não entram no mapeamento — correto para papelaria, insuficiente se a NF-e trouxer insumos.

---

## 6. Regras atuais comprovadas pelo código

1. Insumos comerciais de compra interna = `materiais`.  
2. Estoque de revenda = `itens.saldo_estoque` + `produtoRevenda`.  
3. Central NF-e só associa a produtos de revenda.  
4. Orçamento exige `permiteOrcamento`; pedido exige `permiteVendaDireta`.  
5. `naturezaFiscal` governa documento fiscal, não saldo operacional.  
6. Produção lê ficha `item → materiais` e movimenta ledger operacional.  
7. `vendas` não substitui PDV: sempre amarrada a pedido.  
8. **Não** há garantia backend de: “revenda fora de ficha/OP”, “gráfico fora de papelaria”, “insumo fora de qualquer venda”.

---

## 7. Lacunas e riscos

| # | Risco | Severidade |
|---|---|---|
| 1 | PDV ausente; schema de `vendas` impede venda de balcão sem migration | Bloqueio de Sprint PDV |
| 2 | Revenda pode ir a pedido/orçamento/OP e a ficha técnica | Mistura módulos |
| 3 | Dois ledgers: operacional (`estoque_*`) vs papelaria (`saldo_estoque`) vs legado (`materiais.saldo` no cadastro) | Confusão operacional |
| 4 | NF-e revisada não recebe estoque; compras não cobrem revenda | Lacuna de entrada comercial |
| 5 | UI de estoque ainda exibe `materiais.saldo` legado na lista | Informação desalinhada do contrato |
| 6 | Classificar automaticamente saldo legado / finalidade antiga | Proibido; qualquer sprint futura deve ser explícita |
| 7 | Finalidade só por checkbox solto, sem enum de canal (PDV / gráfica / ambos) | Frágil para validação backend |

---

## 8. Proposta de alterações por arquivo (não implementar agora)

| Arquivo | Alteração proposta |
|---|---|
| `itens/actions.ts` | Recusar `adicionarFichaAction` se `produtoRevenda`; opcionalmente impedir combinação inconsistente `tipo` × flags |
| `orcamentos/actions.ts`, `pedidos/actions.ts` | Recusar item com `produtoRevenda` no fluxo gráfico; ou canal explícito |
| `pedidos/actions.ts` / `comercial.ts` | Não criar OP para pedido só de revenda (quando PDV existir) |
| `itens/form.tsx` + schema | Campo/contrato de finalidade de canal distinto de `naturezaFiscal` |
| Novo módulo PDV | Rotas, actions, busca por código/barras **somente** `produtoRevenda`; baixa via serviço de papelaria (ou ledger futuro autorizado) |
| Migration futura de `vendas` | Permitir venda sem pedido **somente** após contrato PDV aprovado |
| Central Entradas | Fluxo paralelo de mapeamento a `materiais` **ou** documento tipado; recebimento separado e autorizado |
| `estoque/page.tsx` | Exibir saldo operacional por contexto, não só `materiais.saldo` |

---

## 9. Testes necessários (para sprints futuras)

1. Item `produtoRevenda` não entra em ficha (backend).  
2. Item `produtoRevenda` não entra em orçamento/pedido gráfico (backend).  
3. Item gráfico não aparece em listagem/API de PDV (quando existir).  
4. `materiais` nunca retornados por busca de PDV.  
5. Central: mapear só revenda; tentativa de mapear gráfico/inativo falha.  
6. Recebimento compra só afeta materiais/contexto operacional.  
7. Movimentação papelaria rejeita não-revenda (já existe).  
8. Produção não reserva material a partir de item de revenda (após regra).  
9. Regressão 2F/2H/2J/2K sem reprocessar histórico.  
10. Nenhuma classificação automática de registros antigos.

---

## 10. Impacto em migrations e dados existentes

| Tema | Impacto |
|---|---|
| Dados atuais | Podem existir itens revenda com ficha, ou em pedidos/OP; **não** reclassificar nesta auditoria |
| `vendas.pedido_id NOT NULL` | Bloqueia PDV V1 até migration autorizada |
| `0011`/`0012` | Já no `app_db` local; cobrem insumos operacionais, não papelaria nem PDV |
| Papelaria | Continua em `itens.saldo_*` (migrações 0006/0007); fora do ledger `estoque_saldos` |
| Cadastro material | `saldo` inicial legado permanece; sem backfill para `estoque_saldos` |

---

## 11. Dependências entre sprints

```text
Contrato de finalidade (canal: PDV | gráfica | insumo)
        │
        ├─► Hardening catálogo/ficha/pedido (backend)
        │
        ├─► PDV V1  ──exige──► schema vendas sem pedido obrigatório
        │                      + política de estoque papelaria
        │
        ├─► Entrada NF-e → estoque revenda (após mapeamento)
        │
        └─► Entrada NF-e → materiais/operacional (novo ramo)
                 │
                 └─► independente do PDV, depende do contrato de finalidade
```

Ordem sugerida ao Tech Lead:

1. Fechar contrato de finalidade (sem auto-classificar legado).  
2. Fechar buracos de backend (ficha/pedido/orçamento).  
3. Decidir schema do PDV.  
4. Só então implementar PDV e recebimentos de estoque a partir da NF-e.

---

## 12. Confirmações desta auditoria

- Nenhuma migration aplicada.  
- Nenhum saldo movimentado.  
- Nenhum seed, recebimento real, operação fiscal ou financeira.  
- Nenhuma correção de código nesta etapa.  

**Status:** relatório entregue; aguardar decisão do Tech Lead.
