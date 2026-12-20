# CG-NFCE-65-12B — DIAGNÓSTICO DA PERSISTÊNCIA HISTÓRICA DE PAGAMENTOS E TROCO

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico técnico somente leitura  
**Status:** diagnóstico concluído. Nenhuma implementação autorizada.

Esta etapa audita como a finalização do PDV registra forma de pagamento, valor pago, valor recebido e troco. Não altera código, schema, migration, banco, caixa, estoque, F12 ou motor fiscal. Não gera XML e não executa operação na SEFAZ.

Nenhum código fiscal de pagamento foi adotado. O cliente define com o contador a correspondência fiscal. O CDS deve registrar e preservar o que ocorreu na venda.

---

## 1. Fluxo atual de pagamentos

A finalização comercial entra por `POST /api/pdv/vendas/finalizar`. Empresa e operador vêm da sessão. O corpo informa `pagamentos`.

Sequência identificada:

1. `finalizarVendaPdv` recalcula o carrinho no servidor.
2. `validarPagamentosPdv` valida as formas, os valores, o valor recebido e o troco.
3. A soma dos valores aplicados precisa ser exatamente o total da venda.
4. `persistirFinalizacao` revalida os pagamentos dentro da transação.
5. Cada linha gera um recebimento em `pagamentos_recebimentos` e um movimento de entrada em `movimentos_caixa`.
6. O troco total é somado em memória, devolvido na resposta e gravado no evento da venda e no JSON de idempotência.
7. A venda nasce `confirmada`, com `fiscal_status = nao_emitido`.

A interface envia `valorEntregue` somente quando a forma é `Dinheiro` e o operador preenche o campo. O campo é opcional. O troco oficial só é confirmado pelo servidor.

Formas aceitas pelo PDV, fixas em `FORMAS_PAGAMENTO_PADRAO`:

- `Dinheiro`
- `PIX`
- `Cartão de crédito`
- `Cartão de débito`
- `Transferência`
- `Boleto`

A validação do PDV não lê `empresas.config.formasPagamento`. Alterar essa configuração depois não reescreve a forma já gravada na venda.

---

## 2. Arquivos e tabelas envolvidos

| Arquivo ou tabela | Papel |
|-------------------|-------|
| `src/app/api/pdv/vendas/finalizar/route.ts` | Entrada HTTP da finalização |
| `src/components/pdv-pagamento.tsx` | Linhas de pagamento, valor aplicado e valor recebido em dinheiro |
| `src/lib/pdv-ui-finalizacao.ts` | Monta o payload; envia `valorEntregue` só em dinheiro preenchido |
| `src/lib/pdv-venda-finalizar.ts` | Valida formas, valor, valor recebido, troco e soma igual ao total |
| `src/lib/pdv-venda-finalizar-db.ts` | Grava recebimento, movimento de caixa, evento e resposta idempotente |
| `src/lib/utils.ts` | Lista comercial `FORMAS_PAGAMENTO_PADRAO` |
| `src/lib/caixa-fechamento-ui-db.ts` | Fecha o caixa somando `movimentos_caixa` da sessão |
| `pagamentos_recebimentos` | Registro comercial do pagamento vinculado à venda |
| `movimentos_caixa` | Entrada de caixa com o valor aplicado, não com o valor recebido |
| `venda_eventos` | Evento `finalizacao_comercial` com troco total no `payload` |
| `vendas.idempotency_response_json` | Resposta comercial guardada, inclusive troco total |
| `vendas.total_pago_snapshot` | Total pago da venda, sem detalhe por forma |

A leitura do snapshot NFC-e e a composição dos itens não leem pagamentos.

`pagamentos_recebimentos` da venda PDV grava:

| Campo | Conteúdo atual |
|-------|----------------|
| `empresa_id` | empresa da sessão |
| `venda_id` | venda criada |
| `pedido_id` | nulo |
| `valor` | valor aplicado à venda |
| `forma_pagamento` | texto comercial validado |
| `status` | `CONFIRMADO` |
| `chave_idempotencia` | `empresa:{id}:pdv:{chave}:pag:{n}` |
| `origem` | `pdv` |

Não há coluna de valor recebido, troco ou código fiscal.

---

## 3. Dados atualmente preservados

