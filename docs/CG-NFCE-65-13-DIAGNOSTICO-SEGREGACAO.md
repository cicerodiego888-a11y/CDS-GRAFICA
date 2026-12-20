# CG-NFCE-65-13 — DIAGNÓSTICO DA SEGREGAÇÃO FISCAL E GERENCIAL

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico técnico somente leitura  
**Status:** diagnóstico concluído. Nenhuma implementação autorizada.

Esta sprint audita como o CDS Gráfica trata produtos, estoques, itens de venda, pagamentos, composição fiscal e a preparação da NFC-e modelo 65. Nenhum arquivo de código, schema, migration, banco, PDV, caixa, pagamento ou motor fiscal foi alterado. XML oficial não foi gerado. Documento não foi transmitido à SEFAZ. Snapshot histórico não foi modificado.

O CDS não define tributação. O cliente define a tributação com o contador. O CDS registra, preserva, processa e transmite o que estiver informado, depois da validação fiscal. A forma de pagamento, isolada, não é fundamento automático para dispensar emissão fiscal. A separação desejada pelo cliente nesta sprint não é tratada como legalmente permitida.

Nenhum NCM, CFOP, CST, CSOSN, CEST, `cClassTrib` ou alíquota foi inventado.

**Legenda de cada achado**

| Marca | Significado |
|-------|-------------|
| EXISTENTE E COMPROVADO | Comportamento lido no código atual |
| PARCIAL | Existe estrutura ou regra, sem cobrir o requisito de segregação |
| AUSENTE | Não há persistência, contrato ou regra para o requisito |
| NÃO COMPROVADO | Não houve prova suficiente nesta leitura, ou o ponto depende de validação externa |

Documentos anteriores foram usados só como ponteiro. Cada afirmação abaixo foi reconferida no código atual quando o ponto era necessário a esta sprint. O diagnóstico de pagamentos CG-NFCE-65-12B ficou parcialmente defasado depois da CG-NFCE-65-12E: `valor_recebido`, `troco` e `ordem` hoje são persistidos. A quantidade fiscal, o F12 e a ausência de XML oficial já tinham sido registrados em CG-NFCE-65-10 e CG-NFCE-65-11; esta sprint reconferiu esses pontos porque eles entram na segregação.

---

## 1. Resumo executivo

O PDV finaliza a venda comercial em uma transação. Preço, estoque, pagamentos e caixa são recalculados e gravados no servidor. A venda nasce `confirmada`, com `fiscal_status = nao_emitido`, `emitir_fiscal = false` e `f12_ativo_snapshot = false`.

Não existe classificação por item entre fiscal e gerencial. `natureza_fiscal` distingue mercadoria de serviço. F12 distingue o modo da sessão de caixa, não o destino de cada item. O PDV baixa somente `estoque_gerencial_saldos`. Há também `estoque_saldos` com contexto `fiscal` ou `gerencial`, e esse ledger não é o estoque operacional do PDV.

Os pagamentos ligam-se à venda. Não há vínculo entre pagamento e item. A soma dos valores aplicados precisa igualar o total comercial. O caixa registra o valor aplicado. Em dinheiro, `valor_recebido` e `troco` são históricos do recebimento e não rateiam item.

A preparação e a composição da NFC-e leem o snapshot histórico da venda PDV e aceitam a venda inteira ou recusam a venda inteira. Não há filtro por item gerencial, porque esse atributo não existe. A composição copia os totais comerciais da venda. Pagamento, F12 e `emitir_fiscal` não entram nessa leitura.

Há uma biblioteca F×NF fail-closed, isolada, herdada do CDS Sistemas. Ela não é chamada pela finalização do PDV nem pela composição da NFC-e. O motor de distribuição correspondente pode fracionar quantidade e valor. Esse comportamento conflita com a exigência desta sprint de preservar produtos inteiros.

Com F12 gerencial, a venda em dinheiro ou mista fecha no caixa e não emite NFC-e. Com F12 fiscal, a finalização é recusada porque o motor fiscal ainda não está integrado. Nenhum dos dois cenários desta sprint pode ser representado hoje como seleção de itens inteiros para tratamento fiscal.

A emissão oficial da NFC-e modelo 65 a partir da venda PDV não está implementada. O XML existente é simulação de pedido, ou XML demonstrativo de NF-e e NFS-e. Mesmo assim, a composição atual já deixaria um item gerencial entrar no conjunto fiscal futuro se esse item estiver snapshotado como mercadoria com NCM e CFOP.

A segregação por item só pode ser desenhada depois de validação jurídica e tributária. Sem essa validação, o CDS não deve omitir item da NFC-e por forma de pagamento, por desejo comercial ou por modo gerencial da sessão.

---

## 2. Arquivos e componentes inspecionados

### Schema e persistência

- `src/db/schema.ts` — `itens`, `pdv_caixa_sessoes`, `vendas`, `venda_itens`, `pagamentos_recebimentos`, `pagamentos_recebimento_alocacoes`, `movimentos_caixa`, `documentos_fiscais`, `estoque_saldos`, `estoque_movimentos`, `estoque_gerencial_saldos`, `estoque_gerencial_movimentos`

### PDV, F12, caixa e pagamentos

