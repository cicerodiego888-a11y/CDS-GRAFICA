# CG-PDV-RECEBIMENTO-AB-01 — Fluxo A/B do CDS Sistemas

**Data:** 2026-12-24  
**Status:** implementação entregue para auditoria do PO.

## 1. Comparação CDS Sistemas × CDS Gráfica

### CDS Sistemas (referência)

Arquivos:

- `frontend/pdv/js/pdv.js`: `abrirTelaPagamentoBalcaoLegado`, `selecionarPagamentoPDV`, `abrirModalConfirmacaoFiscalManual`, `abrirModalPagamentoNaoFiscal`, `decidirFluxoRecebimentosAB`, `processarVendaFiscalManual`, `confirmarRecebimentoB`
- `backend/services/OrquestradorPagamento.js`
- `docs/arquitetura/ARQUITETURA_PAGAMENTOS.md`

Sequência real:

1. Finalizar venda abre a tela de formas.
2. Operador escolhe a forma.
3. Em confirmação manual, abre **Confirmação de Recebimento A** com o valor exato.
4. Depois de confirmar A, se houver saldo da outra classificação, abre **Recebimento B**.
5. Operador confirma B.
6. A venda é persistida. No TEF, A pode gravar `aguardando_nao_fiscal` antes de B.

Valores vêm de `valor_fiscal` e `valor_nao_fiscal`. A é a parte fiscal. B é a parte não fiscal. Venda de uma só classificação não abre a outra cobrança.

As imagens da sprint batem com essa sequência: seleção de formas, confirmação A com `Valor: R$ …`, confirmação B com valor e forma.

### CDS Gráfica antes desta sprint

- Finalizar abria lista de formas e pedia para digitar o valor.
- A confirmação extra de A/B tinha sido removida.
- A venda só era gravada depois de fechar o total comercial.
- A divisão fiscal/gerencial já existia no servidor (`0031`).

### Divergências tratadas

| Ponto | CDS Sistemas | CDS Gráfica nesta sprint |
|---|---|---|
| Pagamento Misto | existe na tela de referência | omitido, conforme a sprint |
| TEF / PIX bancário | existe | confirmação manual, sem cobrança real |
| Persistência de A antes de B | venda pode ficar `aguardando_nao_fiscal` | a Gráfica grava a venda só depois das cobranças necessárias; A confirmado permanece na tela se B for cancelado |
| Digitar valor parcial | confirmação A/B usa valor exato | cobrança A/B usa o valor exato da etapa |
| Dinheiro | informa valor recebido e troco | mantido |

## 2. Sequência implementada

1. Finalizar venda abre a seleção: Dinheiro, PIX, Débito, Crédito, A Prazo, Cancelar.
2. A escolha da forma abre a confirmação da etapa atual, com o valor exato.
3. Dinheiro pede o valor recebido e o troco antes da confirmação.
4. Confirmar registra forma e valor.
5. Se ainda houver a outra classificação, abre o Recebimento B.
6. B pede a forma e depois a confirmação com valor e forma.
7. Depois da última confirmação, a venda é finalizada.

Venda só fiscal abre só A. Venda só gerencial abre só B. Não abre cobrança com valor zero.

Cancelar a confirmação não registra o recebimento. Cancelar B mantém A já confirmado. Confirmar duas vezes é bloqueado. A Prazo continua exigindo cliente cadastrado.

## 3. Arquivos alterados

- `src/components/pdv-pagamento.tsx`
- `src/components/pdv-operacao.tsx`
- `src/app/(pdv)/pdv-aprovado.css`
- `tests/pdv-pagamentos-fluxo.test.mjs`
- `tests/pdv-recebimento-ab.test.mjs`
- `tests/pdv-recebimento-ab-postgres.test.mjs`

Nenhuma migration. Motores fiscais, F12 e estoque não foram alterados.

## 4. Testes

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | passou |
| `tests/pdv-recebimento-ab.test.mjs` | 8/8 |
| `tests/pdv-fluxo-pagamento.test.mjs` | 5/5 |
| `pnpm test:pdvpag` | 10/10 |
| `tests/pdv-pagamento-divisao.test.mjs` | 6/6 |
| `tests/pdv-recebimento-ab-postgres.test.mjs` | passou |
| `pnpm test:pdv10` | 22/22 |

Cenários cobertos:

1. Venda totalmente fiscal
2. Venda totalmente gerencial
3. Venda com parcela fiscal e gerencial
4. A em dinheiro e B em PIX
5. A em PIX e B em dinheiro
6. Débito e crédito
7. Cancelamento antes da confirmação
8. Interrupção entre A e B, com A preservado na tela
9. Bloqueio de confirmação duplicada e replay idempotente
10. A Prazo com e sem cliente

## 5. Persistência no banco descartável

O teste PostgreSQL criou um banco temporário, aplicou o schema e gravou:

- venda mista PIX 14,90 + dinheiro 2,50: dois recebimentos, fiscal 14,90 e gerencial 2,50
- venda mista dinheiro 14,90 + PIX 2,50
- venda só fiscal em débito
- venda só gerencial em crédito
- A Prazo sem cliente recusado
- A Prazo com cliente gravado
- replay da mesma chave sem duplicar recebimentos
- nenhum documento fiscal emitido

O banco temporário foi removido ao final.

## 6. Verificação visual no CDS-PDV

Terminal PDV-02, caixa aberto, F12 Fiscal.

Carrinho: grampeador R$ 14,90 + clips R$ 2,50 = R$ 17,40.

Sequência observada:

1. Finalizar venda abriu a seleção com Dinheiro, PIX, Débito, Crédito, A Prazo e Cancelar. Pagamento Misto não apareceu.
2. Recebimento A mostrou valor fiscal a cobrar R$ 14,90.
3. PIX abriu **Confirmação de Recebimento A** com `Valor: R$ 14,90`.
4. Depois de confirmar A, abriu automaticamente o **Recebimento B** com valor gerencial R$ 2,50 e o PIX de R$ 14,90 já confirmado.
5. Débito abriu a confirmação de B com `Valor: R$ 2,50` e forma Débito.
6. Cancelar B manteve o PIX de A. Reabrir Finalizar voltou ao Recebimento B com A preservado.
7. A Prazo sem cliente cadastrado foi recusado.

A venda de verificação foi cancelada antes de gravar. Não houve `POST /api/pdv/vendas/finalizar`.

## 7. Banco oficial

O banco oficial `cds_Grafica` não recebeu migration nem venda desta sprint. A contagem de `vendas` e `pagamentos_recebimentos` no oficial permaneceu a mesma antes e depois do teste descartável.

## 8. Transmissão

Nenhuma NFC-e/NF-e foi transmitida à SEFAZ. Nenhum TEF, PIX ou cobrança bancária real foi executado.