| Dado | Onde fica | Natureza |
|------|-----------|----------|
| Forma comercial | `pagamentos_recebimentos.forma_pagamento` e `movimentos_caixa.forma_pagamento` | histórico da venda |
| Valor aplicado | `pagamentos_recebimentos.valor` e `movimentos_caixa.valor` | histórico da venda |
| Vínculo com a venda e a empresa | `venda_id` e `empresa_id` | histórico |
| Status comercial | `CONFIRMADO` | histórico do lançamento |
| Total da venda e total pago | `vendas.total_snapshot` e `vendas.total_pago_snapshot` | histórico do cabeçalho |
| Troco total da resposta | `venda_eventos.payload.troco` e `vendas.idempotency_response_json` | registro auxiliar, sem detalhe por linha |

Não foi encontrado `UPDATE` de `pagamentos_recebimentos` no código da aplicação. O lançamento da venda PDV permanece como foi inserido. Isso não substitui uma coluna própria de troco.

O fechamento de caixa soma entradas pelo valor do movimento. Esse valor é o valor aplicado, não o valor entregue pelo cliente.

---

## 4. Dados não preservados ou insuficientes

### Forma de pagamento

A forma comercial fica gravada. O código fiscal correspondente não existe. Usar o texto comercial como se fosse código fiscal inventaria o meio de pagamento. Este diagnóstico não propõe códigos.

### Valor efetivamente pago

`pagamentos_recebimentos.valor` guarda o valor aplicado à venda. Em pagamento misto, cada linha guarda a sua parcela. Esse dado é suficiente para saber quanto de cada forma quitou a venda.

### Valor recebido

`valorEntregue` existe só durante a validação. Não é gravado em `pagamentos_recebimentos`, `movimentos_caixa` nem no JSON de resposta. A resposta devolve forma e valor aplicado, sem valor recebido.

Se o operador não informa valor recebido nem troco, o servidor deixa `valorEntregue` nulo e trata o troco da linha como `0.00`. Esse resultado não fica gravado como valor recebido.

### Troco

O comentário do contrato diz que o troco não é persistido em coluna própria. O fluxo atual confirma isso:

- o troco é calculado por linha;
- só dinheiro pode ter troco;
- o total é somado e devolvido ao operador;
- o total aparece no evento e no JSON de idempotência;
- nenhuma tabela de pagamento guarda o troco da linha;
- o movimento de caixa não registra saída de troco.

O JSON e o evento guardam só o troco total. Não guardam valor recebido nem troco por forma. O hash de idempotência inclui esses dados, mas o hash não permite recuperar o valor.

### Pagamento dividido

O fluxo aceita de 1 a 20 pagamentos. A soma precisa fechar o total. Cada linha vira um recebimento e um movimento. A divisão comercial fica preservada. O troco de cada linha de dinheiro não fica preservado.

### Pagamento parcial

O PDV atual não permite pagamento parcial. Se a soma for menor ou maior que o total, a finalização é recusada com `PAGAMENTOS_DIVERGENTES`. A venda gravada nasce com `total_pago_snapshot` igual ao total e `saldo_pendente_snapshot` igual a zero.

### Leitura fiscal

A preparação NFC-e não lê `pagamentos_recebimentos`. Não há snapshot fiscal de pagamento na venda.

---

## 5. Riscos para o histórico fiscal

1. Troco e valor recebido não podem ser reconstruídos com segurança depois da venda. Recalcular pelo cadastro ou pelo caixa atual não recupera o que o cliente entregou.
2. Presumir troco zero em venda antiga inventa o fato, inclusive quando o operador informou valor recebido e o servidor calculou troco.
3. O movimento de caixa registra o valor aplicado. Ele não prova o valor recebido nem o troco.
4. O evento e o JSON de idempotência guardam só o troco total. Não servem como fonte fiscal por forma, e o JSON é resposta comercial, não snapshot de pagamento.
5. Mapear a forma comercial para código fiscal sem decisão do contador declara meio de pagamento não aprovado.
6. Completar venda antiga com a lista atual de formas, ou com `empresas.config.formasPagamento`, reescreve o histórico.
7. Boleto e transferência estão aceitos no PDV. A adequação dessas formas à NFC-e desta operação depende do contador e não foi decidida aqui.
8. Estorno financeiro, se ocorrer depois, gera movimento inverso. A emissão futura precisa ler o pagamento histórico da venda e não o saldo atual do caixa. Essa regra ainda não existe.

---

## 6. Proposta mínima de persistência

A proposta abaixo é para vendas futuras. Não autoriza migration nesta etapa. Não inclui código fiscal.

### O que preservar no momento da finalização

Em cada pagamento da venda, na mesma transação:

- forma comercial exatamente como validada;
- valor aplicado à venda;
- valor recebido, quando a forma for dinheiro;
- troco da linha;
- ordem da linha na venda;
- vínculo com `empresa_id` e `venda_id`.