- `src/app/api/pdv/vendas/finalizar/route.ts` — `POST`
- `src/lib/pdv-venda-finalizar.ts` — `validarPagamentosPdv`, `dadosHistoricosPagamentoPdv`
- `src/lib/pdv-venda-finalizar-db.ts` — `repositorioCarrinhoPdvTx`, `validarEstoqueGerencialTx`, persistência da venda
- `src/lib/pdv-carrinho.ts` — `calcularCarrinhoPdv`, `ItemCarrinhoCalculado`
- `src/lib/pdv-carrinho-db.ts` — saldo gerencial
- `src/lib/pdv-produtos.ts` — `classificarItemParaPdv`
- `src/lib/pdv-produtos-db.ts` — saldo gerencial na busca
- `src/lib/pdv-f12.ts` — `modoDeF12`, `consultarEstadoF12`, `alterarEstadoF12`
- `src/lib/pdv-f12-ui.ts` — `bloqueioFinalizacaoPorF12`
- `src/components/pdv-operacao.tsx` — modo F12 da sessão e bloqueio da venda
- `src/components/pdv-pagamento.tsx` — formas e `valorEntregue`
- `src/lib/pdv-ui-finalizacao.ts` — payload comercial
- `src/lib/pdv-snapshot-emitente.ts` — snapshot do emitente e do regime
- `src/lib/caixa-fechamento-ui-db.ts` — totais do fechamento
- `src/lib/utils.ts` — `FORMAS_PAGAMENTO_PADRAO`

### Estoque

- `src/lib/estoque-gerencial.ts` — recusa de fonte fiscal
- `src/lib/estoque-gerencial-movimentacao.ts` — baixa gerencial
- `src/lib/estoque-operacao-tx.ts` — ledger `estoque_saldos` por contexto

### Preparação, composição e motores fiscais

- `src/lib/nfce-venda-snapshot.ts` — `lerSnapshotFiscalVendaPdv`, `prepararVendaPdvParaNfce`
- `src/lib/nfce-venda-snapshot-core.ts` — `montarSnapshotFiscalVendaPdv`
- `src/lib/nfce-composicao.ts` — `comporVendaPdvParaNfce`
- `src/lib/nfce-composicao-core.ts` — `comporItensNfceDoSnapshot`
- `src/lib/nfce-puro.ts` — `MotorNFce.gerarXml`
- `src/lib/nfce-simulacao.ts` — simulação a partir de pedido
- `src/lib/fiscal.ts` — motores NF-e e NFS-e
- `src/app/(app)/fiscal/actions.ts` — emissão demonstrativa por pedido
- `src/lib/fiscal-segregar-documento.ts` — `segregarItensParaDocumentoFiscal`, `assertConjuntoFiscalIsolado`
- `src/lib/fiscal-distribuicao-fxnf.ts` — distribuição F×NF com parcelas
- `src/lib/fiscal-communication-service.ts` — transporte HTTP genérico
- `tests/nfce-composicao.test.mjs`
- `tests/fiscal-transporte-fxnf-isolamento.test.mjs`
- `tests/f12-02.test.mjs`

### Documentos reconsultados, sem reabrir auditorias já encerradas

- `docs/F12-01-DIAGNOSTICO-ERP-PDV.md`
- `docs/F12-02-RELATORIO.md`
- `docs/CG-NFCE-65-09-RELATORIO.md`
- `docs/CG-NFCE-65-10-DIAGNOSTICO-XML.md`
- `docs/CG-NFCE-65-11-DECISOES-REGRAS-FISCAIS.md`
- `docs/CG-NFCE-65-12B-DIAGNOSTICO-PAGAMENTOS.md`
- `docs/CG-NFCE-65-12E-RELATORIO.md`

Esta sprint não consultou o banco oficial. A prova é o código e o schema. O estado das linhas históricas no banco ficou **NÃO COMPROVADO** nesta leitura.

---

## 3. Funcionamento atual comprovado

### 3.1 Cadastro do produto

| Achado | Classificação |
|--------|----------------|
| `itens` guarda preço, unidade, NCM, CFOP, CST, CSOSN, origem, CEST, alíquotas, CST IBS/CBS, `cClassTrib` e `natureza_fiscal` | EXISTENTE E COMPROVADO |
| `natureza_fiscal` padrão `mercadoria`; o comentário do schema associa mercadoria a NF-e e serviço a NFS-e | EXISTENTE E COMPROVADO |
| Campo de catálogo que marque o produto como fiscal ou gerencial | AUSENTE |
| `produto_revenda` e `tipo` classificam origem comercial no PDV, não destino fiscal | EXISTENTE E COMPROVADO |

`classificarItemParaPdv` devolve `produto_comercial`, `produto_grafico` ou `servico_grafico`. Essa origem vai para o carrinho e para `detalhe_calculo_snapshot.observacao` no formato `pdv:<origem>`. Ela não decide se o item entra na NFC-e.

### 3.2 Estoque fiscal e estoque gerencial

| Achado | Classificação |
|--------|----------------|
| `estoque_gerencial_saldos` e `estoque_gerencial_movimentos` formam o ledger gerencial do PDV | EXISTENTE E COMPROVADO |
| Busca, carrinho e finalização do PDV leem e baixam somente esse ledger | EXISTENTE E COMPROVADO |
| `estoque_saldos` e `estoque_movimentos` aceitam `contexto` `fiscal` ou `gerencial` | EXISTENTE E COMPROVADO |
| O PDV baixa `estoque_saldos` na finalização | AUSENTE |
| Separação operacional, no PDV, entre quantidade fiscal e quantidade gerencial do item vendido | AUSENTE |
| Equivalência oficial entre `estoque_gerencial_*` e o contexto gerencial de `estoque_saldos` | NÃO COMPROVADO |

