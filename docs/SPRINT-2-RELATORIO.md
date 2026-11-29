# Sprint 2 - Relatorio de Contrato de Estoque

## Entrega

Foi criado o documento [SPRINT-2-CONTRATO-ESTOQUE.md](SPRINT-2-CONTRATO-ESTOQUE.md).

Foi criado o teste isolado [estoque-contrato.test.ts](../tests/estoque-contrato.test.ts).

## Decisoes congeladas

1. `EstoqueSaldo` sera a unica fonte de verdade proposta para materia-prima e produto acabado.
2. A identidade sera composta por empresa, tipo de estoque, contexto e um identificador exclusivo.
3. Materia-prima usara `materialId`.
4. Produto acabado usara `itemId`.
5. Identificadores opcionais sera protegidos por indices parciais no PostgreSQL, nao por `UNIQUE` convencional.
6. `EstoqueReserva` identificara tipo, contexto, item ou material, origem e chave idempotente.
7. `EstoqueMovimento` registrara saldo anterior e posterior e sera idempotente por chave.
8. A producao consumira materia-prima no contexto correspondente e fara entrada de produto acabado no mesmo contexto autorizado.
9. Nao existira transferencia ou compensacao Fiscal/Gerencial.
10. `PagamentoAlocacao.parcelaId` sera identificado por `contas_receber.id`.

## Correcoes da auditoria

1. O movimento agora registra `saldoFisicoAnterior`, `saldoFisicoApos`, `saldoReservadoAnterior` e `saldoReservadoApos`.
2. Reserva, cancelamento e baixa possuem regras explicitas sobre alteracao do saldo fisico e reservado.
3. Foi documentada a transicao futura de `materiais.saldo` e `movimentacoes_estoque` para `EstoqueSaldo` e `EstoqueMovimento`, incluindo compatibilidade temporaria sem atualizacao dupla.
4. Foi definido que o backend determina e autoriza o contexto; F12 nao sera evidencia de autorizacao.
5. A natureza fiscal persistente do produto acabado foi registrada como bloqueador explicito para implementacao futura.
6. Os testes foram fortalecidos para validar identificadores, numeros finitos, quantidade, contexto compartilhado, idempotencia por empresa e chave, tipos de movimento e relacao da parcela.

## Correção final da auditoria

1. A chave idempotente exige correspondência integral de tipo, estoque, contexto, item/material, quantidade e reserva vinculada.
2. Payload diferente na mesma empresa e chave rejeita `Conflito idempotente`.
3. Baixa e cancelamento exigem reserva ativa e validação de empresa, tipo, contexto e item/material.
4. Reserva registra quantidade restante para baixa parcial, baixa total e cancelamento.
5. Os quatro saldos possuem constraints propostas para limites fisicos e reservados.
6. O modelo de contrato testa isolamento de contexto, empresa, reserva, idempotência estrita e invariantes dos saldos.

## Correção final do contrato e testes

1. Reserva possui chave idempotente persistida e unicidade por empresa e chave.
2. Reserva repetida identica retorna o registro original; payload diferente rejeita conflito.
3. `origemTipo` e `origemId` participam do payload idempotente da reserva.
4. Empresa diferente trata a mesma chave como operação independente.
5. Operação `reserva` cria ou reconhece `EstoqueReserva`, atualiza apenas `saldoReservado` e registra `EstoqueMovimento` na mesma unidade transacional.
6. O movimento gerado pela reserva usa saldo físico anterior e posterior iguais e vincula `reservaId`.
7. Falha por estoque insuficiente foi simulada sem criação de reserva, movimento ou chave idempotente.
8. Falha intermediária simulada após o início da operação reverte integralmente reserva, saldo reservado, movimento e chave.
9. Quantidades e saldos usam validação `numeric(14,4)` estrita, sem tolerância ou arredondamento silencioso.
10. Foram adicionados testes para repetição de reserva, conflito, origem, empresa, rollback, precisão, movimento da reserva e baixa/cancelamento.

## Arquivos alterados

- `docs/SPRINT-2-CONTRATO-ESTOQUE.md`
- `tests/estoque-contrato.test.ts`
- `docs/SPRINT-2-RELATORIO.md`

Nenhuma migration foi criada. Nenhum codigo operacional, schema, banco, dependencia, configuracao ou modulo financeiro foi alterado.

Confirmacao de escopo: ao finalizar a Sprint 2-C, o Git registrou alteracoes exclusivamente em `docs/SPRINT-2-CONTRATO-ESTOQUE.md`, `tests/estoque-contrato.test.ts` e `docs/SPRINT-2-RELATORIO.md`.

## Limitacoes

- As tabelas propostas nao foram implementadas.
- Os indices parciais nao foram aplicados.
- Os testes sao testes de contrato em memoria e leitura documental.
- O banco oficial nao foi acessado.
- A concorrencia real PostgreSQL nao foi testada nesta etapa.
- O teste intermediario simula snapshot e rollback em memoria apos persistencia parcial; o comportamento real dependera da implementacao futura da transacao PostgreSQL.

## Evidencias das correcoes

### Movimento de reserva

O teste de movimento comprovou que a reserva atualiza o saldo reservado de `0` para `20`, preserva o saldo fisico em `100`, cria o movimento do tipo `reserva` e vincula `reservaId`.

