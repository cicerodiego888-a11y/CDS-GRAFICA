# PDV — Reestruturar fluxo de pagamentos

**Data:** 2026-12-24  
**Status:** etapa concluída para auditoria. Sem migration oficial, sem venda no banco oficial e sem SEFAZ.

## 1. O que mudou

`Finalizar venda` / F10 abre o modal de formas: Dinheiro, PIX, Cartão de débito e Cartão de crédito. A forma escolhida abre o modal de valor. A venda aceita pagamento parcial e várias formas. O modal lista os recebimentos, o total recebido e o saldo restante, com Corrigir e Remover. Confirmar só envia quando a soma fecha o total da venda.

O controle `outra forma` saiu da barra lateral. O checkbox `Classificar venda como fiscal` permanece no modal quando há Dinheiro. O payload continua:

`classificarVendaComoFiscal: campoFiscalVisivel() && classificarVendaComoFiscal`

F12, regras fiscais/gerenciais, TEF e transmissão SEFAZ não foram alterados nesta etapa. A tela informa que não processa PIX externo, TEF nem autorização bancária.

Na UI, cada lançamento recebe um id local `pag-…`. No backend, `pagamentos_recebimentos` grava `id`, `forma_pagamento`, `valor` e `ordem`.

Arquivos desta etapa: `src/lib/pdv-pagamentos-ui.ts`, `src/components/pdv-pagamento.tsx`, `src/components/pdv-operacao.tsx`, `src/app/(pdv)/pdv-aprovado.css`, `tests/pdv-pagamentos-fluxo.test.mjs`.

## 2. Ambiente

Estação Electron isolada: `PDV-PAG — PDV-PAG`, Terminal `#2`, caixa aberta. Empresa fixture `CDS FIXTURE`. Banco descartável `cds_nfce65g234_55ac96b598b9`. Next em `127.0.0.1:3010`. Rodapé: `F12 F · Fiscal`. Produto `G234-PAR`, 1 un × `10.00`. Checkbox fiscal desmarcado em todas as vendas desta etapa.

Telas: `docs/auditoria/pdv-pagamentos/telas/`.  
Registros: `docs/auditoria/pdv-pagamentos/registros.json`.

## 3. Vendas no PDV

Cinco vendas confirmadas, todas `fiscal_status=nao_aplicavel`, `emitir_fiscal=false`. Recibo: `DOCUMENTO FISCAL NÃO EMITIDO`.

| Venda | Digitação | Recibo / backend |
| --- | --- | --- |
| 000011 | Dinheiro `10.00` | Dinheiro `10.00`, recebimento `#21` |
| 000012 | PIX `10.00` | PIX `10.00`, recebimento `#22` |
| 000013 | Dinheiro `4.00` + PIX `6.00` | Dinheiro `4.00` `#23` + PIX `6.00` `#24` |
| 000014 | Cartão de débito `4.00` + Dinheiro `6.00` | Débito `4.00` `#25` + Dinheiro `6.00` `#26` |
| 000015 | Cartão de crédito `4.00` + PIX `6.00` | Crédito `4.00` `#27` + PIX `6.00` `#28` |

Antes da venda 000013: Dinheiro parcial `4.00` com saldo `6.00`; PIX `4.00` corrigido para `3.00` com saldo `7.00`; Remover devolveu a lista vazia e saldo `10.00`. Depois a venda foi fechada com Dinheiro `4.00` + PIX `6.00`.

Estoque após a venda 15: fiscal `0.0000`, gerencial `15.0000`. As cinco unidades saíram do gerencial.

## 4. Testes

| Comando | Resultado |
| --- | --- |
| `pnpm test:pdvpag` | 6/6 |
| `pnpm test:pdv09` | 5/5 |
| `tests/pdv-ui-finalizacao.test.mjs` | 9/9 |
| `pnpm test:nfce65g21` | 6/6 |
| `pnpm test:nfce65g23` | 8/8 |
| arquitetura G2 / G2.1 / G2.3 | 6/6 |
| `pnpm typecheck` | ok |
| `pnpm test:pdv11` HTTP | falhou no encerramento: `terminando a conexão devido a um comando do administrador` / `Connection terminated unexpectedly` |

O HTTP de PDV-11 cria e derruba um banco descartável próprio. A falha ocorreu na conexão ao encerrar o teste, o mesmo padrão já visto nesta máquina. As rotas de finalização desta etapa foram exercitadas pelas cinco vendas no PDV isolado (`POST /api/pdv/vendas/finalizar` 201).

## 5. Observação para auditoria

O botão Confirmar usa `disabled={enviando || bloqueado || !fecha}`. Nas telas com saldo restante, o botão continua verde porque `.btn.primary` não tem estilo `:disabled`. A confirmação das vendas 000011–000015 só ocorreu depois do saldo `R$ 0,00`.

## 6. Banco oficial, F12 e TEF

As vendas desta etapa rodaram só no Next `3010` com o banco descartável. Nenhuma migration foi aplicada. Nenhuma transmissão à SEFAZ. F12 e TEF não foram alterados. A última conferência registrada de `cds_Grafica` (G2.3.4) permanece journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, 0 vendas.

## 7. Parada para auditoria

A reestruturação do fluxo de pagamentos para aqui.