`montarIdentidadeSaldoGerencial` recusa natureza fiscal, contexto fiscal e saldo fiscal. A baixa gerencial recusa fonte fiscal. O PDV trata o estoque da venda como gerencial e não consulta o saldo fiscal.

`venda_itens` guarda somente a quantidade comercial em `quantidade_snapshot`. Não há `quantidade_fiscal` nem `valor_fiscal` na venda.

### 3.3 F12 e modo da sessão

| Achado | Classificação |
|--------|----------------|
| F12 é estado da sessão de caixa: `pdv_caixa_sessoes.f12_ativo` | EXISTENTE E COMPROVADO |
| `modoDeF12(true)` é `fiscal`; `modoDeF12(false)` é `gerencial` | EXISTENTE E COMPROVADO |
| A finalização lê o F12 da sessão bloqueada e ignora `f12Ativo` do corpo | EXISTENTE E COMPROVADO |
| F12 ligado recusa a venda com `F12_MOTOR_FISCAL_PENDENTE` | EXISTENTE E COMPROVADO |
| Venda gravada recebe `f12_ativo_snapshot = false` e `emitir_fiscal = false` | EXISTENTE E COMPROVADO |
| F12 classifica item a item | AUSENTE |
| Snapshot da NFC-e lê `f12_ativo_snapshot` ou `emitir_fiscal` | AUSENTE |

A interface mostra `F12 Fiscal` ou `F12 Gerencial` e impede a finalização quando o modo é fiscal ou desconhecido. O juiz oficial continua sendo o backend.

O contrato F12-01 previa venda mista no modo fiscal, com item somente gerencial fora do documento. Esse contrato não está implementado no PDV atual. A venda só ocorre com F12 desligado, e toda venda gravável hoje é comercial sem emissão.

### 3.4 Finalização comercial da venda

Sequência lida em `finalizar` / `persistir` de `pdv-venda-finalizar-db.ts`:

1. Bloqueia terminal e sessão de caixa.
2. Lê o F12 oficial. Se estiver ligado, recusa.
3. Recalcula o carrinho no servidor.
4. Valida pagamentos contra o total recalculado.
5. Valida saldo gerencial.
6. Copia do cadastro atual os campos fiscais para o snapshot do item.
7. Grava a venda, os itens, os recebimentos, os movimentos de caixa e as baixas gerenciais.
8. Devolve `fiscalStatus: nao_emitido`.

| Achado | Classificação |
|--------|----------------|
| Preço, descrição, quantidade e total do item vêm do recálculo do servidor | EXISTENTE E COMPROVADO |
| Snapshot tributário do item é copiado do cadastro no instante da venda | EXISTENTE E COMPROVADO |
| Snapshot de destino fiscal ou gerencial do item | AUSENTE |
| A venda PDV grava todos os itens do carrinho, inclusive serviço | EXISTENTE E COMPROVADO |
| Serviço gráfico não baixa estoque | EXISTENTE E COMPROVADO |

A preparação da NFC-e recusa serviço depois, na leitura. A venda comercial já está gravada.

### 3.5 Pagamentos, valor aplicado, valor recebido e troco

| Achado | Classificação |
|--------|----------------|
| `pagamentos_recebimentos` liga-se a `venda_id` ou a `pedido_id`, nunca aos dois | EXISTENTE E COMPROVADO |
| Coluna de item no recebimento | AUSENTE |
| `pagamentos_recebimento_alocacoes` liga recebimento a pedido e conta a receber, não a item de venda PDV | EXISTENTE E COMPROVADO |
| Formas comerciais: Dinheiro, PIX, Cartão de crédito, Cartão de débito, Transferência, Boleto | EXISTENTE E COMPROVADO |
| Soma dos valores aplicados precisa ser exatamente o total da venda | EXISTENTE E COMPROVADO |
| Troco e valor entregue só em Dinheiro | EXISTENTE E COMPROVADO |
| Persistência de `valor`, `valor_recebido`, `troco` e `ordem` | EXISTENTE E COMPROVADO |
| `movimentos_caixa.valor` recebe o valor aplicado, não o valor entregue | EXISTENTE E COMPROVADO |
| Fechamento de caixa soma movimentos da sessão por forma | EXISTENTE E COMPROVADO |
| Código fiscal de pagamento (`tPag`) | AUSENTE |
| Rateio de pagamento por item | AUSENTE |

`validarPagamentosPdv` calcula o troco só quando `valorEntregue` é informado. Sem valor entregue, o troco oficial fica zero. `dadosHistoricosPagamentoPdv` grava, em dinheiro, o valor entregue em `valor_recebido` quando ele existe. Nas demais formas, `valor_recebido` recebe o valor aplicado e `troco` fica `0.00`.

O comentário em `PagamentoPdvEntrada` ainda diz que `valorEntregue` não é persistido em coluna extra. Esse comentário está defasado em relação à gravação atual de `valor_recebido` e `troco`.

O caixa fecha pelo valor aplicado. O troco não entra como saída separada no movimento da venda: a entrada de caixa é o valor que quitou a venda.

### 3.6 Preparação e composição da NFC-e

