# CG-PAP-PDV-00 — Diagnóstico do PDV e cadastro de papelaria

**Data:** 2026-12-16  
**Servidor de referência:** `192.168.0.14:3000`  
**Banco:** `cds_Grafica`  
**Escopo:** cadastro de produtos comerciais/papelaria, PDV/caixa e NFC-e ligada ao PDV  
**Método:** inspeção de código, migrations 0006/0007/0013, schema, rotas, testes existentes; reutilização das auditorias CG-FISCAL-04A–04F **sem** reabri-las  
**Status:** diagnóstico concluído — **sem implementação**  
**Próximo passo:** auditoria do Tech Lead e aprovação do PO

Nenhuma venda, pagamento, migration, alteração de dados ou transmissão SEFAZ foi realizada.

---

## 1. Veredito

| Módulo | Estado |
|--------|--------|
| Cadastro de produtos comerciais (papelaria/revenda) | **Majoriatariamente implementado** |
| Estoque papelaria (ledger legado) + estoque gerencial comercial | **Implementados e separados**; sem regra de venda |
| PDV de balcão | **Ausente** |
| Caixa como sessão de terminal | **Ausente** (existe só fragmento financeiro) |
| Integração cadastro → PDV → estoque na venda | **Ausente** |
| NFC-e modelo 65 integrada ao PDV | **Ausente** — há apenas **simulação** sobre pedido/venda, sem PDV |

O próprio cadastro declara: *“Esta tela não movimenta estoque nem integra PDV”* e marca “PDV e baixa automática na venda” como **pendente**.

---

## 2. Cadastro de produtos (papelaria / comerciais)

### 2.1 Scorecard

| Capacidade | Estado | Observação |
|------------|--------|------------|
| Listagem | **Concluída** | `/produtos-comerciais` — só `produto_revenda = true`, limite 300 |
| Pesquisa e filtros | **Concluída** | `q` em nome/código/barras/categoria; situação ativos/inativos/todos |
| Cadastro e edição | **Concluída** | `/produtos-comerciais/novo`, `/produtos-comerciais/[id]` |
| Categorias | **Parcial** | Texto livre `categoria` — sem tabela/CRUD de categorias |
| Unidades | **Concluída** | Select a partir de `UNIDADES` (`pricing.ts`) |
| Código de barras | **Concluída** | Opcional; único por empresa (`itens_empresa_codigo_barras_idx`) |
| Preços de custo e venda | **Concluída** | `custoEstimado`, `precoVenda` com validação monetária |
| Classificação fiscal | **Concluída (opcional)** | NCM, CFOP, CST, CSOSN, origem, CEST, alíquotas via `classificacao-fiscal.ts` — **não inventa** valores |
| Estoque fiscal (legado papelaria) | **Parcial / separado** | `itens.saldo_estoque` + `/estoque` — cadastro **não** movimenta |
| Estoque gerencial | **Parcial / separado** | `estoque_gerencial_*` grupo `produto_comercial` — independente do saldo legado |
| Validações | **Concluída** | Nome, unicidade, dinheiro, formatos fiscais, bloqueio de edição não-comercial |
| Persistência PostgreSQL | **Concluída** | Tabela `itens` + migrations |

### 2.2 Arquivos e rotas

| Papel | Caminho / rota |
|-------|----------------|
| Listagem | `src/app/(app)/produtos-comerciais/page.tsx` → `/produtos-comerciais` |
| Novo / edição | `.../novo/page.tsx`, `.../[id]/page.tsx` |
| Form / action | `form.tsx`, `actions.ts` |
| Domínio | `src/lib/produtos-comerciais-cadastro.ts`, `catalogo-produtos.ts`, `classificacao-fiscal.ts` |
| Catálogo legado | `/itens` (ainda existe; menu privilegia comerciais) |
| Permissões | `catalogo.visualizar` / `criar` / `editar` |
| Menu | `src/components/sidebar.tsx` — “Produtos comerciais” |

### 2.3 Migrations de referência

| Migration | Conteúdo |
|-----------|----------|
| `0006_catalogo_produtos_papelaria.sql` | `codigo_barras`, `produto_revenda` + índice único de barras |
| `0007_estoque_produtos_papelaria.sql` | `saldo_estoque`, `estoque_minimo`, `custo_medio_estoque`; `movimentacoes_estoque.item_id` |
| `0013_estoque_gerencial_independente.sql` | `estoque_gerencial_saldos` / `_movimentos` (grupos `insumo`, `produto_comercial`, `produto_grafico`) |

Schema atual (`itens`) também persiste CST/CSOSN/CEST/origem/alíquotas e `natureza_fiscal` — evolução posterior à CG-FISCAL-04D (que não os encontrava no cadastro).

### 2.4 Testes relevantes (executados nesta sprint)

