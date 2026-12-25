# CG-NFCE65 G2.3.4 — Validação final no PDV

**Data:** 2026-12-24  
**Status:** G2.3.4 concluída para auditoria. Sem migration oficial, sem venda no banco oficial e sem SEFAZ.

## 1. Estação e ambiente

Estação Electron identificada no PDV: `PDV-G234 — PDV-G234`, Terminal `#1`, caixa aberta. Empresa fixture `CDS FIXTURE`. Banco descartável `cds_nfce65g234_55ac96b598b9`. Next em `127.0.0.1:3010`. F12 da fixture: `ADMINISTRADOR` + `TODOS` + `globalAtivo true`. Rodapé do PDV: `F12 F · Fiscal`.

Produto `G234-PAR`, 3 un × `10.00` = `30.00`. Estoque fiscal reposto em `1.0000` entre as vendas. Pagamentos mistos: dinheiro `12.00` + eletrônico `18.00`.

Telas: `docs/auditoria/nfce65-g234/telas/`.  
Registros: `docs/auditoria/nfce65-g234/registros.json`.  
Composição e XML: `docs/auditoria/nfce65-g234/evidencias.json` e `docs/auditoria/nfce65-g234/xml/`.

## 2. Vendas no PDV

Dez vendas confirmadas, todas `fiscal_status=pendente`. Recibo preserva meios e valores originais. Mensagem: `DOCUMENTO FISCAL NÃO EMITIDO · PROCESSAMENTO FISCAL PENDENTE`.

| Venda | Digitação | Campo | Recibo |
| --- | --- | --- | --- |
| 1 | Dinheiro + PIX | marcado | Dinheiro `12.00` + PIX `18.00` |
| 2 | PIX + dinheiro | marcado | PIX `18.00` + Dinheiro `12.00` |
| 3 | Dinheiro + PIX | desmarcado | Dinheiro `12.00` + PIX `18.00` |
| 4 | PIX + dinheiro | desmarcado | PIX `18.00` + Dinheiro `12.00` |
| 5 | Dinheiro + débito | marcado | Dinheiro `12.00` + Cartão de débito `18.00` |
| 6 | Dinheiro + débito | desmarcado | Dinheiro `12.00` + Cartão de débito `18.00` |
| 7 | Dinheiro + crédito | marcado | Dinheiro `12.00` + Cartão de crédito `18.00` |
| 8 | crédito + dinheiro | marcado | Cartão de crédito `18.00` + Dinheiro `12.00` |
| 9 | Dinheiro + crédito | desmarcado | Dinheiro `12.00` + Cartão de crédito `18.00` |
| 10 | crédito + dinheiro | desmarcado | Cartão de crédito `18.00` + Dinheiro `12.00` |

O rádio `Cartão · TEF` grava `Cartão de crédito`. Débito entra só como outra forma. A ordem débito primeiro não está disponível na tela do PDV.

## 3. Baixa, parcelas, recebimentos e XML

Em todas as vendas: parcela fiscal `1.0000` / `10.00` e gerencial `2.0000` / `20.00`. Baixa fiscal `1.0000` e gerencial `2.0000` por venda. Após a venda 10: fiscal `0.0000`, gerencial `20.0000`.

`pagamentos_recebimentos` guarda forma, valor e ordem originais. Payload em `venda_eventos.finalizacao_comercial` guarda `classificarVendaComoFiscal`.

| Campo | Classificação | XML |
| --- | --- | --- |
| marcado, qualquer ordem | dinheiro fiscal `10.00`; eletrônico fiscal `0.00` | `tPag=01`, `vPag=10.00`, `qCom=1.0000`, `vNF=10.00` |
| desmarcado PIX, qualquer ordem | PIX fiscal `10.00`; dinheiro fiscal `0.00` | `tPag=17`, `vPag=10.00` |
| desmarcado débito | débito fiscal `10.00`; dinheiro fiscal `0.00` | `tPag=04`, `vPag=10.00` |
| desmarcado crédito, qualquer ordem | crédito fiscal `10.00`; dinheiro fiscal `0.00` | `tPag=03`, `vPag=10.00` |

A ordem de digitação não alterou a composição. XML de homologação composto depois da venda, sem transmissão.

## 4. Banco oficial, F12 e TEF

`cds_Grafica` permaneceu no journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, 0 vendas. Nenhuma migration oficial. Nenhuma transmissão à SEFAZ. F12 e TEF não foram alterados.

## 5. Parada para auditoria

G2.3.4 para aqui.