| Achado | Classificação |
|--------|----------------|
| `prepararVendaPdvParaNfce` lê venda PDV confirmada, origem `pdv`, `pedido_id` nulo, em transação somente leitura | EXISTENTE E COMPROVADO |
| A leitura usa snapshot histórico e não completa NCM ou CFOP pelo cadastro atual | EXISTENTE E COMPROVADO |
| Item serviço, item que não é mercadoria, NCM ausente ou CFOP ausente recusam a venda inteira | EXISTENTE E COMPROVADO |
| `comporItensNfceDoSnapshot` mapeia todos os itens do snapshot | EXISTENTE E COMPROVADO |
| A composição recusa conjunto cujo tamanho difere do snapshot | EXISTENTE E COMPROVADO |
| Os totais da composição são os totais comerciais da venda | EXISTENTE E COMPROVADO |
| Filtro por item gerencial, F12, pagamento ou `emitir_fiscal` | AUSENTE |
| Conferência de que a soma dos itens iguala o total do cabeçalho | AUSENTE |
| Ligação da composição a uma rota de emissão da venda PDV | AUSENTE |
| Pagamentos no snapshot ou na composição | AUSENTE |

`comporVendaPdvParaNfce` só é chamada pelos testes e pelo próprio módulo. Não há tela nem action de PDV que a dispare.

A preparação não soma `total_snapshot` dos itens contra `total_snapshot` da venda. Hoje isso não abre uma seleção parcial, porque a composição exige todos os itens. Qualquer seleção futura que copie o cabeçalho comercial sem recalcular o total fiscal produziria divergência.

### 3.7 XML, simulação e SEFAZ

| Achado | Classificação |
|--------|----------------|
| XML oficial da NFC-e 65 a partir da composição da venda PDV | AUSENTE |
| `MotorNFce.gerarXml` produz `NFCE_SIMULADA`, não transmitida | EXISTENTE E COMPROVADO |
| Se o item não traz CFOP, o XML simulado usa `cfopPadrao` ou `5102` | EXISTENTE E COMPROVADO |
| `emitirNfceSimulada` lê pedido e cadastro atual, exige só mercadorias e inclui todos os itens do pedido | EXISTENTE E COMPROVADO |
| A simulação de pedido usa `cfopPadrao` da empresa ou `5101` | EXISTENTE E COMPROVADO |
| `emitirDocumentoAction` emite NF-e ou NFS-e de pedido e pode aplicar CFOP padrão | EXISTENTE E COMPROVADO |
| `documentos_fiscais` pode guardar XML e `venda_id` | PARCIAL |
| Transmissão oficial da NFC-e 65 da venda PDV | AUSENTE |
| Item gerencial alcança hoje um XML oficial enviado à SEFAZ pela pipeline PDV | NÃO COMPROVADO |

Nesta sprint nenhum XML foi gerado e nenhuma chamada à SEFAZ foi feita. A conclusão operacional é: a pipeline oficial da venda PDV ainda não transmite. O risco de vazamento já existe no contrato da composição e nos caminhos simulados ou de pedido, que não conhecem item gerencial.

A composição atual exige NCM e CFOP históricos e recusa ausência. O XML simulado ainda admite CFOP padrão. Esses dois caminhos não são equivalentes.

### 3.8 Biblioteca F×NF isolada

| Achado | Classificação |
|--------|----------------|
| `fiscal-segregar-documento.ts` separa itens com classificação explícita e parcela de motor | EXISTENTE E COMPROVADO |
| Classificação ausente veta o item | EXISTENTE E COMPROVADO |
| `assertConjuntoFiscalIsolado` recusa item não fiscal no conjunto fiscal | EXISTENTE E COMPROVADO |
| Uso dessa biblioteca na finalização do PDV | AUSENTE |
| Uso dessa biblioteca na preparação ou na composição da NFC-e | AUSENTE |
| `fiscal-distribuicao-fxnf.ts` calcula `quantidade_fiscal` e `valor_fiscal` | EXISTENTE E COMPROVADO |
| Ligação do distribuidor ao PDV | AUSENTE |
| O distribuidor preserva sempre o produto inteiro, sem parcela | AUSENTE |

A segregação isolada exige parcela de motor com quantidade fiscal e valor fiscal positivos. O distribuidor pode partir quantidade e valor entre fiscal e não fiscal. Essa biblioteca não pode ser ligada ao PDV como se já atendesse a regra de produto inteiro.

O teste F12-02 confirma que `pdv-venda-finalizar-db.ts` não importa `fiscal-distribuicao-fxnf`.

### 3.9 Separação entre comercial, financeiro e fiscal

| Camada | O que o sistema grava hoje | Classificação |
|--------|----------------------------|----------------|
| Comercial | venda, itens, quantidades, preços, totais, snapshots de cadastro | EXISTENTE E COMPROVADO |
| Financeiro | recebimentos da venda, valor aplicado, valor recebido, troco, ordem, movimentos de caixa | EXISTENTE E COMPROVADO |
| Fiscal da NFC-e PDV | preparação e composição em memória, sem documento oficial | PARCIAL |
| Destino fiscal ou gerencial do item | nenhum campo | AUSENTE |
| Obrigação de emitir | não decidida pelo sistema; F12 fiscal só bloqueia a venda | PARCIAL |

Pagamento, classificação do item e obrigação fiscal são camadas distintas. Hoje só a camada comercial e a financeira fecham a venda. A camada fiscal da NFC-e PDV ainda não emite. A classificação gerencial do item não existe.

---

## 4. Análise dos dois cenários

Os dois cenários foram confrontados com o código atual. Nenhum deles foi executado no PDV nem no banco.

### 4.1 Cenário A — venda totalmente em dinheiro

Exemplo: venda de R$ 40,00, integralmente em dinheiro. O cliente deseja registrar determinados itens como gerenciais e não fiscais.

#### O que o sistema faz hoje

