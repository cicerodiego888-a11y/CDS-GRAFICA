# CG-NFCE-65-12A-R1 — REVISÃO DO BLOQUEIO FOR UPDATE

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** auditoria técnica somente leitura  
**Status:** parecer emitido. Nenhuma correção implementada.

Esta revisão avalia o `FOR UPDATE` introduzido na leitura de `empresas` durante a finalização do PDV. Código, testes, schema, migration e banco não foram alterados. A migration `0023` não foi aplicada. A CG-NFCE-65-12B não foi iniciada.

---

## 1. Arquivos inspecionados

- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/pdv-snapshot-emitente.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/db/index.ts`
- `node_modules/drizzle-orm/node-postgres/session.js`
- `tests/nfce-pdv-snapshot-emitente-postgres.test.mjs`
- `tests/pdv-snapshot-emitente.test.mjs`
- `tests/pdv-venda-finalizar-postgres.test.mjs`
- `docs/CG-NFCE-65-12A-RELATORIO.md`

Consultas e atualizações de `empresas` usadas só para entender concorrência:

- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/(app)/configuracoes/actions.ts`
- `src/app/(app)/fiscal/actions.ts`
- `src/lib/pdv-f12-db.ts`
- `src/lib/estoque-gerencial-comerciais-tx.ts`

---

## 2. Fluxo transacional identificado

A finalização chama `db.transaction(...)` sem configuração de isolamento. O Drizzle emite `BEGIN` sem `ISOLATION LEVEL`. No PostgreSQL, o isolamento padrão é `READ COMMITTED`.

Dentro de `persistirFinalizacao`, a ordem atual é:

1. Releitura da chave de idempotência em `vendas`.
2. `SELECT` da empresa com `WHERE id = dados.empresaId` e `.for("update")`.
3. Cópia em memória por `capturarSnapshotEmitente`.
4. Validação de operador, sem bloqueio de linha.
5. `FOR UPDATE` do terminal.
6. `FOR UPDATE` da sessão de caixa e decisão do F12.
7. Leitura do cliente.
8. Recálculo do carrinho.
9. `FOR UPDATE` dos saldos gerenciais.
10. Leitura da classificação fiscal dos itens.
11. Cálculo de `numero` comercial por `max(numero) + 1`.
12. `INSERT` da venda com o snapshot já copiado.
13. Itens, pagamentos, caixa, estoque e evento, até o `COMMIT`.

A empresa não é lida de novo depois do passo 2. O `INSERT` grava o objeto em memória. `capturarSnapshotEmitente` só copia os valores recebidos e não consulta o banco.

Os bloqueios de terminal, sessão e saldo já existiam e protegem recursos que a própria venda altera. O bloqueio de `empresas` é novo. A venda não atualiza a linha da empresa.

---

## 3. Respostas

### 1. O `FOR UPDATE` é necessário para garantir consistência do snapshot?

Não.

Uma única leitura da linha de `empresas` devolve uma versão consistente dessa linha. Os treze campos do snapshot saem dessa mesma leitura. Como a transação não relê a empresa, não há mistura de campos antigos e novos.

O `FOR UPDATE` impede que outra transação altere a linha até o fim da venda. Isso não torna a cópia mais consistente. A consistência vem da leitura única e da gravação do valor já copiado.

### 2. O bloqueio impede ou serializa finalizações simultâneas da mesma empresa?

Serializa.

Toda finalização da mesma empresa pede `FOR UPDATE` na mesma linha de `empresas` e segura esse bloqueio até o `COMMIT` ou `ROLLBACK`. Duas vendas simultâneas da mesma empresa, mesmo em terminais e caixas diferentes, passam a esperar uma pela outra.

Antes desse bloqueio, vendas de terminais e sessões distintos podiam avançar em paralelo, disputando apenas saldo, quando o item coincidia. O novo bloqueio cria uma fila única por empresa para toda a finalização, inclusive pagamento, caixa e estoque.

Vendas de empresas diferentes não disputam a mesma linha.

### 3. Existe risco de espera ou deadlock com outras operações?

Há risco concreto de espera. Deadlock não foi encontrado nos fluxos inspecionados, mas a ordem nova de bloqueio aumenta a exposição.

Esperas identificadas:

- Outra finalização PDV da mesma empresa espera o `COMMIT` da primeira.
- `UPDATE empresas` do cadastro, em `salvarEmpresaAvancadaAction`, espera qualquer venda PDV em andamento da mesma empresa.
- `UPDATE empresas` de `config`, em configurações operacionais e fiscais, atualiza a mesma linha e também espera.
- A numeração de NF-e/NFS-e em `emitirDocumentoAction` faz `SELECT config FROM empresas WHERE id = ... FOR UPDATE`. Essa reserva passa a esperar a finalização PDV inteira, porque a venda segura a linha da empresa do início ao fim.

Não há `lock_timeout` nesse fluxo. A espera dura o tempo da transação que estiver com a linha.

Deadlock exigiria outra transação segurar um bloqueio que o PDV pede depois e, em seguida, tentar bloquear `empresas`. Nos fluxos lidos:

- O F12 bloqueia a sessão de caixa e não atualiza `empresas`.
- O cadastro e a configuração atualizam `empresas` sem bloquear antes terminal, caixa ou estoque.
- A numeração fiscal bloqueia só `empresas`.

Com essa ordem, o caso observado é espera, não ciclo. O risco de deadlock permanece se outra operação bloquear sessão, terminal ou saldo e depois atualizar `empresas`. Esse ciclo não foi encontrado agora.

### 4. Uma leitura normal dentro da transação seria suficiente?

Sim.

`SELECT` sem `FOR UPDATE`, dentro da mesma transação, filtrado por `empresas.id = dados.empresaId`, basta para capturar a versão confirmada e visível naquele momento. Em `READ COMMITTED`, leitura comum não espera `UPDATE` ainda não confirmado: ela vê a última versão já confirmada.

Depois da cópia em memória, alteração posterior do cadastro não reescreve a venda. Os testes da CG-NFCE-65-12A já comprovam essa preservação depois do `COMMIT`, com alteração cadastral feita após a venda.

### 5. O isolamento transacional atual garante uma captura consistente dos dados?

Sim, para o snapshot do emitente.

`READ COMMITTED` garante que cada comando vê dados confirmados. Uma leitura de uma linha não devolve metade dos campos de uma versão e metade de outra. O fluxo lê a empresa uma vez e grava essa cópia.

O isolamento atual não congela o cadastro durante o restante da venda. Isso não é necessário para o histórico: o snapshot registra o que foi lido, e a leitura futura da NFC-e usa `vendas`, não `empresas`.

A transação de escrita do PDV não usa `REPEATABLE READ`. Esse nível também não é exigido para o snapshot, porque não há segunda leitura da empresa.

### 6. Qual comportamento ocorre se o cadastro da empresa for alterado simultaneamente à finalização?

O snapshot fica internamente consistente nos dois desenhos. O que muda é qual versão confirmada a venda registra e quem espera.

| Ordem | Sem `FOR UPDATE` | Com `FOR UPDATE` |
|-------|------------------|------------------|
| A alteração confirma antes da leitura da venda | A venda grava o cadastro novo | Igual |
| A alteração está em andamento e ainda não confirmou | A venda não espera e grava a última versão já confirmada | A venda espera a alteração terminar e grava a versão nova |
| A venda já leu e a alteração começa depois | A alteração pode confirmar durante a venda; o snapshot permanece com a versão lida | A alteração espera o fim da venda; o snapshot permanece com a versão lida |

Nos três casos, a venda não mistura razão social antiga com CNPJ novo. Depois de gravada, a venda não acompanha mudança posterior do cadastro.

### 7. Qual alternativa preserva melhor a integridade histórica sem bloquear desnecessariamente o PDV?

Leitura comum da empresa, na mesma transação, sem `FOR UPDATE` e sem nova leitura depois da cópia.

Essa alternativa:

- mantém o snapshot de uma única versão da linha;
- não serializa terminais diferentes da mesma empresa;
- não faz o cadastro, a configuração e a numeração fiscal esperarem a venda inteira;
- continua impedindo que mudança posterior do cadastro altere venda já gravada.

`FOR SHARE` também preservaria a versão lida contra alteração simultânea, mas ainda faria o `UPDATE` do cadastro esperar a venda. Não é necessário para a consistência do snapshot e continua alongando a disputa pela linha da empresa.

Subir a transação inteira para `REPEATABLE READ` ou `SERIALIZABLE` também não é a melhor troca: o PDV passaria a poder falhar por conflito de serialização em venda, estoque e caixa, sem ganho para uma captura que já cabe em uma leitura.