| Suite | Resultado | Cobertura |
|-------|-----------|-----------|
| `pnpm test:sprint3-comerciais` | **12/12 PASS** | CRUD comercial, finalidade, unicidade, sem movimento de estoque, rotas/UI |
| `pnpm test:cadastro-fiscal` | **27/27 PASS** | Classificação fiscal opcional + comerciais/insumos/gráficos |
| `tests/nfce-venda-snapshot.test.mjs` | **14/14 PASS** | Elegibilidade NFC-e a partir de snapshot de venda (não PDV) |

Não executados de propósito (DB temp / fora do script oficial): testes postgres de estoque papelaria.

---

## 3. PDV

### 3.1 Scorecard

| Capacidade | Estado | Observação |
|------------|--------|------------|
| Abertura e identificação do caixa | **Ausente** (stub financeiro **parcial**) | Layout fixa `caixa="Não identificado"`; financeiro tem tipos `abertura`/`fechamento`/`suprimento`/`sangria` como **lançamentos**, sem sessão/terminal/operador |
| Pesquisa e inclusão de produtos | **Ausente** | Sem rota `/pdv`, sem carrinho, sem leitura de barras no balcão |
| Alteração de quantidade | **Ausente** | |
| Descontos | **Ausente** no PDV | Existem em pedido/venda — outro fluxo |
| Formas de pagamento | **Ausente** no PDV | Recebimentos de pedido + `movimentos_caixa` no comercial |
| Finalização da venda | **Ausente** | Mais próximo: pedido → importação `vendas`/`venda_itens` |
| Cancelamento | **Ausente** no PDV | Cancelamento de venda no modelo de importação, não balcão |
| Histórico | **Ausente** no PDV | Histórico financeiro/pedido/venda apenas |
| Fechamento de caixa | **Parcial** | Insert manual de fechamento; sem reconciliação nem bloqueio por caixa aberto |

### 3.2 O que existe no lugar do PDV

| Artefato | Papel real |
|----------|------------|
| `/financeiro?aba=caixa` | Ledger imutável de movimentos (`movimentoCaixaAction`) |
| F12 (`f12-contexto.tsx`) | Toggle visual Fiscal/Gerencial; unidade/caixa são placeholders |
| `vendas` / `venda_itens` | Snapshot comercial a partir de **pedido**, feedstock da simulação NFC-e |
| Permissões `pdv.*` | **Não existem** |

Não há testes de PDV — não há módulo para cobrir.

---

## 4. Integração cadastro ↔ PDV ↔ estoque ↔ fiscal

| Capacidade | Estado | Observação |
|------------|--------|------------|
| Cadastro → produtos no PDV | **Ausente** | Sem PDV |
| Venda → movimentação de estoque | **Ausente** | Saídas manuais em `/estoque` e `/estoque-gerencial` apenas |
| Separação fiscal e gerencial | **Parcial** | Dois ledgers + F12; **sem** composição de venda que separe linhas; sem flag “SKU só gerencial” |
| Itens gerenciais impedidos de XML/SEFAZ | **Parcial / política incompleta** | NFC-e exige `naturezaFiscal === "mercadoria"` no snapshot; **não** há gate explícito “estoque gerencial → fora do payload”. SEFAZ real bloqueada globalmente pelo registry, não por tipo de item |
| Permissões e validações de backend PDV | **Ausente** | Catálogo/estoque/financeiro/fiscal têm permissões; PDV não |

**Bloqueio estrutural:** o mesmo item comercial pode ter saldo em `itens.saldo_estoque` **e** em `estoque_gerencial_saldos` sem regra de qual debitar na venda.

---

## 5. NFC-e integrada ao PDV

Reuso das auditorias **CG-FISCAL-04A–04F** (dependências apenas; conteúdo normativo não repetido).

### 5.1 Matriz implementado × simulação × ausente

| # | Tema | Estado | Evidência resumida |
|---|------|--------|--------------------|
| 1 | Composição fiscal dos itens da venda | **Parcial / simulação** | Pedido → `vendas`/`venda_itens` → snapshot; **sem** composição a partir de PDV |
| 2 | Separação fiscal e gerencial | **Parcial** | Ledgers separados; filtro mercadoria na elegibilidade NFC-e; sem política gerencial→XML |
| 3 | Cálculo tributário e classificação | **Simulação** | `MotorNFe.calcularTributos` / literais aproximados; cadastro tem campos opcionais; não é motor RTC oficial (04F) |
| 4 | XML oficial NFC-e modelo 65 | **Simulação** | `nfce-puro.ts` gera `<NFCE_SIMULADA>`; declara que não é documento fiscal |
| 5 | Validação XSD oficial | **Ausente** | Sem pacote XSD no repositório (04F) |
| 6 | Assinatura digital A1 | **Infra parcial / simulação na NFC-e** | Custódia/inspeção A1 existem; NFC-e usa `AssinaturaSimulada` / digest demonstrativo |
| 7 | Comunicação e autorização SEFAZ | **Bloqueada / não ligada à NFC-e** | Registry recusa hosts SEFAZ reais; sem adapter de autorização NFC-e |
| 8 | Protocolo e persistência do retorno | **Simulação** | `documentos_fiscais` com status simulado; protocolo real não |
| 9 | DANFCE e QR Code | **Ausente** | HTML genérico de DANFE (pedido); CSC cadastrável mas sem QR NFC-e; sem DANFCE |
| 10 | Cancelamento e contingência | **Ausente** (NFC-e real) | Sem contigência offline NFC-e; cancel fiscal genérico não cobre NFC-e autorizada |
| 11 | Integração caixa / pagamentos / estoque | **Ausente** | Emissão simulada não abre caixa, não recebe pagamento de balcão nem debita estoque |

