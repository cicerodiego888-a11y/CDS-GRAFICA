# CG-NFCE65 G2.3.3 — Ordem imutável fiscal → gerencial

**Data:** 2026-12-24  
**Status:** G2.3.3 concluída para auditoria do PO. Sem migration, sem alteração do banco oficial e sem SEFAZ.

## 1. Causa

A G2.3.2 classificava o misto marcado pela ordem de digitação. Com fiscal `10.00`:

- dinheiro `12.00` + PIX `18.00` → dinheiro fiscal `10.00`
- PIX `18.00` + dinheiro `12.00` → PIX fiscal `10.00`

A ordem de entrada alterava a classificação. O desmarcado já era independente da digitação, porque o eletrônico entrava primeiro.

A baixa continua respeitando F12 e os saldos. A composição agora fecha os itens fiscais, depois os gerenciais, e só então distribui os recebimentos.

## 2. Arquivos alterados

Criados:
- `tests/nfce65-g233-politica.test.mjs`
- `tests/nfce65-g233-arquitetura.test.mjs`
- `tests/nfce65-g233.test.mjs`
- `docs/auditoria/CG-NFCE65-G233-RELATORIO.md`
- `docs/auditoria/nfce65-g233/evidencias.json`
- `docs/auditoria/nfce65-g233/pix-marcado-dinheiro-pix.xml`
- `docs/auditoria/nfce65-g233/pix-marcado-pix-dinheiro.xml`
- `docs/auditoria/nfce65-g233/pix-desmarcado-dinheiro-pix.xml`
- `docs/auditoria/nfce65-g233/pix-desmarcado-pix-dinheiro.xml`

Alterados:
- `src/lib/nfce65/composicao-politica-g2.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `tests/nfce65-g232-arquitetura.test.mjs`
- `package.json`

Não alterados: F12, baixa de estoque, regra de dinheiro 100% desmarcado, TEF, gate de homologação, journal `0029`.

## 3. Correção

1. Itens e valores fiscais são calculados primeiro, a partir da parcela já limitada por F12 e estoque.
2. Itens e valores gerenciais restantes são calculados em seguida.
3. Recebimentos são distribuídos depois, preservando meios e valores originais.
4. Marcado no misto: dinheiro entra no fiscal independentemente da ordem de digitação; o eletrônico cobre o restante fiscal.
5. Desmarcado no misto: eletrônico primeiro; dinheiro só completa a unidade inteira.
6. O XML só é gerado depois de conferir as duas parcelas e os recebimentos.

## 4. Testes comparativos

Banco descartável `cds_nfce65g233_*`. Evidência: `docs/auditoria/nfce65-g233/evidencias.json`.

Venda de 3 un a `10.00`, estoque fiscal parcial `1.0000`. As duas ordens produziram a mesma classificação:

| Pagamentos | Campo | Fiscal | XML |
| --- | --- | --- | --- |
| Dinheiro + PIX e PIX + dinheiro | marcado | dinheiro `10.00`; PIX `0.00` | `tPag=01`, `vPag=10.00`, `qCom=1.0000`, `vNF=10.00` |
| Dinheiro + PIX e PIX + dinheiro | desmarcado | PIX `10.00`; dinheiro `0.00` | `tPag=17`, `vPag=10.00`, `qCom=1.0000`, `vNF=10.00` |
| Dinheiro + débito e débito + dinheiro | marcado / desmarcado | mesma regra do PIX | XML só fiscal |
| Dinheiro + crédito e crédito + dinheiro | marcado / desmarcado | mesma regra do PIX | XML só fiscal |
| Estoque total, PIX `6.00` + dinheiro `4.00` | marcado e desmarcado | as duas ordens fecham `10.00` | `vPag` `6.00` e `4.00` |
| Estoque fiscal inexistente | marcado | fiscal `0.00` nas duas ordens | XML recusado |
| Dinheiro 100% | desmarcado / marcado | `0.00` / `10.00` | regra preservada |

Em todos os cenários, `valorFiscal + valorNaoFiscal = valor`, a soma comercial fecha a venda e a soma fiscal dos recebimentos fecha o total fiscal.

## 5. Testes

- `npm run test:nfce65g233` — política 3/3, arquitetura 2/2, PostgreSQL 1/1
- `npm run test:nfce65g232` — 6/6
- `npm run test:nfce65g23` — 8/8
- `npm run test:nfce65g2` — 8/8
- `npm run test:nfce65g21` — 6/6
- `npm run test:nfce65g22` — 4/4
- `pnpm typecheck` — ok

## 6. Banco oficial e SEFAZ

`cds_Grafica` permaneceu no journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, sem tabelas NFC-e novas. Nenhuma migration foi aplicada. Nenhuma transmissão à SEFAZ. TEF não foi implementado.

## 7. Parada para auditoria

G2.3.3 para aqui.
