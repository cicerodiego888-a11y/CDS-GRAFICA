# CG-PDV-11 — Integração da finalização na interface do PDV

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-09, CG-PDV-10  
**Tipo:** UI operacional integrada ao endpoint aprovado de finalização

---

## 1. Objetivo

Integrar a tela `/pdv` ao `POST /api/pdv/vendas/finalizar` para o operador consultar produtos, montar o carrinho, conferir valores do servidor, registrar formas de recebimento, visualizar o troco oficial, finalizar a venda e receber a confirmação.

O valor definitivo continua sendo o retornado pelo servidor. O frontend não recalcula preço, total ou troco como autoridade.

---

## 2. Arquivos

| Arquivo | Ação |
|---------|------|
| `src/app/(app)/pdv/page.tsx` | Operador da sessão e permissão `pdv.vender` |
| `src/components/pdv-operacao.tsx` | Carrinho existente + finalização, idempotência e confirmação |
| `src/components/pdv-pagamento.tsx` | **Criado** — modal de pagamento e confirmação |
| `src/lib/pdv-ui-finalizacao.ts` | **Criado** — chave, payload e mensagens; sem regra de preço/troco |
| `tests/pdv-ui.test.mjs` | PDV-09: continua sem abrir/fechar caixa e sem `localStorage` |
| `tests/pdv-ui-finalizacao.test.mjs` | **Criado** — contrato estrutural da UI |
| `tests/pdv-ui-finalizacao-http.test.mjs` | **Criado** — rotas reais em PostgreSQL descartável |
| `tests/stubs/next-headers-mock.mjs` | **Criado** — cookie de sessão nos testes de rota |
| `tests/stubs/pdv11-hook.mjs` | **Criado** |
| `tests/stubs/register-pdv11.mjs` | **Criado** |
| `package.json` | Script `test:pdv11` |
| `docs/CG-PDV-11-RELATORIO.md` | Este relatório |

**Não alterados:** migrations, `schema.ts`, motor CG-PDV-10 (`pdv-venda-finalizar.ts` / adapter / rota), motores fiscais, DPAPI, instalação Electron, banco oficial `cds_Grafica`.

---

## 3. Componentes reutilizados

- Tela `/pdv` e `PdvOperacao` da CG-PDV-09.
- Consulta de terminais ativos e caixa aberto.
- Catálogo com as três origens: `produto_comercial`, `produto_grafico`, `servico_grafico`.
- `POST /api/pdv/carrinho/calcular` a cada mudança de quantidade.
- `POST /api/pdv/vendas/finalizar` da CG-PDV-10.
- `FORMAS_PAGAMENTO_PADRAO`: Dinheiro, PIX, Cartão de crédito, Cartão de débito, Transferência, Boleto.
- Padrão visual `Card`, `Field`, `Badge`, `btn` e `input`.
- Persistência da tentativa pendente em `sessionStorage` (mesmo critério da CG-PDV-09: sem `localStorage`).

---

## 4. Fluxo visual de pagamento

1. Operador adiciona itens e altera quantidades.  
2. Totais só aparecem depois de `POST /api/pdv/carrinho/calcular`.  
3. **Finalizar venda** abre o modal **Pagamento da venda**.  
4. O modal mostra o **total do servidor** e informa que a tela registra a forma de recebimento, sem processar cartão, PIX externo, TEF ou autorização bancária.  
5. Dinheiro aceita **valor recebido**. O troco oficial só aparece após a confirmação do servidor.  
6. Formas combinadas usam **Adicionar forma**.  
7. **Confirmar recebimento e finalizar** envia o payload e desabilita o botão enquanto a requisição está em andamento.  
8. HTTP 201 ou replay 200 abre **VENDA FINALIZADA** / **DOCUMENTO FISCAL NÃO EMITIDO**.  
9. O carrinho só é limpo depois dessa confirmação válida. **Nova venda** encerra o comprovante operacional.

Payload enviado: `terminalId`, `caixaSessaoId`, `idempotencyKey`, `itens[{produtoId,quantidade}]`, `pagamentos[{formaPagamento,valor,valorEntregue?}]`. Sem preço e sem total do frontend.

---

## 5. Integração com CG-PDV-10

A UI consome o contrato aprovado, sem alterar o motor:

- Sucesso: `201` venda nova ou `200` replay, corpo `{ dados, idempotente }`.  
- `dados.total`, `dados.itens`, `dados.recebimentos`, `dados.troco`, `dados.fiscalStatus = nao_emitido`.  
- Troco exibido é `dados.troco`.  
- Códigos tratados com mensagem ao operador: `IDEMPOTENCY_CONFLITO`, `SESSAO_CAIXA_FECHADA`, `TERMINAL_INATIVO`, `SALDO_INSUFICIENTE`, `PRODUTO_INDISPONIVEL`, `PRODUTO_AUSENTE`, `CLIENTE_AUSENTE`, `TERMINAL_AUSENTE`, `CAIXA_AUSENTE`, `PAGAMENTOS_DIVERGENTES`.

Serviços gráficos seguem sem baixa de estoque. Insumos continuam fora do PDV.

---

## 6. Idempotência