### 5.2 Arquivos NFC-e relevantes (não PDV)

| Papel | Arquivo |
|-------|---------|
| Simulação | `src/lib/nfce-simulacao.ts`, `src/lib/nfce-puro.ts` |
| Snapshot de venda | `src/lib/nfce-venda-snapshot.ts`, `nfce-venda-snapshot-core.ts` |
| Action fiscal | `src/app/(app)/fiscal/actions.ts` (`emitirNfceSimulada`) |
| Comunicação | `src/lib/fiscal-endpoint-registry.ts`, `fiscal-communication-*` |
| A1 / CSC | `fiscal-certificate-server.ts`, `fiscal-csc-server.ts` (infra; não NFC-e real) |

### 5.3 Dependências para homologação NFC-e (após PDV comercial)

Ordem mínima alinhada a 04A–04F + este diagnóstico:

1. Fechar **venda de balcão** com snapshot fiscal imutável (somente mercadoria classificada).  
2. Congelar contrato fiscal / RTC aprovado (04F) — sem completar cadastro por inferência.  
3. Gerador XML modelo **65** + XSD oficial versionado.  
4. Assinatura A1 (XMLDSig) + CSC/QR por ambiente.  
5. Autorização SEFAZ **homologação** → protocolo persistido.  
6. DANFCE a partir do XML autorizado.  
7. Cancelamento / contingência.  
8. Produção só com autorização explícita (hoje bloqueada).

**NFC-e real não deve preceder** o fechamento comercial do PDV nem a decisão de estoque.

---

## 6. Bloqueios reais

1. **Módulo PDV inexistente** — sem rota, carrinho, venda de balcão, permissões `pdv.*`.  
2. **Sem sessão de caixa** — F12/caixa placeholder; movimentos financeiros não são terminal.  
3. **Dois estoques sem regra de venda** — legado papelaria vs gerencial.  
4. **Categoria livre** — frágil para filtro/relatório.  
5. **Classificação fiscal opcional no cadastro** — NFC-e exige NCM/CFOP no snapshot; falha só na preparação/emissão.  
6. **NFC-e só simulada** — sem XML 65, XSD, A1 real, SEFAZ, DANFCE, QR.  
7. **Sem política “gerencial fora do payload”** além do filtro `mercadoria`.  
8. **Chave fiscal / A1/CSC** — infraestrutura de segredo ainda não provisionada operacionalmente (CG-FISCAL-05*); bloqueia cadastro A1/CSC, não o catálogo comercial.

---

## 7. Ordem mínima recomendada

1. **Decidir fonte de estoque da revenda** (legado `/estoque`, só gerencial, ou sincronização explícita).  
2. **Modelo de sessão de caixa** (terminal + operador + abertura obrigatória + fechamento com conferência).  
3. **PDV web mínimo** — busca ativos `produto_revenda`, carrinho, quantidade, desconto, pagamentos, finalização → registro único de venda.  
4. **Commit atômico** — pagamento + débito de estoque (ledger escolhido) + movimento de caixa; estorno/cancelamento.  
5. **Histórico e relatórios** de PDV/caixa (antes do fiscal).  
6. **Composição fiscal da venda** — só mercadoria classificada no snapshot NFC-e; bloquear/separar linhas não fiscais/gerenciais.  
7. **NFC-e oficial** (contrato 04F → XML 65 → XSD → A1 → CSC/QR → SEFAZ homolog → protocolo → DANFCE).  
8. Produção SEFAZ somente com nova autorização.

Não criar segunda tela de catálogo. Não duplicar motor de estoque. Não transmitir nesta fase.

---

## 8. Resumo executivo para o PO

| Pergunta | Resposta |
|----------|----------|
| Dá para cadastrar produto de papelaria hoje? | **Sim** — CRUD comercial com barras, preços e fiscal opcional |
| Dá para vender no PDV hoje? | **Não** — PDV não existe |
| A venda baixa estoque automaticamente? | **Não** |
| NFC-e do PDV está pronta? | **Não** — só simulação em fluxo de pedido/venda |
| O que falta primeiro? | Regra de estoque + caixa + PDV comercial; fiscal oficial depois |

**Parado após o diagnóstico. Aguardando auditoria e aprovação do PO.**  
Nenhuma correção foi implementada nesta sprint.
