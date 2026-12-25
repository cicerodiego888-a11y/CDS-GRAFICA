# CG-NFCE65 G2.3.2 — Composição dos pagamentos

**Data:** 2026-12-24  
**Status:** G2.3.2 concluída para auditoria. Sem migration, sem alteração do banco oficial e sem SEFAZ.

## 1. Causa

A G2.3 aplicava a mesma regra de recebimento ao misto marcado e desmarcado: eletrônico primeiro, dinheiro só para completar o fiscal restante.

Isso cumpria o campo **desmarcado**. No campo **marcado**, o PO exige que PIX, débito, crédito e dinheiro entrem integralmente na composição, sem limitar o dinheiro a completar unidade inteira. A classificação fiscal/gerencial dos itens continua limitada ao estoque de cada livro.

## 2. Arquivos alterados

Criados:
- `tests/nfce65-g232-politica.test.mjs`
- `tests/nfce65-g232-arquitetura.test.mjs`
- `tests/nfce65-g232.test.mjs`
- `docs/auditoria/CG-NFCE65-G232-RELATORIO.md`
- `docs/auditoria/nfce65-g232/evidencias.json`
- `docs/auditoria/nfce65-g232/pix-marcado-parcial.xml`
- `docs/auditoria/nfce65-g232/pix-desmarcado-parcial.xml`

Alterados:
- `src/lib/nfce65/composicao-politica-g2.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `package.json`

Não alterados: F12, baixa de estoque, TEF, gate de homologação, journal `0029`.

## 3. Correção

- Marcado no misto: recebimentos na ordem original. Dinheiro, PIX, débito e crédito entram no fiscal até o total fiscal da parcela de estoque.
- Desmarcado no misto: permanece a parcela da Etapa G. Eletrônico entra primeiro no fiscal; dinheiro só completa o restante da unidade inteira; o excedente fica gerencial.
- Dinheiro 100% desmarcado: venda gerencial. Dinheiro 100% marcado: fiscal conforme estoque fiscal disponível.
- A composição recusa recebimentos que percam ou dupliquem valores.

## 4. Evidências

Banco descartável `cds_nfce65g232_*`. Evidência: `docs/auditoria/nfce65-g232/evidencias.json`.

Venda de 3 un a `10.00`, estoque fiscal parcial `1.0000`, pagamentos dinheiro `12.00` + eletrônico `18.00`:

| Cenário | Resultado |
| --- | --- |
| PIX marcado | fiscal `10.00`; dinheiro fiscal `10.00`; PIX fiscal `0.00`; XML `qCom=1.0000`, `vNF=10.00`, `tPag=01`, `vPag=10.00` |
| PIX desmarcado | fiscal `10.00`; dinheiro fiscal `0.00`; PIX fiscal `10.00`; XML `tPag=17`, `vPag=10.00` |
| Débito marcado / desmarcado | dinheiro fiscal `10.00` / débito fiscal `10.00` |
| Crédito marcado / desmarcado | dinheiro fiscal `10.00` / crédito fiscal `10.00` |
| Estoque total, PIX `6.00` + dinheiro `4.00`, marcado | fiscal `10.00`; XML `vPag` `6.00` e `4.00` |
| Estoque total desmarcado | dinheiro completa a unidade com `4.00` |
| Estoque fiscal inexistente | fiscal `0.00`; XML recusado |
| Dinheiro 100% | desmarcado `0.00`; marcado `10.00` |

Em todos os cenários, `valorFiscal + valorNaoFiscal = valor` de cada recebimento, a soma comercial fecha o total da venda e a soma fiscal dos recebimentos fecha o total fiscal. O XML não leva `20.00` nem `30.00`.

XML marcado: `docs/auditoria/nfce65-g232/pix-marcado-parcial.xml`.  
XML desmarcado: `docs/auditoria/nfce65-g232/pix-desmarcado-parcial.xml`.

## 5. Testes

- `npm run test:nfce65g232` — política 3/3, arquitetura 2/2, PostgreSQL 1/1
- `npm run test:nfce65g23` — 8/8
- `npm run test:nfce65g2` — 8/8
- `npm run test:nfce65g21` — 6/6
- `npm run test:nfce65g22` — 4/4
- `pnpm typecheck` — ok

## 6. Banco oficial e SEFAZ

`cds_Grafica` permaneceu no journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, sem tabelas NFC-e novas. Nenhuma migration foi aplicada. Nenhuma transmissão à SEFAZ. TEF não foi implementado.

## 7. Parada para auditoria

G2.3.2 para aqui.
