# CG-NFCE-65-15 — DIAGNÓSTICO TÉCNICO DA SEGREGAÇÃO FISCAL/GERENCIAL

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico técnico somente leitura  
**Status:** diagnóstico concluído. Nenhuma implementação autorizada.

Esta sprint analisa o código atual para identificar o que precisará ser modificado quando a segregação fiscal/gerencial definida pelo PO for implementada. A regra de negócio do PO não foi reavaliada. Nenhuma legislação foi pesquisada. Nenhum arquivo de código, schema, migration, banco, PDV, caixa, pagamento, estoque ou motor fiscal foi alterado. Bootstrap não foi executado. XML não foi gerado. SEFAZ não foi chamada.

O diagnóstico da CG-NFCE-65-13 foi usado só como ponteiro. Os pontos abaixo foram reconferidos no código atual.

**Legenda**

| Marca | Significado |
|-------|-------------|
| EXISTENTE | Comportamento lido no código atual |
| PARCIAL | Existe estrutura ou regra, sem cobrir a segregação definida pelo PO |
| AUSENTE | Não há persistência, contrato ou regra para o requisito |
| NÃO COMPROVADO | A leitura do código não fechou o ponto |

Para cada achado: arquivo, função ou componente, comportamento comprovado, lacuna, modificação futura, dependências e testes.

---

## 1. Resumo executivo

O PDV fecha a venda comercial em uma transação. Preço, estoque, pagamentos e caixa são recalculados e gravados no servidor. A venda nasce `confirmada`, com `fiscal_status = nao_emitido`, `emitir_fiscal = false` e `f12_ativo_snapshot = false`.

Não existe classificação fiscal/gerencial por item. `natureza_fiscal` distingue mercadoria de serviço. Não existe classificação fiscal/gerencial por pagamento. Os pagamentos ligam-se à venda. `valor`, `valor_recebido`, `troco` e `ordem` são persistidos. A soma dos valores aplicados precisa igualar o total comercial da venda inteira.

O F12 é modo da sessão de caixa. Com F12 gerencial, a venda fecha e não emite documento. Com F12 fiscal, a finalização é recusada porque o motor fiscal ainda não está integrado. Esse modo não classifica item nem pagamento.

O PDV baixa somente `estoque_gerencial_saldos`. O ledger `estoque_saldos`, com contexto `fiscal` ou `gerencial`, não é o estoque operacional do PDV.

A preparação e a composição da NFC-e leem o snapshot histórico da venda PDV e levam todos os itens elegíveis, ou recusam a venda inteira. Os totais copiados são os totais comerciais da venda. Pagamentos não entram nessa leitura. XML oficial da venda PDV não é gerado por esse fluxo. A simulação de NFC-e existente parte de pedido, não da venda PDV.

A estrutura atual identifica a origem comercial de cada valor: item da venda, pagamento, movimento de caixa e baixa gerencial. Ela não identifica destino fiscal ou gerencial. Totais fiscais e gerenciais separados não existem.

Produto não é fracionado hoje para separar fiscal de gerencial, porque essa separação não existe. A linha da venda guarda quantidade e valor do item. A biblioteca F×NF isolada pode fracionar quantidade e não é chamada pelo PDV nem pela composição.

Impedir que item gerencial chegue a XML ou payload da SEFAZ exige classificação persistida, filtro na composição e recusa no backend. Nada disso existe.

Há pontos que o código não pode decidir: origem da classificação do item, classificação de cada pagamento, destino do dinheiro gerencial, relação entre F12 e a classificação, e tratamento de venda já gravada sem classificação. Esses pontos ficam na seção D.

---

## 2. Arquivos analisados

### Schema

- `src/db/schema.ts` — `itens`, `pdv_caixa_sessoes`, `vendas`, `venda_itens`, `pagamentos_recebimentos`, `pagamentos_recebimento_alocacoes`, `movimentos_caixa`, `documentos_fiscais`, `estoque_saldos`, `estoque_movimentos`, `estoque_gerencial_saldos`, `estoque_gerencial_movimentos`

### PDV, F12, caixa e pagamentos

