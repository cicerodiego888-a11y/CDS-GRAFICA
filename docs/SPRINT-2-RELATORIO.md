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
3. Empresa diferente trata a mesma chave como operação independente.
4. Operação `reserva` criou ou reconheceu `EstoqueReserva` antes de alterar saldo reservado.
5. Falha por estoque insuficiente foi simulada com rollback completo do saldo e da entidade idempotente.
6. Quantidades e saldos agora usam validação `numeric(14,4)` sem arredondamento excessivo.
7. Foram adicionados testes para repetição de reserva, conflito, empresa, rollback, precisão, reserva vinculada e baixa/cancelamento.

## Arquivos alterados

- `docs/SPRINT-2-CONTRATO-ESTOQUE.md`
- `tests/estoque-contrato.test.ts`
- `docs/SPRINT-2-RELATORIO.md`

Nenhuma migration foi criada. Nenhum codigo operacional, schema, banco, dependencia, configuracao ou modulo financeiro foi alterado.

## Limitacoes

- As tabelas propostas nao foram implementadas.
- Os indices parciais nao foram aplicados.
- Os testes sao testes de contrato em memoria e leitura documental.
- O banco oficial nao foi acessado.
- A concorrencia real PostgreSQL nao foi testada nesta etapa.

## Validacao

Comando executado:

```text
node_modules\.bin\tsx.cmd --test tests\vendas-importacao.test.ts tests\estoque-contrato.test.ts
```

Resultado da correcao final: 21 testes aprovados e 0 falhos.

Validacao TypeScript:

```text
npm run typecheck
```

Resultado: `tsc --noEmit` aprovado sem erros.
