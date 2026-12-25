# PDV — Novo fluxo de pagamento

**Data:** 2026-12-24  
**Status:** etapa concluída para auditoria. Sem migration, sem venda no banco oficial e sem SEFAZ.

## 1. O que mudou

`Finalizar venda` / F10 abre o modal de seleção:

1. Dinheiro  
2. PIX  
3. Débito  
4. Crédito  
6. A Prazo  
Cancelar (ESC)

A forma escolhida abre o modal simples no padrão CDS Sistemas: total da venda, campo único **Valor Recebido**, troco no dinheiro, Confirmar e Cancelar.

Regras do campo único:

- Dinheiro: o valor aplicado à venda é o menor entre o recebido e o saldo restante. Se o recebido superar o saldo, o troco é a diferença.
- PIX, débito, crédito e A Prazo: o valor informado entra como pagamento daquela forma e não pode ultrapassar o saldo restante.
- Pagamento parcial é aceito. Depois de cada lançamento a tela volta à seleção com o saldo atualizado.
- Confirmar a venda só envia quando a soma fecha o total.

A Prazo exige cliente cadastrado (não o consumidor padrão). Cliente bloqueado e limite de crédito seguem as regras já existentes. A venda a prazo grava `contas_receber` e não gera movimento de caixa.

Venda de balcão à vista segue sem exigir seleção de cliente na tela. O overlay de cliente informa `Venda sem identificação`.

Preservados: checkbox `Classificar venda como fiscal` quando há Dinheiro, política F12, separação fiscal/gerencial, ordem fiscal primeiro e gerencial depois, e rastreio de forma, valor, ordem, valor recebido e troco.

Arquivos desta etapa: `src/lib/pdv-pagamentos-ui.ts`, `src/components/pdv-pagamento.tsx`, `src/components/pdv-operacao.tsx`, `src/app/(pdv)/pdv-aprovado.css`, `src/app/(pdv)/pdv/page.tsx`, `src/lib/pdv-venda-finalizar.ts`, `src/lib/pdv-venda-finalizar-db.ts`, `src/lib/pdv-ui-finalizacao.ts`, `tests/pdv-pagamentos-fluxo.test.mjs`, `tests/pdv-ui-finalizacao.test.mjs`.

## 2. Ambiente

Estação Electron isolada: `PDV-PAG — PDV-PAG`, Terminal `#2`, caixa `#2` aberta. Empresa fixture `CDS FIXTURE`. Banco descartável `cds_nfce65g234_55ac96b598b9`. Next em `127.0.0.1:3010`. Rodapé: `F12 F · Fiscal`. Produto `G234-PAR`, 1 un × `10.00`.

Telas: `docs/auditoria/pdv-pagamento-novo/telas/`.  
Payloads: `docs/auditoria/pdv-pagamento-novo/payloads.json`.  
Registros: `docs/auditoria/pdv-pagamento-novo/registros.json`.

Os payloads foram reconstruídos a partir dos recebimentos persistidos, da chave de idempotência e do evento `finalizacao_comercial`.

## 3. Vendas no PDV

Sete vendas confirmadas no banco descartável. Recibos 000017–000022: `DOCUMENTO FISCAL NÃO EMITIDO`. Recibo 000023: `DOCUMENTO FISCAL NÃO EMITIDO · PROCESSAMENTO FISCAL PENDENTE`.

| Venda | Digitação | Recibo / backend |
| --- | --- | --- |
| 000017 | Dinheiro recebido `20,00` | Dinheiro `10.00`, entregue `20.00`, troco `10.00`, `#31`. Consumidor final. |
| 000018 | Dinheiro `5,00` + PIX `5,00` | Dinheiro `5.00` `#32` + PIX `5.00` `#33`. Consumidor final. |
| 000019 | Dinheiro `5,00` + Débito `5,00` | Dinheiro `5.00` `#34` + Cartão de débito `5.00` `#35`. Consumidor final. |
| 000020 | PIX `5,00` + Crédito `5,00` | PIX `5.00` `#36` + Cartão de crédito `5.00` `#37`. Consumidor final. |
| 000021 | Crédito `5,00` + PIX `5,00` | Cartão de crédito `5.00` `#38` + PIX `5.00` `#39`. Consumidor final. |
| 000022 | A Prazo `10,00` | A Prazo `10.00` `#40`. Cliente Prazo PDV. `total_pago=0.00`, `saldo_pendente=10.00`. |
| 000023 | Dinheiro `10,00`, checkbox fiscal marcado | Dinheiro `10.00` `#41`. `classificarVendaComoFiscal=true`. |