- `src/app/api/pdv/vendas/finalizar/route.ts` — `POST`
- `src/lib/pdv-venda-finalizar.ts` — `validarPagamentosPdv`, `dadosHistoricosPagamentoPdv`, `finalizarVendaPdv`
- `src/lib/pdv-venda-finalizar-db.ts` — persistência da venda, F12, snapshot, pagamentos, caixa e baixa gerencial
- `src/lib/pdv-carrinho.ts` — `calcularCarrinhoPdv`, `parseQuantidadeCarrinho`
- `src/lib/pdv-f12.ts` — `modoDeF12`
- `src/lib/pdv-f12-ui.ts` — `bloqueioFinalizacaoPorF12`
- `src/components/pdv-operacao.tsx` — modo F12 e bloqueio da venda
- `src/components/pdv-pagamento.tsx` — linhas de pagamento
- `src/lib/pdv-snapshot-emitente.ts` — `capturarSnapshotEmitente`
- `src/lib/caixa-fechamento-ui-db.ts` — totais do fechamento
- `src/lib/utils.ts` — `FORMAS_PAGAMENTO_PADRAO`

### Estoque

- `src/lib/estoque-gerencial.ts` — contrato do estoque gerencial
- `src/db/migrations/0017_classificacao_fiscal_legada.sql` — campos tributários de cadastro, sem destino fiscal/gerencial

### Preparação, composição e motores isolados

- `src/lib/nfce-venda-snapshot.ts` — `lerSnapshotFiscalVendaPdv`
- `src/lib/nfce-venda-snapshot-core.ts` — `montarSnapshotFiscalVendaPdv`
- `src/lib/nfce-composicao.ts` — `comporVendaPdvParaNfce`
- `src/lib/nfce-composicao-core.ts` — `comporItensNfceDoSnapshot`
- `src/lib/nfce-puro.ts` e `src/lib/nfce-simulacao.ts` — simulação ligada a pedido
- `src/lib/fiscal-segregar-documento.ts` e `src/lib/fiscal-distribuicao-fxnf.ts` — bibliotecas isoladas, fora do PDV

### Testes conferidos pelo nome e pelo ponto coberto

- `tests/pdv-venda-finalizar.test.mjs`
- `tests/pdv-venda-finalizar-postgres.test.mjs`
- `tests/pdv-ui-finalizacao.test.mjs`
- `tests/f12-02.test.mjs`
- `tests/f12-02-postgres.test.mjs`
- `tests/nfce-pdv-snapshot.test.mjs`
- `tests/nfce-pdv-snapshot-postgres.test.mjs`
- `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs`
- `tests/nfce-pdv-snapshot-emitente-postgres.test.mjs`
- `tests/nfce-pdv-pagamento-troco-postgres.test.mjs`
- `tests/nfce-composicao.test.mjs`
- `tests/nfce-composicao-postgres.test.mjs`
- `tests/fiscal-transporte-fxnf-isolamento.test.mjs`

Nenhum teste foi executado nesta sprint.

---

## 3. Achados por escopo

### 3.1 Fluxo de fechamento da venda no PDV

| Campo | Conteúdo |
|-------|----------|
| Marca | EXISTENTE |
| Arquivo | `src/app/api/pdv/vendas/finalizar/route.ts`, `src/lib/pdv-venda-finalizar.ts`, `src/lib/pdv-venda-finalizar-db.ts` |
| Função | `POST`, `finalizarVendaPdv`, persistência em `repositorioFinalizacaoPdvDb` |
| Comportamento atual | A API autentica, exige `pdv.vender` e ignora `f12Ativo` do body. O servidor recalcula o carrinho, valida pagamentos contra o total comercial e grava venda, itens, recebimentos, caixa e baixa gerencial na mesma transação. |
| Lacuna | O fechamento não recebe nem grava classificação fiscal/gerencial de item ou pagamento. |
| Modificação futura | Incluir, na mesma transação, a classificação definida pelo PO, os totais separados e a recusa quando a classificação estiver ausente ou inválida. |
| Dependências | Especificação do PO sobre origem e valores da classificação. Schema novo. |
| Testes | `tests/pdv-venda-finalizar.test.mjs`, `tests/pdv-venda-finalizar-postgres.test.mjs`, `tests/pdv-ui-finalizacao-http.test.mjs` |

### 3.2 Estrutura atual de venda e itens

