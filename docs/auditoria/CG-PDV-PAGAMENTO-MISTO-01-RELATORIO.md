# CG-PDV-PAGAMENTO-MISTO-01 — Múltiplas formas dentro das parcelas fiscal e gerencial

**Data:** 2026-12-24  
**Status:** implementação entregue para auditoria do PO.

## 1. Objetivo

Permitir que o operador divida cada parcela fiscal ou gerencial em vários recebimentos, com formas diferentes, quitando sempre a parcela fiscal antes de iniciar a gerencial.

O motor de pagamentos existente foi reutilizado. Não foi criado um segundo motor.

## 2. Máquina de estados de recebimento

1. Finalizar venda abre a seleção de formas da etapa atual.
2. A etapa começa em **Recebimento A** quando há parcela fiscal; senão, em **Recebimento B**.
3. O valor sugerido é o saldo restante da classificação atual.
4. Dinheiro abre o modal de valor recebido, calcula troco e segue para a confirmação.
5. As demais formas abrem direto a confirmação da etapa.
6. A confirmação permite editar o valor antes de confirmar.
7. Confirmar registra o recebimento na tela, recalcula o saldo da classificação e, se ainda houver saldo, reabre a seleção de formas da mesma etapa.
8. Só depois de quitar A a seleção passa automaticamente para B.
9. Cancelar a confirmação não registra o recebimento e preserva os já confirmados.
10. A venda só é persistida quando o total comercial fecha. A Prazo continua exigindo cliente cadastrado.

Validações:

- valor zero ou negativo é recusado
- valor acima do saldo da classificação é recusado
- dinheiro pode receber valor entregue maior que o saldo; o aplicado fica limitado ao saldo e o troco é a diferença
- um recebimento não atravessa de A para B
- confirmação duplicada é bloqueada por trava de andamento
- replay da mesma chave de venda não duplica recebimentos

## 3. Persistência

Cada cobrança gravada preserva:

- `venda_id`
- `forma_pagamento`
- `valor` aplicado
- `valor_fiscal` / `valor_nao_fiscal`
- `id` único e `chave_idempotencia`
- `ordem` de confirmação
- `valor_recebido` e `troco` no dinheiro

A prévia e a finalização passaram a usar `dividirPagamentosFiscalPrimeiro`, na ordem confirmada pelo operador. A soma dos valores aplicados fecha o total comercial. No dinheiro, o troco não entra nessa soma.

A classificação fiscal/gerencial permanece interna. O comprovante aprovado não foi alterado.

## 4. Arquivos alterados

- `src/lib/pdv-fluxo-pagamento.ts`
- `src/lib/pdv-fluxo-pagamento-db.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `src/components/pdv-operacao.tsx`
- `src/components/pdv-pagamento.tsx`
- `src/app/(pdv)/pdv-aprovado.css`
- `tests/pdv-venda-finalizar.test.mjs`
- `tests/pdv-recebimento-ab-postgres.test.mjs`
- `tests/pdv-pagamento-misto.test.mjs`
- `tests/pdv-pagamento-misto-postgres.test.mjs`

Não houve migration. F12, motores fiscais, estoque e o visual do comprovante ficaram fora desta sprint.

## 5. Testes

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | passou |
| `tests/pdv-pagamento-misto.test.mjs` | 12/12 |
| `tests/pdv-fluxo-pagamento.test.mjs` | 5/5 |
| `tests/pdv-pagamento-divisao.test.mjs` | 6/6 |
| `tests/pdv-pagamentos-fluxo.test.mjs` | 10/10 |
| `tests/pdv-recebimento-ab.test.mjs` | 8/8 |
| `tests/pdv-venda-finalizar.test.mjs` | 21/21 |
| `tests/pdv-comprovante.test.mjs` | 8/8 |
| `tests/pdv-pagamento-misto-postgres.test.mjs` | passou |
| `tests/pdv-recebimento-ab-postgres.test.mjs` | passou |

Cenários cobertos:

1. Uma única forma na parcela fiscal
2. Duas formas na parcela fiscal
3. Três formas na parcela fiscal
4. Uma forma na parcela gerencial
5. Duas formas na parcela gerencial
6. Múltiplas formas nas duas parcelas
7. Dinheiro com troco
8. Cancelamento entre recebimentos, sem registrar a etapa cancelada
9. Valor acima do saldo recusado
10. Confirmação duplicada e replay idempotente
11. Venda somente fiscal
12. Venda somente gerencial
13. Venda mista
14. A Prazo com e sem cliente

No A Prazo misto, cada classificação é quitada em separado: R$ 14,90 e depois R$ 2,50. Um único lançamento de R$ 17,40 ultrapassaria o saldo fiscal e é recusado.

## 6. Exemplo R$ 17,40 no banco descartável

Venda: item fiscal R$ 14,90 + item gerencial R$ 2,50.

Recebimentos gravados:

| Ordem | Forma | Valor | Fiscal | Gerencial |
|---|---|---|---|---|
| 1 | PIX | 5,00 | 5,00 | 0,00 |
| 2 | Dinheiro | 9,90 | 9,90 | 0,00 |
| 3 | Cartão de débito | 2,50 | 0,00 | 2,50 |

Resultado:

- fiscal quitado: R$ 14,90
- gerencial quitado: R$ 2,50
- total comercial recebido: R$ 17,40

No caso com troco, dinheiro aplicado R$ 9,90, entregue R$ 20,00, troco R$ 10,10.

O replay da mesma chave manteve 3 recebimentos. Nenhum documento fiscal foi gerado. O banco temporário foi removido ao final.

## 7. Verificação visual

O CDS-PDV estava aberto no terminal PDV-02, caixa aberto, F12 Fiscal. A sessão do navegador interno permaneceu na tela de login.

A caminhada completa na tela — PIX R$ 5,00, dinheiro R$ 9,90 e débito R$ 2,50 — não foi concluída nesta sessão. A prova do exemplo ficou nos testes automatizados e no PostgreSQL descartável. Nenhuma venda de verificação foi gravada no oficial.

## 8. Banco oficial

O banco oficial `cds_Grafica` não recebeu migration nem venda desta sprint.

Contagem observada antes e depois:

- `vendas`: 6
- `pagamentos_recebimentos`: 9

## 9. Transmissão

Nenhuma NFC-e/NF-e foi transmitida à SEFAZ. Nenhum TEF, PIX ou cobrança bancária real foi executado.