Nas formas que não são dinheiro, o fluxo atual não admite valor recebido diferente nem troco. A persistência futura deve gravar o resultado já validado: valor recebido igual ao valor aplicado e troco `0.00`. Isso registra a conclusão do servidor. Não cria código fiscal.

### Onde persistir

Alternativa mínima: colunas novas e anuláveis em `pagamentos_recebimentos`, sem default e sem backfill.

| Campo proposto | Tipo sugerido | Uso |
|----------------|---------------|-----|
| `valor_recebido` | `numeric(14,2)` anulável | valor entregue na linha |
| `troco` | `numeric(14,2)` anulável | troco da linha |
| `ordem` | inteiro anulável | ordem histórica da linha |

A tabela já está vinculada à venda e à empresa. Não é necessário criar tabela nova só para guardar esses três dados.

O troco total da venda pode ser a soma dos trocos gravados. Uma coluna de troco no cabeçalho da venda é opcional e não substitui o detalhe por linha.

Não gravar código fiscal nesta persistência. A correspondência entre forma comercial e código da NFC-e fica para decisão do PO com o contador. Quando essa decisão existir, a emissão deve usar a forma histórica gravada, sem reler configuração atual.

### Vendas já gravadas

Não fazer backfill. Venda sem `valor_recebido` e sem `troco` permanece incompleta para esse histórico. Evento, JSON de idempotência e movimento de caixa não devem ser usados para completar a venda.

A regra de emissão dessas vendas depende do PO. A recomendação técnica deste diagnóstico é recusar a emissão quando o histórico de troco estiver ausente, e não presumir zero.

### O que não alterar

- valor lançado no caixa, que continua sendo o valor aplicado;
- fechamento de caixa;
- validação comercial atual de soma, troco e dinheiro;
- estoque, F12 e `fiscal_status`.

---

## 7. Compatibilidade com pagamentos múltiplos e troco

O modelo atual já separa cada forma em uma linha de `pagamentos_recebimentos`. A persistência proposta acompanha essa divisão:

- venda com PIX e dinheiro gera duas linhas históricas;
- só a linha de dinheiro pode ter valor recebido maior que o valor aplicado;
- o troco fica na linha de dinheiro que o originou;
- duas linhas de dinheiro, se o fluxo as aceitar, guardam cada uma o seu valor recebido e o seu troco;
- a soma dos valores aplicados continua igual ao total;
- pagamento parcial continua fora do fluxo atual e não precisa de regra nova nesta proposta.

A leitura futura da NFC-e deve buscar os pagamentos por `empresa_id` e `venda_id`, na ordem gravada, sem consultar `movimentos_caixa` para montar troco e sem consultar a configuração atual de formas.

---

## 8. Critérios de aceite para uma futura implementação

Uma implementação posterior, ainda não autorizada, só estará completa se comprovar:

1. Venda nova grava, em cada pagamento, forma comercial, valor aplicado, valor recebido e troco.
2. Dinheiro com valor recebido maior que o valor aplicado grava o troco calculado pelo servidor.
3. Dinheiro sem valor recebido informado grava o resultado validado pelo servidor, sem inventar outro valor.
4. Forma diferente de dinheiro recusa troco, como hoje, e grava troco `0.00` somente nas vendas novas.
5. Pagamento múltiplo preserva cada linha, sua ordem e seu troco.
6. A soma dos valores aplicados continua obrigada a fechar o total. Pagamento parcial continua recusado.
7. Alteração posterior de forma, configuração ou caixa não modifica o pagamento já gravado.
8. Venda de uma empresa não lê pagamento de outra.
9. Venda anterior à persistência permanece com os novos campos nulos. Não há backfill.
10. A leitura histórica não completa troco pelo evento, pelo JSON de idempotência, pelo caixa ou pela configuração atual.
11. Falha na transação não deixa pagamento com troco parcial.
12. Caixa, estoque, F12, idempotência comercial e `fiscal_status` permanecem com o comportamento atual.
13. Nenhum código fiscal de pagamento é gravado sem decisão do PO e do contador.
14. A migration, se autorizada, é aditiva, anulável, sem default inventado e sem aplicação automática no banco oficial.

---

## 9. Confirmação

- A etapa foi somente diagnóstica.
- Nenhum código foi alterado.
- Nenhuma migration foi criada.
- Nenhum schema foi alterado.
- Nenhuma escrita foi feita no banco.
- Nenhum código fiscal de pagamento foi inventado.
- Nenhuma venda antiga foi completada.
- XML, NFC-e e SEFAZ não foram iniciados.

**Aguardando auditoria e aprovação do PO. Nenhuma implementação está autorizada.**
