# Correção — Pagamento parcial em dinheiro

**Data:** 2026-12-24  
**Status:** correção concluída para auditoria. Sem migration, sem venda no banco oficial e sem SEFAZ.

## 1. O que mudou

No modal de dinheiro:

- `Valor em dinheiro` passou a `Valor que será pago nesta forma`.
- `Valor recebido` passou a `Valor entregue pelo cliente`.
- O valor pago nesta forma pode ser menor que o saldo restante da venda.
- O valor entregue precisa ser igual ou superior ao valor pago nesta forma.
- O troco é só `valor entregue − valor pago nesta forma`.
- Entregar menos que o valor pago nesta forma aparece como `Valor entregue insuficiente`. Entregar `5,00` para pagar `5,00` de uma venda de `10,00` não é tratado como troco insuficiente.
- Depois do lançamento parcial, a tela volta à lista com o saldo atualizado e permite completar com PIX, débito ou crédito.
- `Exato` usa o valor já informado nesta forma e não devolve o campo ao saldo total.

F12, classificação fiscal/gerencial, estoque, TEF e o banco oficial não foram alterados.

## 2. Teste obrigatório

Venda de `R$ 10,00` no PDV isolado `PDV-PAG`, Next `127.0.0.1:3010`, banco descartável `cds_nfce65g234_55ac96b598b9`.

1. Dinheiro: pago `5,00`, entregue `5,00`, troco `R$ 0,00`.
2. Lista: recebido `R$ 5,00`, saldo restante `R$ 5,00`.
3. PIX: `5,00` para fechar o saldo.
4. Confirmação da venda `000016`: Dinheiro `R$ 5,00` + PIX `R$ 5,00`. Recibo: `DOCUMENTO FISCAL NÃO EMITIDO`.

Backend:

| Recebimento | Forma | Valor | Entregue | Troco |
| --- | --- | --- | --- | --- |
| `#29` | Dinheiro | `5.00` | `5.00` | `0.00` |
| `#30` | PIX | `5.00` | `5.00` | `0.00` |

Estoque após a venda: fiscal `0.0000`, gerencial `14.0000`. A unidade saiu do gerencial.

Telas: `docs/auditoria/pdv-pagamentos-parcial/telas/`.  
Registros: `docs/auditoria/pdv-pagamentos-parcial/registros.json`.

## 3. Testes automatizados

| Comando | Resultado |
| --- | --- |
| `pnpm test:pdvpag` | 8/8 |
| `tests/pdv-ui-finalizacao.test.mjs` | 9/9 |
| `pnpm typecheck` | ok |

## 4. Parada para auditoria

A correção do pagamento parcial em dinheiro para aqui.
