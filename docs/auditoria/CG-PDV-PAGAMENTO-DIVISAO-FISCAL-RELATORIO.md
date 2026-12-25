# CG-PDV — Divisão do pagamento fiscal/gerencial

**Data:** 2026-12-24  
**Status:** implementação entregue para auditoria do PO.

## 1. O que mudou

O operador continua digitando o valor comercial. Depois que o pagamento fecha o total da venda, o servidor divide a cobrança em duas parcelas quando o mesmo meio cobre fiscal e gerencial: primeiro a cobrança fiscal, depois a gerencial.

Exemplo: PIX `17,40` com `14,90` fiscal e `2,50` gerencial gera duas cobranças PIX, `14,90` fiscal e `2,50` gerencial. O caixa recebe as duas entradas. O comprovante mostra as duas parcelas.

No misto com dinheiro, a política já aprovada permanece:

- desmarcado: eletrônico primeiro, dinheiro só completa o fiscal
- marcado: dinheiro primeiro
- 100% dinheiro desmarcado: tudo gerencial
- F12 OFF: venda gerencial, sem transmissão

A venda comercial é confirmada antes de qualquer tentativa fiscal. Só a parte fiscal segue para composição/transmissão. Se a transmissão for recusada, a venda permanece confirmada.

As vendas oficiais nº 2 e nº 3 não foram reescritas. A venda nº 3 ainda tem um único PIX `17,40` com colunas `14,90`/`2,50`. A divisão da cobrança vale para as próximas vendas.

## 2. Banco

Migration `src/db/migrations/0031_cg_pdv_pagamento_divisao_fiscal.sql`:

- `pagamentos_recebimentos.valor_fiscal numeric(14,2)` anulável
- `pagamentos_recebimentos.valor_nao_fiscal numeric(14,2)` anulável
- check: ambas nulas, ou ambas preenchidas, não negativas e somando `valor`
- sem default e sem backfill

Apply oficial em `cds_Grafica`:

- backup `backups/db/cds_Grafica_pre_migration_2026-12-24T23-41-15-235Z.dump`
- journal atual: `0031_cg_pdv_pagamento_divisao_fiscal.sql`

## 3. Arquivos

- `src/db/migrations/0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `src/db/schema.ts`
- `scripts/db/bootstrap.mjs`
- `src/lib/pdv-pagamento-divisao.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/components/pdv-pagamento.tsx`
- `src/components/pdv-operacao.tsx`
- `src/lib/nfce65/composicao-venda.ts`
- `src/lib/pdv-transmissao-fiscal.ts`
- `src/app/api/pdv/vendas/finalizar/route.ts`
- `tests/pdv-pagamento-divisao.test.mjs`
- `tests/pdv-venda-finalizar.test.mjs`
- `tests/pdv-venda-finalizar-postgres.test.mjs`
- testes G2/G2.3 que passaram a informar `clienteId` na composição XML
- testes NFC-e que conferem o último journal oficial

Durante o pagamento, a tela continua mostrando Total da venda, Total recebido e Saldo restante. Depois da confirmação, o comprovante lista cada cobrança com a parcela fiscal ou gerencial.

## 4. Transmissão

Depois da quitação, o PDV tenta transmitir só a parte fiscal. A emissão oficial contra SVRS **não ocorreu**.

Bloqueios que permanecem no código:

- `emitirNfce65Oficial` lança `EMISSAO_OFICIAL_NAO_LIBERADA`
- gate de homologação fechado (`comunicacaoHomologacaoLiberada: false`)
- mapa fiscal de pagamentos ainda sem aprovação formal
- venda sem cliente continua recusada na composição NFC-e (`XML_DADOS_INCOMPLETOS`)
- produção SEFAZ permanece bloqueada

Nenhuma NFC-e foi autorizada. Nenhum documento fiscal foi gravado nesta etapa.

## 5. Testes

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | passou |
| `node --experimental-strip-types --test tests/pdv-pagamento-divisao.test.mjs` | 5/5 |
| `pnpm test:pdv10` | 22/22 |
| `pnpm test:pdvpag` | 10/10 |
| `pnpm test:nfce65g23` | 8/8 |
| `pnpm test:nfce65g232` | 6/6 |
| `pnpm test:nfce65g233` | 6/6 |
| `tests/nfce65-etapa-a-arquitetura.test.mjs` e `tests/nfce65-g2-arquitetura.test.mjs` | passaram |

O PostgreSQL isolado do PDV-10 gravou `valor_fiscal` e `valor_nao_fiscal` somando o valor comercial do recebimento. A resposta do operador não expõe essas colunas.

## 6. Verificação visual

CDS-PDV abriu com caixa aberto, F12 Fiscal e catálogo visível. O modal de pagamento não foi concluído nesta sessão e nenhuma venda oficial nova foi finalizada. A tela de pagamento permanece a mesma: saldo comercial, sem “falta fiscal / falta gerencial”.

## 7. Pendências

- Liberar emissão oficial, gate de homologação e mapa de pagamentos aprovado antes de qualquer envio real à SVRS
- Completar NCM/CFOP dos produtos fiscais usados no caixa
- Venda de balcão sem cliente ainda não compõe NFC-e