| Campo | Conteúdo |
|-------|----------|
| Marca | PARCIAL |
| Arquivo | `src/db/schema.ts` |
| Tabela | `vendas`, `venda_itens` |
| Comportamento atual | `vendas` guarda totais comerciais em `subtotal_snapshot`, `desconto_snapshot`, `acrescimo_snapshot`, `total_snapshot`, `total_pago_snapshot` e `saldo_pendente_snapshot`. `venda_itens` guarda quantidade, preço, desconto e total do item, além do snapshot tributário. |
| Lacuna | Não há total fiscal, total gerencial, nem destino do item. |
| Modificação futura | Criar campos históricos de destino e de totais separados, sem reescrever os totais comerciais originais. |
| Dependências | Migration futura, depois da especificação do PO. |
| Testes | Testes de snapshot e de finalização que hoje afirmam um único total. |

### 3.3 Persistência dos pagamentos

| Campo | Conteúdo |
|-------|----------|
| Marca | EXISTENTE |
| Arquivo | `src/lib/pdv-venda-finalizar.ts`, `src/lib/pdv-venda-finalizar-db.ts`, `src/db/schema.ts` |
| Função | `validarPagamentosPdv`, `dadosHistoricosPagamentoPdv` |
| Comportamento atual | Cada pagamento grava `valor` aplicado, `forma_pagamento`, `valor_recebido`, `troco` e `ordem`. Em dinheiro, `valor_recebido` recebe o valor entregue quando informado; sem valor entregue, o troco fica zero. Nas demais formas, `valor_recebido` recebe o valor aplicado e `troco` fica `0.00`. A soma dos valores aplicados precisa igualar o total da venda. |
| Lacuna | Não há destino fiscal/gerencial do pagamento. O comentário de `valorEntregue` em `PagamentoPdvEntrada` ainda diz que o valor entregue não é persistido; a gravação atual persiste `valor_recebido` e `troco`. |
| Modificação futura | Persistir a classificação do pagamento definida pelo PO, preservando valor aplicado, recebido e troco originais. |
| Dependências | Especificação do PO sobre classificação de cada forma. |
| Testes | `tests/nfce-pdv-pagamento-troco-postgres.test.mjs`, `tests/pdv-venda-finalizar-postgres.test.mjs` |

### 3.4 Relacionamento entre pagamentos e venda

| Campo | Conteúdo |
|-------|----------|
| Marca | PARCIAL |
| Arquivo | `src/db/schema.ts`, `src/lib/pdv-venda-finalizar-db.ts` |
| Tabela | `pagamentos_recebimentos`, `pagamentos_recebimento_alocacoes`, `movimentos_caixa` |
| Comportamento atual | O recebimento do PDV aponta para `venda_id`. O movimento de caixa aponta para `recebimento_id`, `venda_id` e `caixa_sessao_id`. `pagamentos_recebimento_alocacoes` liga recebimento a pedido e conta a receber. A finalização do PDV não grava essa alocação. |
| Lacuna | Não há vínculo entre pagamento e item. Não há vínculo entre pagamento e destino fiscal ou gerencial. |
| Modificação futura | Criar o vínculo que a especificação do PO exigir, sem apagar o vínculo atual com a venda. |
| Dependências | Decisão do PO sobre se o pagamento se classifica por linha, por forma ou por item. |
| Testes | Testes de persistência de pagamento e de fechamento de caixa. |

### 3.5 Caixa e fechamento de sessão

| Campo | Conteúdo |
|-------|----------|
| Marca | EXISTENTE |
| Arquivo | `src/db/schema.ts`, `src/lib/caixa-fechamento-ui-db.ts`, `src/lib/pdv-venda-finalizar-db.ts` |
| Função | consulta de fechamento em `caixa-fechamento-ui-db.ts` |
| Comportamento atual | A sessão guarda status, saldos e `f12_ativo`. O fechamento soma `vendas.total_snapshot` das vendas confirmadas da sessão e soma movimentos de entrada por forma: dinheiro, PIX, débito e crédito. O caixa registra o valor aplicado de cada pagamento. |
| Lacuna | O fechamento não separa total fiscal e total gerencial. |
| Modificação futura | Exibir e calcular os dois conjuntos, se a especificação do PO pedir esse corte no caixa. O valor original do movimento precisa permanecer rastreável. |
| Dependências | Definição do PO sobre o que o caixa deve mostrar. |
| Testes | `tests/pdv-caixa-consulta.test.mjs`, `tests/cx-ui-01.test.mjs` |

### 3.6 Controle de estoque atual

