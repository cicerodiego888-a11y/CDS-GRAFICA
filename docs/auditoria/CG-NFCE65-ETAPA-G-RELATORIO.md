# CG-NFCE65-ETAPA-G — Composição fiscal PDV no fluxo de teste NFC-e 65

**Data:** 2026-12-23  
**Status:** Etapa G concluída somente em ambiente de teste. Sem comunicação com SVRS/SEFAZ.

A Etapa F foi aprovada com ressalvas. Esta etapa integra a composição fiscal da venda já persistida ao fluxo de teste, sem alterar F12, baixa, finalização, concorrência ou cadastros fiscais oficiais.

## 1. Diagrama PDV → composição fiscal → motor NFC-e

```mermaid
flowchart TD
  A[Venda PDV confirmada] --> B[Snapshot: F12, parcelas, classificação, pagamentos]
  B --> C{F12 ON?}
  C -->|Não| D[Recusar NFC-e: política F12 OFF = nao_emitido]
  C -->|Sim| E[Ler parcelaVenda do snapshot]
  E --> F{Há parcela fiscal?}
  F -->|Não: 100% gerencial| G[Recusar composição]
  F -->|Sim| H[Montar itens só com quantidade e valor fiscais]
  H --> I{Classificação completa e mapa de pagamentos aprovado?}
  I -->|Não| J[Bloquear emissão de teste]
  I -->|Sim| K[Pagamento fiscal limitado ao total fiscal]
  K --> L[emitirFluxoTesteNfce65]
  L --> M[XML 4.00, assinatura fixture, XSD oficial]
  M --> N[Persistir no PostgreSQL descartável]
  N --> O[Simulador HTTPS local]
  O --> P[Autorização, rejeição, reprocessamento ou recuperação]
```

O PDV continua gravando a venda e as parcelas. A composição lê o snapshot e não recalcula estoque. `pdv-venda-finalizar-db.ts` e a rota de finalização permanecem sem importar `nfce65`.

## 2. Regras preservadas

- F12 ON: a venda pode ter parcela fiscal e gerencial; só a fiscal entra no XML.
- F12 OFF: a política aprovada permanece `fiscalStatus = nao_emitido`. A composição recusa NFC-e mesmo que o snapshot tenha parcela fiscal de complemento.
- A parcela gerencial não entra no XML, nos totais fiscais nem nos pagamentos fiscais.
- O pagamento original permanece no snapshot comercial. O XML recebe apenas o valor fiscal, na mesma forma, sem inventar código `tPag`.
- NCM, CFOP, CSOSN, origem, CST e cClassTrib vêm do snapshot. Valor ausente bloqueia a emissão.
- O mapa fiscal de pagamentos usado nos testes é fixture rotulada `fixture-etapa-g-nao-oficial`. Não há mapa oficial do contador.

## 3. Arquivos criados

- `src/lib/nfce65/composicao-venda.ts`
- `tests/nfce65-etapa-g.test.mjs`
- `tests/nfce65-etapa-g-arquitetura.test.mjs`
- `docs/auditoria/CG-NFCE65-ETAPA-G-RELATORIO.md`
- `docs/auditoria/nfce65-etapa-g/venda-100-fiscal.xml`
- `docs/auditoria/nfce65-etapa-g/venda-mista.xml`
- `docs/auditoria/nfce65-etapa-g/composicao-100-fiscal.json`
- `docs/auditoria/nfce65-etapa-g/composicao-mista.json`
- `docs/auditoria/nfce65-etapa-g/exclusao-gerencial.json`
- `docs/auditoria/nfce65-etapa-g/historico-rejeicao.json`
- `docs/auditoria/nfce65-etapa-g/banco-descartavel.json`

## 4. Arquivos alterados

- `src/lib/nfce65/fluxo-teste.ts`
- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/motor.ts`
- `src/lib/nfce65/erros.ts`
- `src/lib/nfce65/index.ts`
- `package.json`

Não foram alterados: política F12, `pdv-estoque-origem.ts`, `pdv-venda-finalizar-db.ts`, rota de finalização, cadastros fiscais oficiais, journal de migrations.

## 5. Exemplos de vendas

Dados controlados no banco descartável `cds_nfce65g_*`.

| Venda | F12 | Comercial | Fiscal | Gerencial | Resultado |
| --- | --- | --- | --- | --- | --- |
| 100% fiscal | ON | 10.00 | 10.00 | 0.00 | XML autorizado, `vNF=10.00`, `qCom=1.0000` |
| 100% gerencial | ON | 10.00 | 0.00 | 10.00 | Composição recusada; nenhum documento criado |
| Mista | ON | 30.00 | 10.00 | 20.00 | XML só com 1.0000 un e 10.00; comercial permanece 30.00 |
| Mista | OFF | 30.00 | 10.00 no snapshot | 20.00 | Emissão recusada; política `nao_emitido` |

## 6. XMLs resultantes

- `docs/auditoria/nfce65-etapa-g/venda-100-fiscal.xml` — `vProd=10.00`, `vNF=10.00`, `vPag=10.00`
- `docs/auditoria/nfce65-etapa-g/venda-mista.xml` — `qCom=1.0000`, `vProd=10.00`, `vNF=10.00`, `vPag=10.00`

Os dois XMLs passaram no XSD oficial PL_010i v1.03. Totais conferidos: `vNF = soma vProd = soma vPag` da parcela fiscal.

## 7. Exclusão integral da parcela gerencial

Na venda mista:

- total comercial persistido: `30.00`
- pagamento original preservado: Dinheiro `30.00`
- total fiscal da composição: `10.00`
- parcela gerencial excluída: `20.00`
- XML não contém `20.00`, `30.00` nem `qCom=3.0000`
- pagamento fiscal do XML: `10.00`

Evidência: `docs/auditoria/nfce65-etapa-g/exclusao-gerencial.json` e `composicao-mista.json`.

A venda 100% gerencial não gerou documento fiscal.

## 8. Cenários cobertos

- venda 100% fiscal
- venda 100% gerencial
- venda mista fiscal/gerencial
- F12 ON e F12 OFF
- parcela gerencial excluída do XML
- totais comerciais e fiscais diferentes
- pagamento não classificado (`CartaoCredito`)
- mapa de pagamentos ausente
- classificação fiscal incompleta (NCM ausente)
- venda sem cliente
- rejeição e reprocessamento no mesmo documento e número
- persistência e recuperação após reinício do pool

## 9. Testes

- `npm run test:nfce65g` — 3/3
- `npm run test:nfce65f` — 3/3
- `npm run test:nfce65e` — 4/4
- `npm run test:nfce65d` — 13/13
- `npm run test:nfce65c` — 11/11
- `npm run test:nfce65b` — 16/16
- `npm run test:nfce65a` — 19/19
- `npm run typecheck` — ok

`cds_Grafica` permaneceu no journal `0029`, sem tabelas NFC-e novas. A migration 0030 foi aplicada somente no banco descartável.

## 10. Pendências para homologação real

1. Mapa fiscal de pagamentos com aprovação formal do contador.
2. Série NFC-e oficial, CSC e A1 reais, ainda bloqueados.
3. Aplicação da migration 0030 no banco oficial, ainda não autorizada.
4. Abertura do gate de homologação e comunicação SVRS/SEFAZ, ainda proibidas.
5. Ligação da finalização PDV ao motor oficial, fora desta etapa.
6. Rateio fiscal de múltiplos pagamentos mistos, se o contador exigir regra distinta da ordem original.
7. Contingência, produção e TEF continuam desabilitados.
8. IBS/CBS com valores oficiais, quando a vigência exigir o grupo.
