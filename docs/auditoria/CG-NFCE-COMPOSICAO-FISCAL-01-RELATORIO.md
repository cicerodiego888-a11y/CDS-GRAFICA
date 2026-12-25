# CG-NFCE-COMPOSICAO-FISCAL-01 — Composição fiscal independente da ordem dos recebimentos

**Data:** 2026-12-24  
**Status:** divergência G2 × A/B corrigida na origem da classificação. O fluxo visual A/B permanece. A transmissão NFC-e continua bloqueada.

Nenhuma NFC-e foi enviada à SEFAZ. Nenhuma migration foi aplicada. O banco oficial não recebeu venda nem recebimento de teste.

## 1. Causa raiz

A política G2 já classificava o misto sem depender da ordem de digitação:

- desmarcado: eletrônico primeiro; dinheiro só complementa a unidade inteira
- marcado: dinheiro primeiro
- 100% dinheiro desmarcado: venda gerencial

A divergência nasceu em dois pontos posteriores:

1. A finalização persistia `valor_fiscal` / `valor_nao_fiscal` com `dividirPagamentosFiscalPrimeiro`, que cobre o fiscal na ordem dos recebimentos.
2. A composição da NFC-e passou a preferir essa divisão persistida em vez de `classificarRecebimentosG2`.

Com isso, no misto desmarcado, dinheiro informado primeiro virava fiscal e o eletrônico virava gerencial. A ordem invertida produzia o XML oposto.

A sequência visual A/B não era a causa. `validarSequenciaRecebimentosAB` continua exigindo que os valores cubram primeiro a cobrança A e depois a B. Essa sequência de quitação foi preservada.

A prévia A/B em `pdv-fluxo-pagamento-db.ts` continua usando `dividirPagamentosFiscalPrimeiro` só para acompanhar o saldo da cobrança corrente. Isso mantém a etapa A e depois B. A classificação fiscal dos meios de pagamento deixou de seguir essa ordem.

## 2. Correção aplicada

- `pdv-venda-finalizar-db.ts` passou a persistir a divisão com `dividirPagamentosPdv`, que já continha a política G2 aprovada.
- `composicao-venda.ts` voltou a classificar os recebimentos com `classificarRecebimentosG2`, usando a escolha persistida do checkbox.
- O fluxo visual A/B, a validação de saldo da cobrança, F12, estoque F/G e o motor de valores/troco não foram alterados.

Quando a classificação G2 torna um recebimento misto, a persistência grava a parte fiscal e a parte gerencial em linhas distintas, como já fazia `expandirCobrancasDivididasPdv`. A soma comercial e o troco permanecem.

## 3. Arquivos alterados

- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `tests/pdv-venda-finalizar.test.mjs`
- `tests/pdv-pagamento-divisao.test.mjs`
- `tests/pdv-pagamento-misto-postgres.test.mjs`
- `tests/nfce65-g232.test.mjs`
- `tests/nfce65-g233.test.mjs`
- `tests/nfce65-composicao-fiscal-01.test.mjs`
- `docs/auditoria/nfce-composicao-fiscal-01/evidencias.json`
- `docs/auditoria/CG-NFCE-COMPOSICAO-FISCAL-01-RELATORIO.md`

Não foram alterados: UI A/B, `pdv-fluxo-pagamento.ts`, F12, estoque, migrations, banco oficial, gate de transmissão.

## 4. Evidências dos cenários

Banco descartável da evidência: `cds_nfce_compfiscal_*`.

| Cenário | Resultado |
| --- | --- |
| 01 misto desmarcado, eletrônico primeiro | PIX fiscal `10.00`; dinheiro gerencial `12.00`; XML `vNF 10.00`, `tPag 17` |
| 02 mesma venda com dinheiro primeiro | classificação idêntica ao cenário 01 |
| 03 100% dinheiro desmarcado, F12 ON, estoque fiscal | total fiscal `0.00`; XML recusado |
| 04 vários eletrônicos e vários dinheiros | PIX `6.00` + débito `4.00` fiscais; dinheiro `20.00` gerencial |
| 05 complemento em dinheiro | quantidade fiscal `1.0000`; dinheiro fiscal `4.00` |
| 06 checkbox marcado | dinheiro fiscal `10.00`; PIX gerencial |
| 07 várias formas eletrônicas | PIX `6.00` + débito `4.00` fiscais; crédito gerencial |
| 08 parciais em A e em B | PIX `10.00` fiscal; dinheiro `20.00` gerencial |
| 09 soma comercial e troco | total `10.00`; troco `6.00` separado |
| 10 XML | só a parcela fiscal; `vPag` `10.00` |

## 5. Testes executados

| Lote | Resultado |
| --- | --- |
| `pnpm typecheck` | ok |
| `tests/nfce65-composicao-fiscal-01.test.mjs` | passou |
| G2, G2.1, G2.2, G2.3, G2.3.2, G2.3.3 | 38/38 |
| A/B unidade e PostgreSQL descartável | passou |
| pagamento misto unidade e PostgreSQL descartável | passou |
| `tests/pdv-venda-finalizar.test.mjs` e PostgreSQL | passou |
| `tests/pdv-pagamentos-fluxo.test.mjs` | 10/10 |
| NFC-e etapa G | 3/3 |

## 6. Banco oficial

Snapshot somente leitura de `cds_Grafica`:

- vendas: 7
- recebimentos: 12
- documentos fiscais: 0
- journal: `0031_cg_pdv_pagamento_divisao_fiscal.sql`

## 7. Pendências

- CRT, classificação dos produtos e mapa fiscal de pagamentos continuam dependendo do contador.
- A transmissão de homologação continua bloqueada até autorização específica do PO.
- Esta sprint não reescreve vendas históricas já gravadas no banco oficial.

**Critério de aprovação:** os dois cenários oficiais estão cobertos; inverter a ordem não altera a composição fiscal; o XML fica restrito à parcela fiscal; o fluxo A/B de cobrança permanece.