1. Com F12 gerencial, o operador monta o carrinho. Cada item entra com quantidade e preço comerciais. Não há marca fiscal ou gerencial no item.
2. O pagamento é uma ou mais linhas da venda. Em dinheiro, o valor aplicado precisa completar R$ 40,00. Se o cliente entregar mais, o servidor calcula o troco. O caixa recebe R$ 40,00 aplicados.
3. Todos os itens físicos baixam estoque gerencial. Todos os itens são snapshotados com natureza, NCM, CFOP e demais campos copiados do cadastro.
4. A venda fecha `nao_emitido`. Não há NFC-e.
5. Com F12 fiscal, a venda nem é gravada.

| Pergunta do cenário | Resultado | Classificação |
|---------------------|-----------|----------------|
| A venda em dinheiro pode ser registrada | sim, no modo gerencial | EXISTENTE E COMPROVADO |
| O dinheiro dispensa, sozinho, a emissão fiscal | o sistema não emite hoje; isso não prova dispensa legal | NÃO COMPROVADO |
| Alguns itens podem ser marcados gerenciais e outros fiscais | não | AUSENTE |
| Itens gerenciais ficam fora de uma futura NFC-e | a composição atual levaria todos os itens mercadoria elegíveis | AUSENTE |
| O caixa fecha os R$ 40,00 | sim, pelo valor aplicado | EXISTENTE E COMPROVADO |
| Estoque fiscal é baixado | não | AUSENTE |

#### Controles que faltariam, se a segregação viesse a ser autorizada

- Destino explícito por item, gravado no snapshot da venda.
- Proibição de inferir esse destino a partir de dinheiro.
- Composição da NFC-e somente com itens de destino fiscal, produtos inteiros.
- Total do documento igual à soma desses itens, não ao total comercial da venda.
- Recusa se algum item estiver sem destino.
- Recusa se item gerencial aparecer no conjunto fiscal.
- Conferência posterior entre caixa, venda comercial e documento fiscal.
- Validação do contador sobre a obrigação de documentar cada item.

Hoje o cenário A é uma venda comercial integral em dinheiro, sem emissão. Ele não é uma segregação fiscal por item.

### 4.2 Cenário B — pagamentos mistos

Exemplo:

- Caderno: R$ 25,00
- Canetas e lápis: R$ 15,00
- PIX: R$ 20,00
- Dinheiro: R$ 20,00

O cliente deseja o caderno inteiro no tratamento fiscal, complementar R$ 5,00 em dinheiro, e deixar os demais itens gerenciais.

#### O que o sistema faz hoje

1. O total comercial é R$ 40,00, se o servidor recalcular 25 + 15.
2. PIX R$ 20,00 e dinheiro R$ 20,00 fecham a venda, porque a soma aplicada é R$ 40,00.
3. Cada pagamento fica ligado à venda. O PIX não fica ligado ao caderno. O dinheiro não fica ligado aos R$ 5,00 do caderno nem aos R$ 15,00 dos demais itens.
4. Os dois itens são snapshotados por inteiro. Não há fração fiscal do caderno, e também não há seleção do caderno inteiro.
5. O caixa registra PIX R$ 20,00 e dinheiro R$ 20,00. O fechamento não conhece item fiscal.
6. A composição, se chamada depois, exigiria os dois itens, desde que ambos fossem mercadoria com NCM e CFOP. O total copiado seria R$ 40,00.

| Pergunta do cenário | Resultado | Classificação |
|---------------------|-----------|----------------|
| A venda mista de R$ 40,00 fecha no financeiro | sim | EXISTENTE E COMPROVADO |
| O caderno pode ser selecionado inteiro para a NFC-e | não | AUSENTE |
| Canetas e lápis podem ficar gerenciais na mesma venda | não | AUSENTE |
| O complemento de R$ 5,00 em dinheiro pode ser amarrado ao caderno | não | AUSENTE |
| A arquitetura atual separa sem fracionar produto | não há separação; o produto já é gravado inteiro | PARCIAL |
| O fechamento financeiro seria preservado numa seleção futura | o caixa atual fecha a venda inteira; o documento fiscal ainda não existe | PARCIAL |
| PIX ou dinheiro decidem o destino fiscal do item | o sistema não usa pagamento para classificar item | EXISTENTE E COMPROVADO |

#### Leitura financeira do exemplo, sem convertê-la em regra fiscal

No desejo do cliente, o caderno permanece R$ 25,00 inteiros. Os R$ 5,00 em dinheiro seriam complemento de pagamento, não fração do caderno. Canetas e lápis permaneceriam R$ 15,00 inteiros.

Essa conta comercial é representável como:

- total comercial: R$ 40,00
- total eventualmente documental: R$ 25,00, se e somente se a norma autorizar documento só com o caderno
- total gerencial comercial remanescente: R$ 15,00
- pagamentos da venda: PIX R$ 20,00 + dinheiro R$ 20,00

O sistema atual não grava o total documental nem o total gerencial. Também não grava quais meios quitaram o documento. Inventar agora que a NFC-e levaria PIX R$ 20,00 + dinheiro R$ 5,00 seria regra fiscal não validada.

A arquitetura atual preserva o produto inteiro porque não parte quantidade nem valor do item. Ela não permite a separação pedida. Fracionar o caderno para “fechar” R$ 20,00 de PIX violaria a exigência de produto inteiro e não tem suporte no PDV.

#### Fechamento financeiro

O fechamento atual exige que os pagamentos quitem a venda comercial. Essa regra deve permanecer na camada financeira. A eventual NFC-e não pode reescrever `pagamentos_recebimentos`, `movimentos_caixa` nem o total da venda. Qualquer grupo de pagamento do XML precisará de contrato próprio, lido do histórico da venda, e de mapa aprovado pelo contador.