- Uma chave `pdv-<uuid>` por venda, gerada ao abrir o pagamento.  
- A mesma chave é reutilizada no retry do mesmo payload.  
- Clique duplicado é bloqueado por `enviandoRef` e botão desabilitado.  
- Timeout, abort ou resposta incompleta: chave e payload ficam em `sessionStorage`; o operador só pode **Repetir mesma solicitação**.  
- Erro conhecido (exceto conflito) libera nova tentativa com nova chave, porque o payload pode ser corrigido.  
- `IDEMPOTENCY_CONFLITO` mantém o bloqueio até reconciliação.  
- Estado e chave nova só depois de confirmação válida.

O backend de idempotência da CG-PDV-10 não foi modificado.

---

## 7. Evidência de venda finalizada

Prova visual e HTTP em instância isolada (`127.0.0.1:3011`) apontando para PostgreSQL descartável `cds_pdv11_ui_*`. Login de laboratório, empresa `PDV11 UI Lab`. `cds_Grafica` não recebeu escrita de teste.

| Prova | Evidência |
|-------|-----------|
| Catálogo com as três origens | Arte / Banner / Caneta |
| Quantidade 1 → 2 da Caneta | Subtotal servidor `R$ 5,00` |
| Modal com total do servidor | `R$ 185,00` |
| Dinheiro recebido `200,00` | Troco do servidor `R$ 15,00` |
| Venda mista | Número **#1**, total `R$ 185,00` |
| `POST …/finalizar` | **201** |
| Clique duplicado | 1 venda no banco isolado |
| Pagamento combinado | Venda **#2**: Dinheiro `2,00` + PIX `3,00` |
| Resultado desconhecido + repetição | UI pediu reconciliação; replay **200**; venda **#3** única |
| Carrinho limpo só após confirmação | Carrinho permaneceu em estoque insuficiente, caixa fechado e terminal inativo |
| Documento fiscal | Tela: **DOCUMENTO FISCAL NÃO EMITIDO**; `documentos_fiscais = 0` |

Após as três vendas isoladas: Caneta `10 → 5`, Banner `3 → 2`, serviço sem saldo. Banco descartável destruído ao final. No oficial: `0` vendas com chave `pdv-%` e `0` empresas `PDV11 UI Lab`.

A instância oficial em `:3000` exigiu login e não foi usada para gravar venda.

---

## 8. Testes executados

`pnpm test:pdv11` → **8/8** estruturais + **1/1** rotas reais isoladas **PASS**  
`pnpm typecheck` → **PASS**

| Caso obrigatório | Resultado |
|------------------|-----------|
| 1. Adição de papelaria | **PASS** (UI isolada) |
| 2. Adição de produto gráfico | **PASS** (UI isolada) |
| 3. Adição de serviço gráfico | **PASS** (UI isolada) |
| 4. Alteração de quantidade | **PASS** (UI isolada) |
| 5. Atualização do cálculo | **PASS** (UI + `POST /carrinho/calcular`) |
| 6. Abertura do modal de pagamento | **PASS** (UI isolada) |
| 7. Pagamento em dinheiro | **PASS** (UI + HTTP 201) |
| 8. Exibição do troco retornado | **PASS** (`R$ 15,00` do servidor) |
| 9. Pagamento combinado | **PASS** (UI isolada + rota) |
| 10. Finalização HTTP 201 | **PASS** |
| 11. Replay HTTP 200 | **PASS** (rota isolada + retry da UI) |
| 12. Clique duplicado sem duplicar venda | **PASS** (1 venda após duplo clique) |
| 13. Timeout e repetição idempotente | **PASS** (aborto após o servidor gravar; retry da mesma chave → 200; 1 venda) |
| 14. Estoque insuficiente | **PASS** (`SALDO_INSUFICIENTE`; carrinho preservado) |
| 15. Caixa fechado | **PASS** (`SESSAO_CAIXA_FECHADA`; carrinho preservado) |
| 16. Terminal inativo | **PASS** (`TERMINAL_INATIVO`; carrinho preservado) |
| 17. Limpeza do carrinho só após confirmação | **PASS** |
| 18. Documento fiscal não emitido | **PASS** |

A rota isolada também comprovou: três origens no catálogo, total `185.00` após quantidades, preço adulterado ignorado, replay 200, pagamento combinado, concorrência da mesma chave, `SALDO_INSUFICIENTE`, `SESSAO_CAIXA_FECHADA` e `TERMINAL_INATIVO`.

### Regressões

| Suite | Resultado |
|-------|-----------|
| `test:pdv04` | 11/11 PASS |
| `test:pdv05` | 9/9 PASS |
| `test:pdv06` | 7/7 PASS |
| `test:pdv07` | 14/14 PASS |
| `test:pdv08` | 13/13 PASS |
| `test:pdv09` | 4/4 PASS |
| `test:pdv10` | 19/19 PASS |

---

## 9. Limitações e pendências

1. A resposta da CG-PDV-10 não traz data/hora, terminal nem operador. A confirmação usa o instante local após 201/200 e o terminal/operador já autenticados na tela.  
2. O saldo do catálogo não é recarregado automaticamente depois da venda; nova busca ou recarga atualiza a lista.  
3. PIX no modal é registro da forma de recebimento, sem cobrança externa.  
4. Sem TEF, NFC-e/NF-e, SEFAZ ou comprovante fiscal.  
5. Abertura/fechamento de caixa pela UI permanece fora desta sprint.

**Próxima sprint:** **não iniciada.**

---

## 10. Veredito

**APROVADA PARA AUDITORIA DO PO**

Interface do PDV integrada ao endpoint aprovado, com total e troco do servidor, idempotência preservada e confirmação sem emissão fiscal. Entrega para auditoria do PO.