---

## 4. Análise de concorrência

O `FOR UPDATE` da empresa foi colocado antes dos bloqueios de terminal e caixa. Por isso ele passa a ser o primeiro ponto de serialização da finalização.

Efeitos:

- A idempotência comercial continua protegida pelo índice único e pela releitura da chave. O bloqueio da empresa não é o mecanismo dessa proteção.
- O F12 continua decidido pela sessão já bloqueada. O bloqueio da empresa não participa dessa decisão.
- O estoque continua protegido pelo `FOR UPDATE` do saldo. O bloqueio da empresa não substitui essa trava.
- O número comercial `max(numero) + 1` não era protegido por bloqueio da empresa antes da CG-NFCE-65-12A. O novo `FOR UPDATE` acaba serializando também esse cálculo, como efeito lateral. Isso não justifica manter o bloqueio: numeração comercial, se precisar de correção, exige decisão própria e não foi objeto desta revisão.

Os testes da CG-NFCE-65-12A não exercitam alteração cadastral simultânea à finalização. O teste unitário procura `.for("update")` no arquivo inteiro, e esse texto já existia para terminal, caixa e saldo. Portanto os testes atuais não demonstram que o bloqueio da empresa seja necessário.

---

## 5. Riscos encontrados

1. Finalizações simultâneas da mesma empresa ficam em fila única, inclusive quando usam terminais e caixas diferentes.
2. Salvar cadastro, configuração ou numeração fiscal pode esperar uma venda PDV terminar.
3. Uma venda lenta segura a linha de `empresas` durante estoque, pagamento e caixa.
4. O snapshot não fica inconsistente sem o bloqueio. O risco do bloqueio é operacional, não de mistura de campos.
5. Sem o bloqueio, uma venda pode registrar a versão confirmada anterior enquanto uma alteração cadastral ainda não confirmou. Isso continua sendo um snapshot histórico válido da versão visível na leitura.

---

## 6. Comparação das alternativas

| Alternativa | Snapshot consistente | Serializa PDV da mesma empresa | Faz cadastro esperar a venda | Adequada |
|-------------|----------------------|--------------------------------|------------------------------|----------|
| `SELECT ... FOR UPDATE` atual | sim | sim | sim | não, bloqueio maior que a necessidade |
| `SELECT ... FOR SHARE` | sim | não, entre leituras | sim | não, ainda prende o cadastro sem necessidade |
| `SELECT` comum na mesma transação | sim | não | não | sim |
| `REPEATABLE READ` na transação inteira | sim | não por si só | não por si só | não, amplia conflito do PDV sem ganho para esta captura |
| Reler `empresas` no fim da venda | pode gravar cadastro posterior ao início | depende do bloqueio | depende do bloqueio | não |

---

## 7. Recomendação técnica

Remover o `FOR UPDATE` da leitura de `empresas` na finalização do PDV e manter a leitura comum, na mesma transação, com cópia imediata para o snapshot.

A integridade histórica depende de três condições, todas já atendidas pelo fluxo atual, exceto o bloqueio desnecessário:

- ler a empresa da venda uma única vez;
- gravar na venda os valores copiados;
- não completar venda antiga pelo cadastro atual.

O `FOR UPDATE` deve permanecer onde a transação precisa impedir alteração concorrente de um recurso que ela mesma valida ou modifica: terminal, sessão de caixa e saldo de estoque.

---

## 8. Alteração necessária

Sim. Há alteração recomendada: retirar `.for("update")` da consulta de `empresas` em `persistirFinalizacao`.

Essa alteração não foi feita nesta etapa. Também não há autorização para mudar teste, schema, migration ou finalização do PDV agora.

Nenhuma outra correção foi identificada como necessária para a consistência do snapshot.

---

## 9. Confirmação

- A revisão foi somente leitura.
- Nenhum código foi alterado.
- Nenhum teste foi alterado.
- Nenhuma migration foi criada ou aplicada.
- Nenhum schema foi alterado.
- Nenhuma escrita foi feita no banco oficial.
- A finalização do PDV não foi modificada.
- A CG-NFCE-65-12B não foi iniciada.

**Parecer técnico:** o `FOR UPDATE` na empresa não é necessário para o snapshot histórico e serializa indevidamente o PDV da mesma empresa. A leitura comum na mesma transação preserva a integridade histórica. A correção deve aguardar auditoria e autorização expressa do PO.