Se o documento fiscal futuro tiver total diferente do total comercial, o caixa continuará mostrando R$ 40,00. A conciliação precisará de relatório próprio. Sem esse relatório, haverá divergência aparente entre caixa e documento.

---

## 5. Lacunas técnicas identificadas

| Lacuna | Classificação |
|--------|----------------|
| Destino fiscal ou gerencial por item, no catálogo e no snapshot da venda | AUSENTE |
| Distinção explícita entre `natureza_fiscal` e destino do item na NFC-e | AUSENTE |
| Quantidade e valor fiscais históricos por item | AUSENTE |
| Seleção de subconjunto de itens na composição | AUSENTE |
| Totais fiscais separados dos totais comerciais | AUSENTE |
| Leitura dos pagamentos na preparação ou na composição | AUSENTE |
| Vínculo pagamento-item | AUSENTE |
| Mapa aprovado de forma comercial para código fiscal | AUSENTE |
| Motor fiscal integrado ao PDV com F12 ligado | AUSENTE |
| Persistência do modo F12 real no snapshot da venda gravável | PARCIAL |
| Baixa de estoque fiscal na venda PDV | AUSENTE |
| Mapa oficial entre os dois ledgers de estoque | NÃO COMPROVADO |
| Uso da biblioteca F×NF na composição da NFC-e | AUSENTE |
| Bloqueio de item gerencial no XML oficial da venda PDV | AUSENTE |
| XML oficial, assinatura e transmissão da NFC-e 65 a partir da venda PDV | AUSENTE |
| Validação de soma dos itens contra o cabeçalho na preparação | AUSENTE |
| Relatório de conciliação caixa × venda × documento | AUSENTE |
| Recusa de emissão quando `fiscal_status` já não for `nao_emitido` | AUSENTE |
| Leitura de `emitir_fiscal` e `f12_ativo_snapshot` na preparação | AUSENTE |
| Tratamento de vendas já gravadas, sem destino por item | AUSENTE |

`f12_ativo_snapshot` existe na tabela e a venda gravável recebe `false`, inclusive porque F12 ligado impede a gravação. O campo ainda não representa uma venda fiscal real.

---

## 6. Riscos fiscais, financeiros e operacionais

### 6.1 Fiscais

- Tratar F12 gerencial, ou venda sem NFC-e, como dispensa legal de documento. **NÃO COMPROVADO** como permissão.
- Tratar dinheiro, ou qualquer forma, como critério automático para deixar item fora da NFC-e.
- Deixar item gerencial entrar na composição porque ele é mercadoria com NCM e CFOP.
- Usar quantidade comercial como quantidade fiscal sem decisão expressa. A CG-NFCE-65-11 já registrou essa pendência; ela continua aberta.
- Completar CFOP pelo padrão da empresa ou por `5101`/`5102` nos caminhos que ainda fazem isso.
- Levar o total comercial da venda para um documento que contenha só parte dos itens.
- Montar pagamento fiscal com texto comercial, sem mapa aprovado.
- Reabrir cadastro atual para corrigir snapshot histórico.
- Ligar o distribuidor F×NF e fracionar produto contra a regra desta sprint.
- Presumir que a segregação pedida pelo cliente é permitida.

### 6.2 Financeiros

- Ratear pagamento por item e alterar o fechamento do caixa.
- Usar valor entregue ou troco como valor da venda.
- Fazer o documento fiscal herdar PIX R$ 20,00 e dinheiro R$ 20,00 quando o total documental for outro, sem regra aprovada.
- Divergência entre `total_snapshot` da venda e `valor_total` do documento, sem trilha de conciliação.
- Reprocessar venda e duplicar recebimento. A finalização atual tem chave de idempotência; uma emissão futura precisará da própria.

### 6.3 Operacionais

- Operador marcar item como gerencial na tela sem persistência no servidor.
- F12 da sessão ser lido como classificação de todos os itens.
- Venda mista com serviço continuar recusada por inteiro, enquanto a segregação gerencial ainda não existe. São recusas diferentes.
- Estoque gerencial negativo ou saldo fiscal ignorado, se a baixa fiscal for ligada sem mapa de ledger.
- Snapshot alterado depois da venda para incluir ou retirar item do documento.
- Caminho de simulação de pedido ser confundido com NFC-e da venda PDV.

### 6.4 Duplicidade, snapshot e caixa

| Risco | Situação atual | Classificação |
|-------|----------------|----------------|
| Duplicar venda comercial | a finalização usa idempotência por empresa e chave | EXISTENTE E COMPROVADO |
| Duplicar NFC-e da venda PDV | emissão oficial ainda não existe | AUSENTE |
| Alterar snapshot depois da venda pela preparação | a leitura é somente leitura e não atualiza a venda | EXISTENTE E COMPROVADO |
| Completar snapshot pelo cadastro atual | a preparação recusa NCM ou CFOP ausente | EXISTENTE E COMPROVADO |
| Divergência caixa × documento | documento oficial da venda PDV ainda não é gerado; o risco nasce na emissão futura | PARCIAL |
| Item gerencial no XML oficial SEFAZ | transmissão oficial PDV ausente; composição atual não filtra item gerencial | PARCIAL |

---

## 7. Proteções necessárias para impedir que itens gerenciais cheguem à SEFAZ

Estas proteções são requisitos futuros. Nenhuma foi implementada nesta sprint.

