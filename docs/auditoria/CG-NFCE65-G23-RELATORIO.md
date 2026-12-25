# CG-NFCE65 G2.3 — Pagamento misto e integridade de produtos inteiros

**Data:** 2026-12-24  
**Status:** G2.3 concluída para auditoria. Sem migration, sem alteração do banco oficial e sem SEFAZ.

## 1. Arquivos alterados

Criados:
- `tests/nfce65-g23-politica.test.mjs`
- `tests/nfce65-g23-arquitetura.test.mjs`
- `tests/nfce65-g23.test.mjs`
- `docs/auditoria/CG-NFCE65-G23-RELATORIO.md`
- `docs/auditoria/nfce65-g23/evidencias.json`
- `docs/auditoria/nfce65-g23/pix-dinheiro-marcado.xml`
- `docs/auditoria/nfce65-g23/estoque-parcial-marcado.xml`

Alterados:
- `src/lib/nfce65/composicao-politica-g2.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `src/lib/nfce65/index.ts`
- `tests/nfce65-g2-politica.test.mjs`
- `package.json`

Não alterados: F12, baixa de estoque, regra de dinheiro 100% desmarcado, TEF, gate de homologação, journal `0029`.

## 2. Política implementada

1. O campo **Classificar venda como fiscal** permanece disponível quando há dinheiro, inclusive no misto com PIX, débito ou crédito.
2. Campo marcado: a composição fiscal segue a parcela da baixa, limitada ao estoque fiscal disponível.
3. Campo desmarcado no misto: permanece a parcela persistida da Etapa G. Nenhuma política nova foi criada.
4. Produto inteiro não é fracionado. Se o eletrônico não fecha o valor fiscal da unidade, parte do dinheiro completa esse valor.
5. A composição confere quantidade vendida, saldo já refletido na parcela, valor comercial e total recebido.
6. Recebimentos: o eletrônico entra primeiro no fiscal; o dinheiro completa o restante fiscal; o que sobra fica gerencial.
7. O XML leva somente itens, quantidades, valores e pagamentos fiscais.

A regra de 100% dinheiro desmarcado continua gerencial em toda a cadeia.

## 3. Evidências

Banco descartável `cds_nfce65g23_*`. Evidência: `docs/auditoria/nfce65-g23/evidencias.json`.

| Cenário | Resultado |
| --- | --- |
| PIX 6,00 + dinheiro 4,00, marcado, estoque total | fiscal `10.00`; dinheiro completa `4.00`; XML `qCom=1.0000`, `vNF=10.00`, `vPag` `6.00` e `4.00` |
| Débito 7,00 + dinheiro 3,00, marcado | dinheiro completa `3.00`; `vNF=10.00` |
| Crédito 8,00 + dinheiro 2,00, marcado | dinheiro completa `2.00` |
| Estoque fiscal parcial, 3 un, marcado | fiscal `10.00`, gerencial `20.00`; XML só `1.0000` / `10.00` |
| Estoque fiscal inexistente, marcado | fiscal `0.00`; XML recusado |
| KG 0,7500, marcado, fiscal 0,5000 | quantidade fiscal fracionada preservada; dinheiro completa `1.00` |
| Misto desmarcado | `parcela_persistida`; fiscal `10.00` |
| Dinheiro 100% desmarcado | fiscal `0.00` |

XML do misto marcado: `docs/auditoria/nfce65-g23/pix-dinheiro-marcado.xml`.  
XML do estoque parcial: `docs/auditoria/nfce65-g23/estoque-parcial-marcado.xml`.

## 4. Testes

- `npm run test:nfce65g23` — política 5/5, arquitetura 2/2, PostgreSQL 1/1
- `npm run test:nfce65g2` — ok
- `npm run test:nfce65g21` — 6/6
- `npm run test:nfce65g22` — 4/4
- `pnpm typecheck` — ok

No PDV em `http://localhost:3000/pdv`: o campo aparece em dinheiro e some em PIX. A estação ainda não identificada e o caixa fechado impediram lançar item e exercitar o misto na tela. Não houve finalização no banco oficial.

## 5. Banco oficial e SEFAZ

`cds_Grafica` permaneceu no journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, sem tabelas NFC-e novas. Nenhuma migration foi aplicada. Nenhuma transmissão à SEFAZ. TEF não foi implementado.

## 6. Parada para auditoria

G2.3 para aqui.
