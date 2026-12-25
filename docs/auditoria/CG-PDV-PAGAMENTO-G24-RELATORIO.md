# G2.4 — Acabamento do fluxo de pagamento

**Data:** 2026-12-24  
**Status:** etapa concluída para auditoria. Sem migration, sem venda no banco oficial e sem SEFAZ.

## 1. O que mudou

O botão **Confirmar** da lista de pagamentos passa a ter estilo visual de desabilitado quando existe saldo restante. O atributo `disabled` já existia; faltava o CSS de `.btn.primary:disabled`.

O backend recusa confirmação incompleta com `PAGAMENTOS_DIVERGENTES` (HTTP 409) e a mensagem `O total da venda ainda não está quitado. Recebido X de Y.` Nenhuma venda é persistida nesse caso.

A Prazo continua exigindo cliente cadastrado, distinto do consumidor padrão.

Arquivos desta etapa: `src/app/(pdv)/pdv-aprovado.css`, `src/lib/pdv-venda-finalizar.ts`, `src/lib/pdv-ui-finalizacao.ts`, `tests/pdv-pagamentos-fluxo.test.mjs`, `tests/pdv-venda-finalizar.test.mjs`, `tests/pdv-ui-finalizacao.test.mjs`.

## 2. Ambiente

Estação Electron isolada: `PDV-PAG — PDV-PAG`, Terminal `#2`, caixa `#2` aberta. Empresa fixture `CDS FIXTURE`. Banco descartável `cds_nfce65g234_55ac96b598b9`. Next em `127.0.0.1:3010`. Rodapé: `F12 F · Fiscal`. Produto `G234-PAR`, 1 un × `10.00`.

Telas: `docs/auditoria/pdv-g24/telas/`.  
HTTP incompleto: `docs/auditoria/pdv-g24/http-incompleto.json`.  
Registros: `docs/auditoria/pdv-g24/registros.json`.  
Schema de cliente: `docs/auditoria/pdv-g24/schema-cliente.json`.

## 3. Testes pedidos

| Teste | Resultado |
| --- | --- |
| Saldo restante | Lista com Dinheiro `5,00` e saldo `R$ 5,00`. **Confirmar** cinza e desabilitado. Tela `01-saldo-restante-confirmar-desabilitado.webp`. |
| Saldo quitado | Dinheiro `5,00` + PIX `5,00`, saldo `R$ 0,00`. **Confirmar** verde e habilitado. Tela `02-saldo-quitado-confirmar-habilitado.webp`. |
| Confirmação incompleta no backend | `POST /api/pdv/vendas/finalizar` com Dinheiro `5.00` em venda `10.00`: HTTP `409`, `PAGAMENTOS_DIVERGENTES`, `Recebido 5.00 de 10.00`. Vendas permaneceram `23`. |
| Venda à vista sem cliente selecionado | Vendas `000024` e `000025`. Tela mostrou `Consumidor final`. Persistência atual: `cliente_id=1`, snapshot `Consumidor`. |
| Venda a prazo com cliente | Venda `000026`, `Cliente Prazo PDV` (`cliente_id=2`). `contas_receber` `#2`, `total_pago=0.00`, `saldo_pendente=10.00`. Sem movimento de caixa. |
| Pagamentos e classificação | Formas, valores e ordem preservados. Classificação fiscal/gerencial preservada. |

## 4. Vendas no PDV

| Venda | Digitação | Recibo / backend |
| --- | --- | --- |
| 000024 | Dinheiro `5,00` + PIX `5,00`, sem cliente selecionado | Dinheiro `5.00` `#42` + PIX `5.00` `#43`. Snapshot `Consumidor`. |
| 000025 | Dinheiro `10,00`, checkbox fiscal desmarcado, sem cliente selecionado | Dinheiro `10.00` `#44`. Snapshot `Consumidor`. |
| 000026 | A Prazo `10,00` com Cliente Prazo PDV | A Prazo `10.00` `#45`. Cliente `2`. |