1. Destino do item explícito e fail-closed. Ausência de destino recusa a composição. Destino gerencial impede o item no conjunto fiscal.
2. Snapshot do destino no instante da venda. A emissão lê o histórico. O cadastro atual não reclassifica venda antiga.
3. Composição somente com itens de destino fiscal, identificados por `venda_item_id`. Qualquer item fora desse conjunto recusa o documento.
4. `assert` final, no montador do XML, relendo o snapshot e recusando item gerencial, item sem destino e item estranho à venda.
5. Totais do documento iguais à soma dos itens fiscais selecionados. Cabeçalho comercial da venda não pode ser copiado quando o conjunto fiscal for menor.
6. Pagamento não classifica item. Forma de pagamento não autoriza exclusão.
7. F12 da sessão não substitui o destino do item. F12 gerencial não pode ser a única barreira, porque a preparação atual nem lê F12.
8. Produto inteiro. Quantidade e valor do item entram por inteiro ou ficam de fora por inteiro, salvo decisão normativa posterior que autorize outra regra.
9. Biblioteca F×NF isolada só pode ser reaproveitada depois de revisão. O distribuidor que fraciona quantidade não atende esta regra.
10. XML oficial só nasce da composição já isolada. Simulação de pedido, CFOP padrão e cadastro atual ficam fora desse caminho.
11. Transmissão só ocorre depois do isolamento. Falha de isolamento aborta antes de assinar ou enviar.
12. Venda já autorizada não recompõe itens. Nova tentativa relê o documento, não o carrinho.
13. Item serviço continua fora da NFC-e. Serviço e item gerencial são recusas distintas.
14. Teste negativo obrigatório: venda com item gerencial e item fiscal; o XML candidato contém só o fiscal; a presença do gerencial falha o teste.
15. Nenhuma proteção desta lista autoriza omitir item cuja emissão a norma exigir.

Hoje a única barreira real contra a SEFAZ, na venda PDV, é a ausência da emissão oficial. Essa barreira some quando o XML for ligado, se a composição continuar levando todos os itens.

---

## 8. Proposta de arquitetura futura, sem implementação

A proposta abaixo é técnica. Ela só vale depois da validação normativa da seção 10 e da aprovação do PO.

### 8.1 Três decisões independentes

| Decisão | Pergunta | Quem decide |
|---------|----------|-------------|
| Pagamento | Como o cliente pagou a venda | Operação comercial; o CDS registra |
| Destino do item | Se aquele item, inteiro, entra no documento fiscal | Regra aprovada pelo contador e pelo PO; o CDS só aplica |
| Obrigação fiscal | Se a operação exige NFC-e, e com quais itens | Norma e contador; o CDS não infere pela forma de pagamento |

O pagamento quita a venda. O destino do item alimenta o documento. A obrigação fiscal não nasce do meio de pagamento.

### 8.2 Modelo sugerido

- A venda comercial continua íntegra: todos os itens, todos os pagamentos, todo o caixa, toda a baixa gerencial já existente.
- Cada `venda_itens` recebe, no futuro, um destino histórico explícito, por exemplo fiscal ou gerencial, definido por regra aprovada. O nome final do campo fica para a sprint de modelo.
- Item sem destino histórico não alimenta NFC-e.
- A composição seleciona somente itens de destino fiscal, por `venda_item_id`, com quantidade e valor comerciais históricos do item inteiro.
- O documento guarda totais próprios. A venda guarda totais comerciais.
- Os pagamentos continuam na venda. O XML lê os recebimentos históricos e aplica somente o mapa fiscal aprovado. O rateio do meio de pagamento no documento, se a norma exigir, é contrato fiscal separado e não reescreve o caixa.
- Estoque fiscal só entra depois do mapa oficial dos ledgers. Até lá, o PDV não deve baixar `estoque_saldos` por improviso.
- F12 permanece modo de sessão. No modo fiscal, a venda mista só ocorre se a norma e o PO autorizarem destinos diferentes na mesma venda.
- A biblioteca `fiscal-segregar-documento.ts` pode inspirar o fail-closed. Ela não deve ser ligada no estado atual, porque exige parcela de motor e o distribuidor fraciona item.

### 8.3 Invariantes

- Soma dos pagamentos aplicados = total comercial.
- Soma dos itens comerciais = total comercial.
- Soma dos itens do documento = total do documento.
- Item do documento pertence à venda e tem destino fiscal histórico.
- Item gerencial não aparece no XML.
- Snapshot não é reescrito na emissão.
- Produto não é fracionado para ajustar pagamento.
- Dinheiro, PIX ou qualquer forma não alteram o destino do item.

### 8.4 O que esta arquitetura recusa

- Escolher itens fiscais pelo valor do PIX ou do dinheiro.
- Completar R$ 5,00 do cenário B partindo o caderno.
- Usar o total da venda como `vNF` quando o documento tiver menos itens.
- Tratar a ausência de emissão atual como regra fiscal permanente.

---

## 9. Dependências e ordem sugerida das futuras sprints

Nenhuma sprint abaixo foi iniciada. A ordem é sugestão para o Tech Lead.

