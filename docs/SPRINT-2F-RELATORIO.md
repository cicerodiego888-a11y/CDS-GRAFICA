# SPRINT 2F — Fechamento do contrato de estoque

- **Projeto:** CDS Gráfica
- **Data:** 2026-11-29
- **Banco oficial:** não foi alterado. A migration `0011` foi criada e não foi aplicada.
- **Fora desta sprint:** PDV, tela de venda, produção completa, SEFAZ e sprints seguintes.

## 1. Resultado

O saldo novo só existe com classificação explícita `fiscal` ou `gerencial`. Ausência de linha não significa saldo fiscal. Saldo legado de `materiais.saldo` ou `itens.saldo_estoque` não é lido, dividido nem copiado.

Matéria-prima passa pelos estados disponível, reservada, consumida e liberada. A reserva não baixa o físico. O consumo só ocorre sobre reserva ativa. A repetição da mesma chave não repete o efeito.

A entrada de produto acabado só é autorizada no backend, com usuário autenticado, permissão `estoque.movimentar`, empresa da sessão e fonte `autorizacao_persistida`. F12 e `itens.naturezaFiscal` não autorizam contexto. A mesma ordem e o mesmo item não entram duas vezes. O contexto da entrada tem de ser o mesmo contexto do consumo informado.

## 2. Classificação do saldo

A classificação é o campo `estoque_saldos.contexto`, gravado somente por operação explícita.

| Dado | Efeito |
|---|---|
| `contexto` informado na operação, com valor `fiscal` ou `gerencial` | Define a linha de saldo |
| `fonte_classificacao = explicita` | Obrigatória. Não há outro valor aceito |
| Empresa, tipo (`materia_prima` ou `produto_acabado`) e um único identificador (`material_id` ou `item_id`) | Completam a identidade |
| Linha ausente | Saldo não classificado. Não é zero fiscal nem zero gerencial |
| `materiais.saldo`, `itens.saldo_estoque`, F12, `naturezaFiscal` | Não classificam e não são lidos por este contrato |

Não existe divisão automática de um saldo inicial entre os dois contextos. Não existe presunção de que um número sem contexto seja fiscal. Saldo gerencial não é consultado nem consumido por operação fiscal, e o inverso também vale. Não há movimento de transferência nem de compensação entre contextos.

No banco novo e vazio, o saldo operacional começa sem linhas. Nada é importado do histórico legado.

## 3. Reserva e consumo de matéria-prima

Disponível é `saldo - saldo_reservado` do contexto da linha. Não é um saldo separado.

| Estado | Significado |
|---|---|
| Disponível | Quantidade física ainda não reservada |
| Reservada | Reserva `ativa`: o físico permanece e o reservado aumenta |
| Consumida | Reserva `baixada`, ou `ativa` com restante menor, após `consumo_producao` |
| Liberada | Reserva `cancelada`: o reservado volta e o físico permanece |

A reserva ocorre quando o backend chama `reservarMateriaPrima` para uma ordem ou outra origem identificada. Ela ainda não é disparada pela tela de produção. O consumo ocorre quando o backend chama `consumirReserva` sobre a reserva ativa. A liberação ocorre quando o backend chama `liberarReserva` antes do consumo.

A mesma empresa e a mesma chave, com o mesmo payload, devolvem a operação original. Chave igual com payload diferente gera `CONFLITO_IDEMPOTENTE` e não grava efeito novo. Reserva acima do disponível e consumo acima do restante são rejeitados antes de criar reserva ou movimento. Cada operação corre numa transação: saldo, reserva e movimento confirmam juntos ou revertem juntos.

O consumo parcial é permitido: a reserva continua `ativa` e o restante diminui. O teste executado cobriu o consumo total idempotente e a recusa de quantidade maior que o restante.

Este contrato não substitui, nesta sprint, o consumo atual de `materiais.saldo` feito ao iniciar a ordem de produção. Essa ligação fica para a sprint de produção autorizada.

## 4. Entrada de produto acabado

A entrada é `entrarProdutoAcabado`. Ela não aceita o texto `fonteAutorizacao` como prova. A prova é a linha `estoque_autorizacoes_produto_acabado`, gravada antes por `registrarAutorizacaoProdutoAcabado`.

Não havia tabela de autorização no projeto. Essa tabela foi incluída na migration `0011`, ainda não aplicada no `app_db`.

A entrada exige, na mesma transação:

- sessão com usuário, empresa e permissão `estoque.movimentar`;
- autorização existente, da mesma empresa, com status `ativa`;
- a mesma ordem, o mesmo item, a mesma quantidade e o mesmo contexto da linha;
- contexto da entrada igual ao contexto do consumo informado;
- marcação da autorização como `consumida` junto com o movimento.

Autorização ausente, de outra empresa, com ordem ou item diferentes, contexto diferente, quantidade diferente ou já consumida não cria saldo. A repetição da mesma chave devolve o movimento original sem consumir a autorização outra vez. F12 e `naturezaFiscal` continuam rejeitados.

Não foi criada tela de produção nem de entrada.

## 5. Migration

Arquivo proposto, não aplicado no `app_db`:

`src/db/migrations/0011_estoque_contrato_operacional.sql`

Cria `estoque_saldos`, `estoque_reservas` e `estoque_movimentos`. Não altera `materiais`, `itens` nem `movimentacoes_estoque`. Não faz backfill.

O Drizzle em `src/db/schema.ts` declara as mesmas tabelas. Isso não grava no banco.

## 6. Testes executados

Comando:

```text
npm run test:sprint2f
```

Resultado real: 9 aprovados, 0 falhos.

Oito testes cobrem classificação explícita, proibição de divisão, reserva e liberação, consumo idempotente, bloqueio acima do disponível, autorização e isolamento da entrada, prevenção de entrada duplicada e rollback. O nono aplica a migration `0011` num banco PostgreSQL temporário local, executa o mesmo fluxo e apaga esse banco. A comparação somente leitura de `app_db` antes e depois manteve o número de tabelas públicas e o número de linhas do journal.

Também foi executado `npx tsc --noEmit`, com saída limpa e código 0.

Não foi executado `db:bootstrap`, `--apply`, seed, Docker nem escrita no `app_db`.

## 7. Arquivos alterados

- `docs/SPRINT-2F-RELATORIO.md`
- `src/db/migrations/0011_estoque_contrato_operacional.sql`
- `src/db/schema.ts`
- `src/lib/estoque-operacao.ts`
- `tests/estoque-sprint-2f.test.mjs`
- `package.json`

## 8. Pendências para o Tech Lead

1. Autorizar, numa sprint posterior, a aplicação da `0011` pelo bootstrap oficial. Enquanto isso, `db:check` passará a ver uma migration pendente.
2. Confirmar que F12 e `itens.naturezaFiscal` permanecem incapazes de autorizar contexto de estoque.
3. Decidir quando a ordem de produção deixará de consumir `materiais.saldo` direto e passará a usar reserva e consumo deste contrato.
4. O consumo parcial está no serviço, mas a produção atual ainda não o chama.