Correção e remoção, antes da venda 000018: Dinheiro parcial `5,00` com saldo `5,00`; Corrigir para `4,00` com saldo `6,00`; Remover devolveu a lista vazia e saldo `10,00`. A conferência de remoção foi repetida depois da 000023 e devolveu recebido `R$ 0,00` e saldo `R$ 10,00`. Essa conferência foi cancelada sem gravar venda.

A Prazo sem cliente cadastrado abriu `Selecionar cliente` com `Venda a prazo exige cliente cadastrado.`

Venda 000022 gerou `contas_receber` `#1`: cliente `2`, `pedido_id` nulo, valor `10.00`, status `aberto`, vencimento `2027-01-23`. Não houve movimento de caixa nessa venda.

## 4. Classificação fiscal/gerencial

F12 permaneceu ON.

| Venda | Checkbox | Parcelas | Baixa |
| --- | --- | --- | --- |
| 000017 | desmarcado, 100% dinheiro | fiscal `0.00` / gerencial `10.00` | gerencial `20.0000` → `19.0000` |
| 000018–000022 | desmarcado | fiscal `0.00` / gerencial `10.00` | gerencial, uma unidade por venda, até `14.0000` |
| 000023 | marcado | fiscal `10.00` / gerencial `0.00` | fiscal `5.0000` → `4.0000` |

Nas vendas 000017–000022 o estoque fiscal do item estava `0.0000`, então a baixa dessas vendas saiu do gerencial. Antes da 000023 o estoque fiscal descartável foi reposto para `5.0000` só nesse banco. A 000023 marcada consumiu o livro fiscal.

A 000023 ficou `fiscal_status=pendente` e `emitir_fiscal=true`. O evento registra `Motor fiscal não integrado ao PDV; nenhum documento fiscal foi emitido ou autorizado.` Nenhuma transmissão à SEFAZ.

Estoque ao final: fiscal `4.0000`, gerencial `14.0000`.

## 5. Testes automatizados

| Comando | Resultado |
| --- | --- |
| `pnpm test:pdvpag` | 8/8 |
| `tests/pdv-ui-finalizacao.test.mjs` + `tests/pdv-ui.test.mjs` | 14/14 |
| `pnpm typecheck` | ok |

## 6. Observações para auditoria

O botão Confirmar da lista usa `disabled={enviando || bloqueado || !fecha}`. Com saldo restante o botão continua verde porque `.btn.primary` não tem estilo `:disabled`. As vendas 000017–000023 só foram confirmadas depois do saldo `R$ 0,00`.

A tela de balcão não exige cliente. Como `vendas.cliente_id` permanece obrigatório no schema e esta etapa não aplica migration, a venda à vista sem cliente selecionado continua gravando o consumidor padrão da instalação (`cliente_id=1`, snapshot `Consumidor`).

Com um único campo **Valor Recebido**, dinheiro parcial com troco na mesma forma exigiria receber mais do que o saldo; nesse caso o valor aplicado fecha o saldo e o excedente vira troco. O exemplo do PO (venda `18,00`, dinheiro `10,00`, depois PIX `8,00`) permanece o fluxo parcial.

## 7. Banco oficial, F12 e TEF

As vendas desta etapa rodaram só no Next `3010` com o banco descartável. Nenhuma migration foi aplicada. O banco oficial `cds_Grafica` não recebeu venda. Nenhuma transmissão à SEFAZ. TEF não foi implementado. A última conferência registrada de `cds_Grafica` (G2.3.4) permanece journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, 0 vendas.

## 8. Parada para auditoria

A implementação do novo fluxo de pagamento para aqui.