## 5. Classificação fiscal/gerencial

F12 permaneceu ON. Checkbox fiscal desmarcado nas vendas com Dinheiro.

| Venda | Pagamento | Parcelas | Baixa |
| --- | --- | --- | --- |
| 000024 | misto, checkbox desmarcado | fiscal `10.00` / gerencial `0.00` | fiscal `4.0000` → `3.0000` |
| 000025 | 100% dinheiro, checkbox desmarcado | fiscal `0.00` / gerencial `10.00` | gerencial `14.0000` → `13.0000` |
| 000026 | A Prazo | fiscal `10.00` / gerencial `0.00` | fiscal `3.0000` → `2.0000` |

A 000024 mista desmarcada preservou a prioridade F12, como na regra já vigente. A 000025 em dinheiro desmarcado permaneceu gerencial. Nenhuma transmissão à SEFAZ.

Estoque ao final: fiscal `2.0000`, gerencial `13.0000`.

## 6. Testes automatizados

| Comando | Resultado |
| --- | --- |
| `pnpm test:pdvpag` | 9/9 |
| `pnpm test:pdv10` | 21/21 |
| `tests/pdv-ui-finalizacao.test.mjs` + `tests/pdv-ui.test.mjs` | 14/14 |
| `pnpm typecheck` | ok |

## 7. Obrigatoriedade de `cliente_id`

Investigação só no banco descartável. Nenhuma migration foi aplicada.

Estado atual:

- `vendas.cliente_id` é `NOT NULL`, com FK para `clientes`.
- `vendas.cliente_nome_snapshot` é `NOT NULL`.
- `documentos_fiscais.cliente_id` é `NOT NULL`.
- `contas_receber.cliente_id` é `NOT NULL`.
- A UI de balcão permite `Consumidor final` / `Venda sem identificação` e envia `clienteId` só quando há seleção.
- Sem `clienteId`, o adapter grava o consumidor padrão da instalação. Nas vendas 000024 e 000025 isso resultou em `cliente_id=1`, snapshot `Consumidor`.
- A composição e a reserva de NFC-e oficial já recusam venda sem cliente.

O consumidor padrão não deve permanecer como vínculo obrigatório definitivo da venda à vista.

### Proposta para o PO (não executar nesta etapa)

1. Tornar `vendas.cliente_id` anulável. Manter a FK quando houver cliente.
2. Venda à vista sem identificação: gravar `cliente_id` nulo e `cliente_nome_snapshot = 'Consumidor final'`. Documento snapshot continua opcional.
3. Encerrar o fallback automático ao consumidor padrão na finalização do PDV.
4. A Prazo continua exigindo cliente cadastrado, distinto do consumidor padrão. `contas_receber.cliente_id` permanece obrigatório.
5. NFC-e oficial continua exigindo cliente. `documentos_fiscais.cliente_id` pode permanecer `NOT NULL`. Venda à vista sem identificação segue gerencial até haver cliente identificado antes da emissão fiscal.
6. Vendas já gravadas com consumidor padrão permanecem como histórico. A mudança vale para vendas novas, depois da migration aprovada.

Essa proposta exige migration. Aguardando decisão do PO antes de qualquer alteração estrutural.

## 8. Banco oficial, F12 e TEF

As vendas desta etapa rodaram só no Next `3010` com o banco descartável. Nenhuma migration foi aplicada. O banco oficial `cds_Grafica` não recebeu venda. Nenhuma transmissão à SEFAZ. F12, estoque, TEF e transmissão SEFAZ não foram alterados. A última conferência registrada de `cds_Grafica` (G2.3.4) permanece journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, 0 vendas.

## 9. Parada para auditoria

O acabamento do fluxo de pagamento para aqui. A obrigatoriedade de cliente na venda à vista depende de decisão do PO sobre a proposta acima.