| Campo | Conteúdo |
|-------|----------|
| Marca | PARCIAL |
| Arquivo | `src/lib/pdv-venda-finalizar-db.ts`, `src/lib/estoque-gerencial.ts`, `src/db/schema.ts` |
| Função | baixa gerencial na finalização; `validarEstoqueGerencialTx` |
| Comportamento atual | Produto comercial e produto gráfico baixam `estoque_gerencial_saldos` pela quantidade vendida. Serviço gráfico não baixa estoque. `estoque_saldos` e `estoque_movimentos` aceitam contexto `fiscal` ou `gerencial`, e o PDV não os movimenta. |
| Lacuna | A baixa acompanha a venda comercial inteira. Não há baixa separada por destino fiscal ou gerencial do item. |
| Modificação futura | Manter a rastreabilidade da baixa e, se o PO exigir estoque fiscal distinto, mapear o ledger correto sem misturar os dois saldos. |
| Dependências | Especificação do PO sobre estoque do item gerencial e do item fiscal. |
| Testes | `tests/estoque-gerencial-movimentacao.test.mjs`, `tests/pdv-venda-finalizar-postgres.test.mjs` |

### 3.7 F12 e separação fiscal/não fiscal

| Campo | Conteúdo |
|-------|----------|
| Marca | PARCIAL |
| Arquivo | `src/lib/pdv-f12.ts`, `src/lib/pdv-f12-ui.ts`, `src/lib/pdv-venda-finalizar-db.ts`, `src/components/pdv-operacao.tsx` |
| Função | `modoDeF12`, `bloqueioFinalizacaoPorF12` |
| Comportamento atual | `f12_ativo = true` significa modo fiscal; `false` significa modo gerencial. A UI bloqueia a finalização se o modo for desconhecido ou se F12 fiscal estiver ligado. O servidor relê a sessão com `FOR UPDATE` e recusa com `F12_MOTOR_FISCAL_PENDENTE`. A venda gravável recebe `f12_ativo_snapshot = false`. |
| Lacuna | F12 não classifica item nem pagamento. Não há venda mista persistida. |
| Modificação futura | Integrar o F12 somente depois que a classificação de item e pagamento existir. O modo da sessão não pode substituir a classificação definida pelo PO. |
| Dependências | Especificação do PO sobre o papel do F12 diante de item e pagamento já classificados. |
| Testes | `tests/f12-02.test.mjs`, `tests/f12-02-postgres.test.mjs` |

### 3.8 Snapshot tributário dos itens

| Campo | Conteúdo |
|-------|----------|
| Marca | EXISTENTE |
| Arquivo | `src/lib/pdv-venda-finalizar-db.ts`, `src/db/schema.ts` |
| Função | gravação de `venda_itens` na finalização |
| Comportamento atual | A finalização copia do cadastro, no momento da venda, NCM, CFOP, CST, CSOSN, origem, CEST, alíquotas, CST IBS/CBS, `cClassTrib`, código de serviço e natureza fiscal. A leitura fiscal posterior não completa esses campos pelo cadastro atual. |
| Lacuna | O snapshot tributário não inclui destino fiscal/gerencial. |
| Modificação futura | Acrescentar o destino histórico no mesmo momento do snapshot tributário. Venda antiga sem destino não pode ser preenchida pelo cadastro atual. |
| Dependências | Campo novo e regra de venda já gravada, esta última dependente do PO. |
| Testes | `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` |

### 3.9 Snapshot do emitente e regime tributário

| Campo | Conteúdo |
|-------|----------|
| Marca | EXISTENTE |
| Arquivo | `src/lib/pdv-snapshot-emitente.ts`, `src/lib/pdv-venda-finalizar-db.ts`, `src/lib/nfce-venda-snapshot.ts` |
| Função | `capturarSnapshotEmitente`, `regimeTributarioHistorico` |
| Comportamento atual | A finalização grava razão social, CNPJ, inscrições, endereço, UF, código IBGE e regime. Regime ausente ou inválido permanece nulo. A leitura da NFC-e usa esses campos históricos. |
| Lacuna | O snapshot do emitente não participa da segregação de item ou pagamento. Ele precisa continuar imutável quando os totais forem separados. |
| Modificação futura | Preservar a captura atual. A composição fiscal deve continuar lendo o snapshot, sem voltar ao cadastro. |
| Dependências | Nenhuma decisão nova do PO para manter o snapshot. |
| Testes | `tests/nfce-pdv-snapshot-emitente-postgres.test.mjs`, `tests/pdv-snapshot-emitente.test.mjs` |

