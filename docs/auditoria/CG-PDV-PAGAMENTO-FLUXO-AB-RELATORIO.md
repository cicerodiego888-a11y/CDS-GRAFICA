# CG-PDV — Fluxo de cobrança simplificado

**Data:** 2026-12-24  
**Status:** implementação entregue para auditoria do PO.

## 1. O que mudou

A cobrança no caixa ficou no fluxo pedido pelo operador:

1. Clicar na forma, por exemplo PIX, abre o modal para digitar o valor.
2. O operador confirma o recebimento manual.
3. Se ainda houver valor em aberto, o sistema abre a segunda cobrança com o restante.
4. Quando o total comercial fecha, a venda é gravada.

As telas extras de confirmação do Recebimento A e da abertura do Recebimento B foram removidas.

Na venda mista de R$ 17,40 (grampeador R$ 14,90 fiscal + clips R$ 2,50 gerencial), o caixa mostrou:

- Recebimento A: valor fiscal a cobrar R$ 14,90
- PIX com saldo desta cobrança R$ 14,90
- Depois da confirmação manual: Recebimento B com restante R$ 2,50
- PIX da segunda cobrança com saldo R$ 2,50

A primeira cobrança fica limitada ao saldo da etapa atual. O servidor continua cobrindo o fiscal primeiro e deixando o restante no gerencial.

F12 OFF, 100% dinheiro desmarcado e venda só gerencial abrem somente o Recebimento B.

## 2. Banco

Nenhuma migration nova. As colunas `valor_fiscal` e `valor_nao_fiscal` da `0031` continuam gravando a divisão.

As vendas oficiais nº 2, nº 3 e nº 4 não foram reescritas.

A prévia do fluxo passou a somar parcela zerada (`0.00`). Sem isso, o PIX fiscal de R$ 14,90 derrubava `/api/pdv/pagamento/fluxo` e a segunda cobrança não abria.

## 3. Arquivos

- `src/lib/pdv-fluxo-pagamento.ts`
- `src/lib/pdv-fluxo-pagamento-db.ts`
- `src/app/api/pdv/pagamento/fluxo/route.ts`
- `src/components/pdv-pagamento.tsx`
- `src/components/pdv-operacao.tsx`
- `tests/pdv-fluxo-pagamento.test.mjs`

## 4. Transmissão

A transmissão continua depois da quitação das duas cobranças. A emissão oficial contra SVRS **não ocorreu**.

Bloqueios que permanecem:

- `emitirNfce65Oficial` lança `EMISSAO_OFICIAL_NAO_LIBERADA`
- gate de homologação fechado
- mapa fiscal de pagamentos ainda sem aprovação formal
- venda sem cliente continua recusada na composição NFC-e
- produção SEFAZ permanece bloqueada

## 5. Testes

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | passou |
| `tests/pdv-fluxo-pagamento.test.mjs` | 5/5 |
| `tests/pdv-pagamentos-fluxo.test.mjs` | 10/10 |
| `tests/pdv-pagamento-divisao.test.mjs` | 6/6 |
| `pnpm test:pdvpag` | 10/10 |
| `pnpm test:pdv10` | 22/22 |

## 6. Verificação visual

CDS-PDV, caixa aberto, F12 Fiscal, terminal PDV-02.

Carrinho: grampeador R$ 14,90 + clips R$ 2,50 = R$ 17,40.

O pagamento abriu em Recebimento A com saldo R$ 14,90. Clique em PIX abriu o modal com R$ 14,90. Depois de Confirmar, o caixa abriu Recebimento B com restante R$ 2,50, sem tela extra de confirmação. O PIX da segunda cobrança mostrou saldo R$ 2,50. A venda de verificação foi cancelada antes de gravar.

## 7. Pendências

- Liberar emissão oficial, gate de homologação e mapa de pagamentos aprovado antes de qualquer envio real à SVRS
- Completar NCM/CFOP dos produtos fiscais usados no caixa
- Venda de balcão sem cliente ainda não compõe NFC-e