### Idempotencia com origem

Os testes comprovaram retorno do mesmo registro para payload e origem iguais, conflito para payload diferente e conflito para origem diferente na mesma empresa e chave.

### Precisao decimal

Os testes comprovaram `12.1234` e o limite `9999999999.9999` como validos. Rejeitaram `12.12345`, `12.1234000005`, `10000000000.0000`, negativos, zero, expoente, strings vazias ou invalidas e representacao `number`.

### Atomicidade e rollback

Os testes comprovaram ausencia de reserva, movimento e saldo reservado apos falha por estoque insuficiente. Tambem comprovaram ausencia integral de reserva, saldo reservado, movimento e chave apos falha intermediaria simulada, com possibilidade de repetir a operacao depois do rollback.

## Correcoes da auditoria Sprint 2-D

### Falha apos persistencia parcial de todos os componentes

O teste `falha intermediaria reverte reserva, saldo, movimento e chave idempotente` foi fortalecido. Antes de lancar a excecao, o estado transacional executa exatamente esta sequencia:

1. persiste `EstoqueReserva`;
2. atualiza o saldo reservado;
3. persiste `EstoqueMovimento`;
4. registra a chave idempotente separadamente no modelo.

Somente apos essas quatro mutacoes a operacao lancar a excecao. O bloco de rollback restaura os snapshots de reserva, movimento, saldo e chave.

Depois do rollback, o teste comprova:

- reserva inexistente;
- movimento inexistente;
- saldo fisico `100.0000`;
- saldo reservado anterior `5.0000`;
- chave idempotente inexistente;
- reutilizacao bem-sucedida da mesma chave;
- criacao posterior de exatamente uma reserva, um movimento e uma chave;
- repeticao posterior retorna a reserva e o movimento originais sem duplicatas.

## Correcoes da auditoria Sprint 2-C

### Rollback apos persistencia parcial

O teste `falha intermediaria reverte reserva, saldo, movimento e chave idempotente` cria um snapshot dos estados persistidos e executa todas as mutacoes relevantes antes da excecao. O bloco de rollback restaura reserva, movimento, saldos e chave idempotente ao snapshot anterior. O teste verifica saldo fisico `100.0000`, saldo reservado anterior `5.0000`, ausencia de reserva, movimento e chave apos a falha e criacao unica depois da reutilizacao da chave.

### Precisao decimal exata

A entrada de quantidade e saldo foi revisada para string decimal. Antes de qualquer conversao numerica, o validador verifica formato, escala, limite `numeric(14,4)` e sinal. O modelo usa `BigInt` com escala de quatro casas para comparar, somar e subtrair. Entrada `number` e explicitamente rejeitada pelo teste de contrato, pois pode ja ter perdido a representacao exata.

Evidencias:

- `12.1234` string: valido.
- `12.12345`: invalido.
- `12.1234000005`: invalido.
- `9999999999.9999`: valido no limite.
- `10000000000.0000`: invalido acima do limite.
- formatos invalidos, negativos, expoente, texto vazio e `NaN`/`Infinity`: rejeitados.

## Validacao

Comando executado:

```text
node_modules\.bin\tsx.cmd --test tests\vendas-importacao.test.ts tests\estoque-contrato.test.ts
```

Resultado da suite completa relacionada a Sprint 2: 24 testes aprovados e 0 falhos.

Testes específicos da Sprint 2-C:

- Contrato de estoque: 16 aprovados e 0 falhos.
- Rollback intermediário: aprovado, com mutação parcial seguida de exceção e restauração integral.
- Precisão decimal: aprovado, com strings decimais exatas e inteiro escalado por 10000.
- Regressão da Sprint 2: 24 aprovados e 0 falhos na suíte combinada.

Testes específicos da Sprint 2-D:

- Contrato de estoque: 16 aprovados e 0 falhos.
- Rollback integral: aprovado.
- Sequência comprovada antes da falha: reserva persistida, saldo reservado atualizado, movimento persistido e chave idempotente registrada.
- Após rollback: reserva, movimento e chave ausentes; saldos restaurados; reutilização da chave cria exatamente uma reserva e um movimento.
- Regressão da Sprint 2: 24 aprovados e 0 falhos.

Resultado individual da suite de contrato de estoque:

```text
node_modules\.bin\tsx.cmd --test tests\estoque-contrato.test.ts
```

- 16 testes aprovados e 0 falhos.
- Evidencias dos novos testes:
  - `numeric(14,4) aceita ate quatro casas e rejeita excesso sem arredondamento`: aprovado com entrada decimal exata em string.
  - `reserva repetida identica retorna a reserva original`: aprovado.
  - `origem diferente na mesma chave e payload nao e tratada como idempotente`: aprovado.
  - `reserva cria reserva, saldo reservado e movimento atomicos sem baixa fisica`: aprovado.
  - `reserva insuficiente faz rollback completo`: aprovado.
  - `falha intermediaria reverte reserva, saldo, movimento e chave idempotente`: aprovado apos mutacao parcial seguida de excecao.

Validacao TypeScript:

```text
npm run typecheck
```

Resultado: `tsc --noEmit` aprovado sem erros.