### 3.10 Composição fiscal e seleção de itens

| Campo | Conteúdo |
|-------|----------|
| Marca | PARCIAL |
| Arquivo | `src/lib/nfce-venda-snapshot-core.ts`, `src/lib/nfce-composicao-core.ts`, `src/lib/nfce-composicao.ts` |
| Função | `montarSnapshotFiscalVendaPdv`, `comporItensNfceDoSnapshot`, `comporVendaPdvParaNfce` |
| Comportamento atual | A preparação aceita venda PDV confirmada. Serviço, natureza diferente de mercadoria, NCM ausente ou CFOP ausente geram pendência e recusam a venda inteira. A composição copia todos os itens do snapshot preparado e copia `snapshot.valores`, que são os totais comerciais da venda. Não há filtro por destino gerencial, porque o destino não existe. |
| Lacuna | Item que o PO classificar como gerencial entraria na composição se estiver snapshotado como mercadoria com NCM e CFOP. Os totais da composição não são totais fiscais próprios. |
| Modificação futura | Selecionar somente itens com destino fiscal histórico. Recusar destino ausente. Calcular totais fiscais a partir dos itens selecionados, sem alterar `venda_itens.total_snapshot`. |
| Dependências | Campo de destino e regra do PO sobre item sem classificação. |
| Testes | `tests/nfce-composicao.test.mjs`, `tests/nfce-composicao-postgres.test.mjs`, `tests/nfce-pdv-snapshot.test.mjs` |

### 3.11 Integração entre PDV, vendas, pagamentos e módulo fiscal

| Campo | Conteúdo |
|-------|----------|
| Marca | PARCIAL |
| Arquivo | `src/lib/pdv-venda-finalizar-db.ts`, `src/lib/nfce-venda-snapshot.ts`, `src/lib/nfce-simulacao.ts` |
| Comportamento atual | A venda PDV grava `fiscal_status = nao_emitido` e `emitir_fiscal = false`. A preparação e a composição leem a venda, mas não são chamadas pela finalização. `lerSnapshotFiscalVendaPdv` não lê pagamentos, F12 nem `emitir_fiscal`. A simulação de NFC-e em `nfce-simulacao.ts` parte de `pedidoId`. `documentos_fiscais` pode apontar para `venda_id`, e a finalização do PDV não insere documento. |
| Lacuna | Não há integração que leve venda classificada, pagamentos classificados e composição filtrada até um documento. |
| Modificação futura | Ligar a emissão somente depois da classificação, dos totais separados e das recusas de backend. |
| Dependências | Motor fiscal do PDV, hoje bloqueado quando F12 fiscal está ligado. |
| Testes | Testes de snapshot e composição; teste novo de integração PDV → composição. |

### 3.12 Proteções contra item gerencial no XML ou na SEFAZ

| Campo | Conteúdo |
|-------|----------|
| Marca | AUSENTE |
| Arquivo | `src/lib/nfce-composicao-core.ts`, `src/lib/nfce-puro.ts`, `src/lib/nfce-simulacao.ts` |
| Comportamento atual | A composição não conhece item gerencial. Não há gerador de XML oficial da venda PDV. A simulação existente não é o fluxo da venda PDV. |
| Lacuna | Quando o XML oficial for ligado, a composição atual deixaria passar qualquer item elegível do snapshot. |
| Modificação futura | A composição, o gerador de XML e qualquer payload de transmissão devem aceitar somente item com destino fiscal histórico. Item gerencial, destino ausente ou destino divergente devem recusar a montagem. A UI não pode ser a única barreira. |
| Dependências | Classificação persistida e contrato de composição. |
| Testes | Testes negativos de vazamento de item gerencial, ainda inexistentes. |

---

## 4. Respostas às perguntas técnicas

### Existe classificação fiscal/gerencial por item?

**AUSENTE.** `itens.natureza_fiscal` e `venda_itens.natureza_fiscal_snapshot` distinguem mercadoria de serviço. Não há campo de destino fiscal ou gerencial no cadastro nem no item da venda.

### Existe classificação fiscal/gerencial por pagamento?

