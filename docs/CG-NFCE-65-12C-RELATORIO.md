# CG-NFCE-65-12C — PERSISTÊNCIA HISTÓRICA DE PAGAMENTOS E TROCO

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** PO  
**Status:** implementação concluída para auditoria. Sprint seguinte não iniciada.

A finalização do PDV passa a gravar, em cada recebimento da venda, o valor recebido, o troco calculado pelo servidor e a ordem da linha. Não há backfill, código fiscal, XML nem aplicação da migration no banco oficial.

---

## 1. Arquivos alterados

| Arquivo | Alteração |
|---------|-----------|
| `src/db/migrations/0024_pagamento_recebido_troco_ordem.sql` | Criado |
| `src/db/schema.ts` | Três colunas anuláveis em `pagamentosRecebimentos` |
| `src/lib/pdv-venda-finalizar.ts` | Troco calculado pelo servidor; função de histórico do pagamento |
| `src/lib/pdv-venda-finalizar-db.ts` | Gravação de `valor_recebido`, `troco` e `ordem` na mesma transação |
| `tests/pdv-venda-finalizar.test.mjs` | Troco do servidor e valor recebido ausente |
| `tests/nfce-pdv-pagamento-troco-postgres.test.mjs` | Prova em PostgreSQL descartável |
| `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | Aplica a `0024` no banco descartável antes da finalização |
| `tests/nfce-pdv-snapshot-emitente-postgres.test.mjs` | Aplica a `0024` no banco descartável antes da finalização |
| `docs/CG-NFCE-65-12C-RELATORIO.md` | Este relatório |

`src/lib/pdv-ui-finalizacao.ts` e `src/components/pdv-pagamento.tsx` foram inspecionados e não precisaram de alteração. A interface já envia o valor aplicado e, em dinheiro, o valor recebido quando o operador o informa. O servidor continua validando e calculando o troco.

A importação de pedidos não foi alterada. Os novos campos ficam nulos nesses recebimentos.

---

## 2. Migration criada

A última migration do repositório, antes desta sprint, era `0023_snapshot_emitente_venda.sql`. A migration criada é:

`src/db/migrations/0024_pagamento_recebido_troco_ordem.sql`

SHA-256 dos bytes do arquivo: `846603a4f1bc329612125aa4ceffb41df5d1619353279b1f73f5ee5e04660a8e`

A migration é aditiva, sem `DEFAULT`, sem índice, sem `UPDATE` e sem backfill. Não foi executada em `cds_Grafica`.

---

## 3. Campos adicionados

Em `pagamentos_recebimentos`:

| Campo | Tipo | Nulo | Default |
|-------|------|------|---------|
| `valor_recebido` | `numeric(14,2)` | sim | nenhum |
| `troco` | `numeric(14,2)` | sim | nenhum |
| `ordem` | `integer` | sim | nenhum |

As colunas existentes não foram alteradas. Nenhuma tabela nova foi criada.

---

## 4. Regras implementadas

A finalização revalida os pagamentos dentro da transação e grava cada linha com:

- `valor`: valor aplicado à venda;
- `forma_pagamento`: forma comercial validada;
- `valor_recebido`;
- `troco` calculado pelo servidor;
- `ordem`: posição original, começando em 1.

O troco enviado pelo frontend não é autoridade. Se o valor recebido foi informado, o servidor calcula `troco = valor recebido − valor aplicado`. Se o frontend também enviar troco divergente, a finalização continua recusada.

Se o operador não informar o valor recebido, o troco enviado sozinho é ignorado. O resultado validado fica:

- `valor_recebido = NULL`
- `troco = 0.00`

O valor aplicado não é gravado como se fosse valor recebido comprovado.

### Dinheiro

Exemplo comprovado: valor aplicado `25.00`, valor recebido `30.00`, troco `5.00`.

### Outras formas

PIX, cartão de crédito, cartão de débito, transferência e boleto:

- `valor_recebido` igual ao valor aplicado;
- `troco = 0.00`.

Nenhum código fiscal foi criado. As formas comerciais não mudaram.

### Pagamentos múltiplos

Cada linha mantém valor, valor recebido, troco e ordem próprios. Duas linhas em dinheiro preservam troco individual.

A soma dos valores aplicados continua obrigada a fechar o total. Pagamento parcial continua recusado.

O movimento de caixa continua registrando o valor aplicado, não o valor recebido.

---

## 5. Vendas históricas

Pagamento inserido antes da `0024` permaneceu com `valor_recebido`, `troco` e `ordem` nulos depois da migration. Não houve backfill. Evento e JSON de idempotência não foram usados para completar histórico.

---

## 6. Testes executados e resultados reais

Comandos:

```text
node --experimental-strip-types --test tests/pdv-venda-finalizar.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-pagamento-troco-postgres.test.mjs tests/pdv-venda-finalizar-postgres.test.mjs tests/nfce-pdv-snapshot-postgres.test.mjs tests/nfce-pdv-snapshot-tributario-postgres.test.mjs tests/nfce-pdv-snapshot-emitente-postgres.test.mjs tests/f12-02-postgres.test.mjs tests/nfce-composicao-postgres.test.mjs
pnpm exec tsc --noEmit
```

| Comando | Resultado |
|---------|-----------|
| Unitários da finalização | 19 testes, 19 aprovados, 0 falhas |
| PostgreSQL da 65-12C e regressões | 7 testes, 7 aprovados, 0 falhas |
| `pnpm exec tsc --noEmit` | concluído sem erro |

Cobertura obrigatória no PostgreSQL descartável:

| # | Requisito | Resultado |
|---|-----------|-----------|
| 1 | Dinheiro `25.00` com recebimento `30.00` grava troco `5.00` | Aprovado |
| 2 | Dinheiro sem valor recebido mantém `valor_recebido` nulo e troco `0.00` | Aprovado |
| 3 | PIX grava valor recebido igual ao aplicado e troco zero | Aprovado |
| 4 | Cartão grava valor recebido igual ao aplicado e troco zero | Aprovado |
| 5 | Pagamento múltiplo preserva cada linha | Aprovado. PIX `15.00` e dinheiro `25.00` |
| 6 | Ordem preservada | Aprovado. Ordens `1` e `2` |
| 7 | Duas linhas em dinheiro mantêm troco individual | Aprovado. Trocos `5.00` e `15.00` |
| 8 | Soma dos aplicados igual ao total | Aprovado. Total `40.00` |
| 9 | Pagamento parcial recusado | Aprovado. `PAGAMENTOS_DIVERGENTES` |
| 10 | Idempotência | Aprovado. Repetição não duplicou o recebimento |
| 11 | Falha na transação sem registro parcial | Aprovado. Trigger no movimento de caixa reverteu o recebimento |
| 12 | Histórico permanece nulo | Aprovado |
| 13 | Isolamento por empresa | Aprovado. Venda da empresa 2 gravou `empresa_id = 2` |
| 14 | Caixa registra o valor aplicado | Aprovado. Movimento `25`, não `30` |
| 15 | F12 e snapshots fiscais | Aprovado. F12 ligado recusou a venda; a venda gravada manteve `fiscal_status = nao_emitido`, `f12_ativo_snapshot = false`, NCM, CST e CSOSN |

O teste da 65-12C criou banco `cds_nfce6512c_*`, recusou `cds_Grafica` e removeu o banco ao final.

---

## 7. Banco oficial

Leitura `READ ONLY` de `cds_Grafica`, antes e depois do teste isolado:

- journal sem `0024_pagamento_recebido_troco_ordem.sql`;
- colunas `valor_recebido`, `troco` e `ordem` ausentes em `pagamentos_recebimentos`;
- contagem de recebimentos inalterada.

A regressão F12 também confirmou o banco oficial intacto.

---

## 8. Confirmações

- Não houve backfill.
- Os três campos novos não têm default.
- O banco oficial não foi alterado.
- A migration `0024` existe apenas no repositório.
- Caixa continua lançando o valor aplicado.
- Nenhuma regra nova de segregação fiscal ou gerencial foi implementada.
- Nenhum código fiscal de pagamento foi criado.
- Não houve XML, assinatura, transmissão ou operação na SEFAZ.
- Nenhum commit foi criado nesta sprint.

**Aguardando auditoria do PO. A sprint seguinte não foi iniciada.**