1. **Validação normativa e do contador.** Sem ela, não há regra de segregação. Ver seção 10.
2. **Decisão do PO sobre produto inteiro, F12 e primeira versão da NFC-e.** A CG-NFCE-65-11 já deixou aberta a quantidade fiscal e a matriz tributária. A segregação não pode contradizer decisão ainda pendente.
3. **Modelo histórico do destino do item.** Snapshot na venda, sem backfill silencioso. Venda antiga sem destino fica inelegível até regra própria.
4. **Contrato de composição isolada.** Seleção por destino, totais fiscais próprios, recusa de item gerencial, recusa de classificação ausente.
5. **Leitura histórica dos pagamentos e mapa fiscal aprovado.** Sem rateio que altere o caixa.
6. **Integração do F12 com o motor**, somente depois do isolamento. F12 ligado hoje só bloqueia; ligar emissão sem isolamento aumenta o risco.
7. **Mapa de estoque fiscal e gerencial**, se a norma e o PO exigirem baixa fiscal. Os dois ledgers atuais não podem ser misturados.
8. **XML oficial, validação, assinatura e transmissão.** Só depois das proteções da seção 7.
9. **Conciliação caixa × venda × documento** e tratamento de cancelamento.
10. **Testes negativos de vazamento** de item gerencial, de totais e de snapshot.

Dependências já existentes e ainda abertas, reconfirmadas no código:

- motor fiscal do PDV com F12 ligado;
- XML oficial da NFC-e 65;
- mapa de pagamentos;
- decisão sobre quantidade comercial versus quantidade fiscal;
- matriz tributária por regime histórico.

---

## 10. Pontos que dependem de validação normativa oficial

Nenhum destes pontos foi concluído nesta sprint. A lista indica o que precisa ser pesquisado em fonte oficial e validado pelo contador antes de qualquer implementação.

| Ponto | Por que não pode ser decidido no código | Fontes a pesquisar, sem conclusão antecipada |
|-------|------------------------------------------|-----------------------------------------------|
| Se a venda ao consumidor exige NFC-e em cada operação de mercadoria | A obrigação de documento não está modelada como regra jurídica no sistema | Legislação do ICMS aplicável à UF do emitente; Ajuste SINIEF e notas técnicas da NFC-e vigentes na data da operação |
| Se item da mesma venda pode ficar fora do documento | O desejo comercial do cliente não prova permissão | RICMS da UF; orientação oficial da SEFAZ; parecer do contador |
| Se a forma de pagamento altera a obrigação de emitir | O sistema hoje não emite; isso não responde a norma | Manual de orientação da NFC-e; notas técnicas de pagamento; legislação da UF |
| Se documento com total menor que a venda, e pagamentos da venda inteira, é aceitável | Os totais comerciais e fiscais hoje são os mesmos | Leiaute da NFC-e, grupos de totais e de pagamento; validação do contador |
| Como declarar pagamentos quando o documento não cobre a venda inteira | Não há regra aprovada de rateio fiscal | Nota técnica de meios de pagamento da NFC-e; contador |
| Se dinheiro, PIX ou pagamento misto mudam CFOP, CST, CSOSN ou natureza | O CDS não inventa tributação | Contador, com NCM, CFOP, CST/CSOSN, CEST e classificação IBS/CBS já definidos por ele |
| Se quantidade comercial pode ser quantidade fiscal | A venda só guarda quantidade comercial | Contador e PO; decisão já pendente na CG-NFCE-65-11 |
| Se estoque fiscal precisa ser baixado na venda | O PDV só baixa estoque gerencial | Contador e regra de estoque da empresa; mapa oficial dos ledgers |
| Vigência de IBS/CBS no documento | Campos existem e podem estar nulos | Norma vigente na data da emissão; contador |
| Tratamento de venda já gravada, sem destino por item | Backfill reescreveria histórico | PO, depois da norma; sem leitura do cadastro atual como se fosse histórico |

Fundamentos que **não** foram adotados:

- dinheiro dispensa NFC-e;
- PIX obriga NFC-e e dinheiro dispensa;
- item gerencial é item sem obrigação fiscal;
- F12 desligado autoriza omitir documento;
- a segregação dos cenários A e B é permitida.

---

## 11. Matriz resumida dos achados obrigatórios

| Investigação | Resultado | Classificação |
|--------------|-----------|----------------|
| Tabelas, campos, serviços e componentes envolvidos | mapeados na seção 2 e na seção 3 | EXISTENTE E COMPROVADO |
| Identificação do item como fiscal ou gerencial | não existe; há natureza mercadoria/serviço e F12 de sessão | AUSENTE |
| Separação real entre estoque fiscal e gerencial | há dois ledgers; o PDV usa só o gerencial | PARCIAL |
| Pagamento vinculado ao item | vinculado à venda | AUSENTE |
| Valor aplicado, recebido e troco | aplicados fecham a venda; recebido e troco são históricos do pagamento | EXISTENTE E COMPROVADO |
| Seleção dos itens da NFC-e | todos os itens elegíveis do snapshot, ou recusa integral | EXISTENTE E COMPROVADO |
| Item gerencial no XML ou payload SEFAZ | XML oficial da venda PDV ausente; composição atual não tem filtro gerencial | PARCIAL |
| Duplicidade, valores, snapshot e caixa | riscos mapeados; emissão oficial ainda não existe | PARCIAL |
| Preservar produto inteiro | o PDV grava item inteiro; não há regra de seleção inteira | PARCIAL |
| Validações antes de qualquer segregação | ausentes no PDV e na composição; lista futura na seção 7 | AUSENTE |
| Permissão legal da segregação pedida | não pesquisada como parecer; não presumida | NÃO COMPROVADO |

---

## 12. Encerramento

A CG-NFCE-65-13 termina neste diagnóstico. Nenhuma regra de segregação foi implementada. PDV, caixa, pagamentos, motor fiscal, schema e banco permaneceram intocados. XML não foi gerado. SEFAZ não foi chamada. A sprint seguinte não foi iniciada.

Aguardando auditoria do Tech Lead.