**AUSENTE.** `pagamentos_recebimentos` guarda forma, valor aplicado, valor recebido, troco e ordem. Não há destino fiscal ou gerencial.

### É possível manter totais fiscais e gerenciais separados?

**AUSENTE** na persistência atual. A venda tem um conjunto de totais comerciais. A composição copia esses totais. O caixa soma o total comercial e os movimentos por forma. A separação exigirá campos próprios, sem sobrescrever os valores originais.

### A estrutura atual permite identificar a origem de cada valor?

**PARCIAL.** O item da venda identifica quantidade, preço e total. O pagamento identifica forma, valor aplicado, recebido e troco, e liga-se à venda. O movimento de caixa identifica recebimento, venda e sessão. A baixa gerencial identifica item, quantidade e venda pela chave de idempotência. A origem fiscal ou gerencial do valor não existe.

### Como impedir que itens gerenciais sejam incluídos na composição fiscal?

Hoje não há como, porque o item gerencial não é identificável. Na implementação futura, a composição deve ler o destino histórico do `venda_itens`, incluir somente destino fiscal, recusar destino ausente e recusar qualquer item gerencial. O gerador de XML e o envio devem consumir essa composição, e não a lista bruta de itens da venda.

### Como preservar o valor integral de cada produto?

**PARCIAL.** A linha da venda já guarda quantidade, preço unitário e total do item. `parseQuantidadeCarrinho` aceita quantidade comercial com até quatro casas. Isso não é fracionamento fiscal. A implementação não deve dividir quantidade nem valor do mesmo produto entre fiscal e gerencial. A seleção deve usar o item inteiro, pelo `venda_item_id`. `fiscal-distribuicao-fxnf.ts` pode fracionar quantidade e não deve ser ligada a esse fluxo.

### Quais tabelas, serviços, funções e componentes precisarão ser modificados?

Ver seções B e C.

### Quais proteções de backend/API serão necessárias?

Ver seção 6.

### Como preservar os snapshots históricos?

Ver seção 7.

### Quais testes existentes precisam ser atualizados ou criados?

Ver seção 8.

---

## 5. Separação da entrega

### A. O que já existe

- Fechamento comercial atômico do PDV, com preço recalculado no servidor.
- Venda e itens com snapshots comerciais e tributários.
- Pagamentos ligados à venda, com valor aplicado, valor recebido, troco e ordem.
- Movimento de caixa ligado ao recebimento, à venda e à sessão.
- Fechamento de caixa por total comercial e por forma de pagamento.
- Baixa de estoque gerencial na venda PDV.
- F12 como modo da sessão, com bloqueio de finalização quando o modo fiscal está ligado.
- Snapshot do emitente e do regime no momento da venda.
- Preparação e composição da NFC-e a partir do snapshot histórico, com recusa integral quando algum item não é elegível.
- Recusa de serviço na composição da NFC-e.

### B. O que precisa ser adaptado

| Peça | Adaptação futura |
|------|------------------|
| `POST /api/pdv/vendas/finalizar` | Aceitar somente o contrato novo aprovado; a autoridade da classificação fica no servidor. |
| `finalizarVendaPdv` e `repositorioFinalizacaoPdvDb` | Gravar classificação, totais separados e recusas na mesma transação. |
| `validarPagamentosPdv` | Continuar fechando o total comercial e passar a validar a classificação de cada pagamento, quando o PO definir essa classificação. |
| `vendas` | Manter totais comerciais originais e acrescentar totais fiscais e gerenciais. |
| `venda_itens` | Acrescentar destino histórico, sem alterar quantidade e total originais. |
| `pagamentos_recebimentos` | Acrescentar destino histórico, sem alterar valor, recebido e troco. |
| `montarSnapshotFiscalVendaPdv` | Ler o destino histórico e não completar destino pelo cadastro atual. |
| `comporItensNfceDoSnapshot` | Selecionar itens fiscais inteiros e calcular totais fiscais próprios. |
| `bloqueioFinalizacaoPorF12` e a recusa `F12_MOTOR_FISCAL_PENDENTE` | Permanecer até o motor e a classificação estarem integrados. Depois, seguir a regra do PO para o papel do F12. |
| Fechamento de caixa | Separar os totais se o PO exigir esse corte na sessão. |
| Baixa de estoque | Preservar a baixa atual até o PO definir o mapa de estoque fiscal e gerencial. |
| Testes atuais de finalização, F12, snapshot, troco e composição | Atualizar asserções que hoje esperam um único total e todos os itens elegíveis. |

### C. O que precisa ser criado

- Persistência do destino fiscal/gerencial do item.
- Persistência do destino fiscal/gerencial do pagamento.
- Totais fiscais e gerenciais identificáveis, separados dos totais comerciais.
- Vínculo rastreável entre valor original, destino e operação.
- Filtro fail-closed na composição, no XML e no payload de transmissão.
- Recusa de item gerencial, pagamento sem classificação quando ela for exigida, e destino ausente.
- Consulta interna dos registros gerenciais, para que continuem disponíveis depois da separação.
- Testes negativos de vazamento para composição, XML e payload.
- Testes de preservação do valor integral do produto.
- Testes de venda antiga sem classificação, depois que o PO definir esse tratamento.

### D. Pontos que dependem de especificação complementar do PO

Estes pontos não estão fechados no texto desta sprint. O diagnóstico não escolhe a resposta.

1. Onde a classificação do item é definida: cadastro, tela da venda, ou outra origem.
2. Quais valores a classificação do item admite, e o que ocorre quando ela estiver ausente.
3. Quais valores a classificação do pagamento admite, e se a forma de pagamento determina o destino.
4. Como o sistema identifica o dinheiro físico destinado ao controle gerencial.
5. Se uma linha de pagamento pode ter um único destino, ou se o PO definirá outro corte.
6. Como o total fiscal se relaciona com os itens fiscais e com os pagamentos classificados como fiscais.
7. Se o total comercial da venda continua sendo a soma de todos os itens, fiscais e gerenciais.
8. Qual é o papel do F12 depois que item e pagamento tiverem classificação própria.
9. Se o fechamento de caixa deve mostrar totais fiscais e gerenciais separados.
10. Se a baixa de estoque continua única e gerencial, ou se o item fiscal exige outro ledger.
11. Como tratar venda já gravada, sem classificação histórica.
12. Se uma venda composta só por itens gerenciais continua sendo gravada como venda comercial, e com qual status fiscal.
13. Se o registro gerencial fica na mesma venda, com marca de destino, ou em registro próprio ligado à operação.

---

## 6. Proteções de backend/API necessárias

Estas proteções são técnicas. Elas aplicam a regra do PO; não a substituem.

1. A classificação gravada não pode vir só do body da UI. O servidor precisa ser a autoridade, como já ocorre com preço e com F12.
2. Item sem destino histórico não pode entrar na composição fiscal.
3. Item com destino gerencial não pode entrar na composição, no XML nem no payload de transmissão.
4. A composição não pode completar destino pelo cadastro atual.
5. A composição não pode fracionar quantidade ou valor do item.
6. Totais fiscais devem nascer dos itens fiscais selecionados. Os totais comerciais originais permanecem na venda.
7. Pagamento gerencial não pode ser somado automaticamente ao total fiscal. O critério exato depende da especificação complementar do PO.
8. A API de finalização deve recusar classificação inválida antes de gravar.
9. A preparação fiscal deve falhar fechada se encontrar item gerencial no conjunto destinado ao documento.
10. Qualquer rota futura de XML ou transmissão deve revalidar o destino no servidor, mesmo que a composição já tenha filtrado.
11. Idempotência da finalização deve incluir a classificação no fingerprint, para que um replay não troque destino.
12. Venda antiga sem destino não pode ser emitida por leitura silenciosa do cadastro.

---

## 7. Preservação dos snapshots históricos

| Snapshot | Marca | Preservação na implementação futura |
|----------|-------|--------------------------------------|
| Quantidade, preço e total do item | EXISTENTE | Permanecem os valores originais da venda. A segregação seleciona o item inteiro. |
| Snapshot tributário do item | EXISTENTE | Continua copiado na finalização e lido sem completar pelo cadastro. |
| Snapshot do emitente e do regime | EXISTENTE | Continua capturado na finalização e lido do histórico. |
| Totais comerciais da venda | EXISTENTE | Permanecem como registro da operação original. |
| Destino do item | AUSENTE | Deve ser gravado no momento da venda, junto com o snapshot tributário. |
| Destino do pagamento | AUSENTE | Deve ser gravado no momento da venda, junto com valor, recebido e troco. |
| Totais fiscais e gerenciais | AUSENTE | Devem ser gravados como valores próprios, sem substituir os totais comerciais. |
| Venda já gravada sem destino | NÃO COMPROVADO como regra de produto | O código atual não tem destino. O tratamento depende da especificação complementar do PO. Até lá, a leitura fiscal não deve inventar destino. |

A leitura atual já recusa completar NCM e CFOP pelo cadastro. A mesma regra deve valer para o destino: o histórico da venda é a fonte.

---

## 8. Testes

### 8.1 Testes existentes que precisarão ser atualizados

| Teste | Motivo |
|-------|--------|
| `tests/pdv-venda-finalizar.test.mjs` | A finalização passará a exigir e gravar classificação. |
| `tests/pdv-venda-finalizar-postgres.test.mjs` | A persistência atual afirma venda comercial única, troco e baixa gerencial. |
| `tests/pdv-ui-finalizacao.test.mjs` e `tests/pdv-ui-finalizacao-http.test.mjs` | O payload da UI não pode tornar-se autoridade da classificação. |
| `tests/f12-02.test.mjs` e `tests/f12-02-postgres.test.mjs` | O bloqueio atual de F12 fiscal precisará conviver com a classificação, depois da especificação do PO. |
| `tests/nfce-pdv-snapshot.test.mjs` e `tests/nfce-pdv-snapshot-postgres.test.mjs` | A preparação hoje aceita todos os itens elegíveis ou recusa a venda inteira. |
| `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | O snapshot tributário ganhará o destino histórico. |
| `tests/nfce-pdv-pagamento-troco-postgres.test.mjs` | Valor recebido e troco devem permanecer intactos depois da classificação do pagamento. |
| `tests/nfce-composicao.test.mjs` e `tests/nfce-composicao-postgres.test.mjs` | A composição hoje copia todos os itens preparados e os totais comerciais. |
| `tests/fiscal-transporte-fxnf-isolamento.test.mjs` | Deve continuar provando que a distribuição F×NF não entra no PDV, se essa biblioteca permanecer isolada. |

### 8.2 Testes que precisarão ser criados

- Classificação de item persistida e relida pelo snapshot histórico.
- Classificação de pagamento persistida, com valor, recebido e troco originais.
- Totais fiscais e gerenciais separados, sem alterar o total comercial.
- Item gerencial recusado pela preparação, pela composição, pelo XML e pelo payload.
- Destino ausente recusado, sem leitura do cadastro atual.
- Produto inteiro: quantidade e valor do item não são fracionados.
- Replay idempotente não altera destino já gravado.
- Venda antiga sem destino não alimenta documento.
- Registro gerencial continua consultável depois da separação.
- Fechamento de caixa, se o PO exigir totais separados.

Nenhum desses testes foi executado nesta sprint.

---

## 9. Matriz resumida

| Pergunta | Resultado | Marca |
|----------|-----------|-------|
| Classificação fiscal/gerencial por item | não existe; há natureza mercadoria/serviço | AUSENTE |
| Classificação fiscal/gerencial por pagamento | não existe | AUSENTE |
| Totais fiscais e gerenciais separados | há só totais comerciais | AUSENTE |
| Origem de cada valor | item, pagamento, caixa e baixa são rastreáveis; destino não | PARCIAL |
| Impedir item gerencial na composição | não há identificação nem filtro | AUSENTE |
| Preservar valor integral do produto | a linha da venda guarda o item inteiro; não há regra de seleção inteira | PARCIAL |
| Snapshot tributário | copiado na finalização e lido do histórico | EXISTENTE |
| Snapshot do emitente e do regime | copiado na finalização e lido do histórico | EXISTENTE |
| F12 como separação por item ou pagamento | F12 é modo da sessão | PARCIAL |
| XML oficial da venda PDV | não é gerado pelo fluxo atual | AUSENTE |
| Proteção de backend contra item gerencial | não existe | AUSENTE |

---

## 10. Encerramento

A CG-NFCE-65-15 termina neste diagnóstico. Nenhuma regra de segregação foi implementada. Código, banco, PDV, caixa, pagamentos, estoque e motor fiscal permaneceram intocados. XML não foi gerado. SEFAZ não foi chamada. A regra de negócio do PO não foi reavaliada.

Os pontos da seção D dependem de especificação complementar do PO antes da implementação.

Aguardando auditoria do Tech Lead.
 