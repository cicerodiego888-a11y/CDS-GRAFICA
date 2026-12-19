# CG-RTC-03D — VALIDAÇÃO DOS PARÂMETROS IBS/CBS

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Contrato:** `docs/fiscal/CG-RTC-03B-CONTRATO-PARAMETROS-RTC.md`  
**Persistência:** CG-RTC-03C aprovada com ressalvas  
**Status:** validação implementada; migration `0021` não aplicada; aguardando auditoria do PO

A CG-RTC-03D implementou a validação de aplicação. Não criou tela, permissão, integração com cálculo, PDV, XML ou emissão. CG-RTC-04 não foi iniciada.

---

## 1. Arquivos modificados

| Arquivo | Ação |
|---------|------|
| `src/lib/fiscal/rtc/validar-parametros-rtc.ts` | Criado |
| `src/lib/fiscal/rtc/parametros-rtc-repositorio.ts` | Criado |
| `src/lib/fiscal/rtc/parametros-rtc-repositorio-memoria.ts` | Criado |
| `src/lib/fiscal/rtc/parametros-rtc-repositorio-pg.ts` | Criado |
| `src/lib/fiscal/rtc/parametros-rtc-servico.ts` | Criado |
| `tests/fiscal/rtc/parametros-rtc-validacao.test.mjs` | Criado |
| `docs/fiscal/CG-RTC-03D-RELATORIO.md` | Criado |

Não foram alterados a migration `0021`, a migration `0019`, o schema, `calcularTributosRtc`, cadastros, PDV, XML, emissão, TEF nem Destaxa.

---

## 2. Regras implementadas

- Percentual entre 0 e 100, inclusive, validado na entrada original em texto.
- Mais de quatro casas é recusado, sem arredondar e sem truncar.
- Número binário não é aceito como percentual, para não introduzir arredondamento silencioso.
- `null` permanece diferente de zero explícito.
- Rascunho incompleto pode ser gravado com percentuais nulos.
- `vigencia_fim`, quando informada, não pode ser anterior a `vigencia_inicio`.
- Ativação exige as três alíquotas, fonte e `vigencia_fim = null`.
- Encerramento é transição explícita de `ativo` para `encerrado`, com data final válida e sem alterar alíquotas.
- Versão encerrada não reabre.
- Versão ativa ou encerrada não tem parâmetros alterados pela aplicação.
- Sobreposição é recusada somente dentro da mesma empresa. A mesma vigência em outra empresa é permitida.
- Operação nova exige exatamente uma versão `ativo` que cubra a data civil informada.
- Ausência ou ambiguidade são recusadas. Não há escolha por data de criação nem pelo maior `id`.
- Consulta histórica pode ler versão `encerrado` quando a data está dentro da vigência.
- Toda consulta, ativação, encerramento e resolução filtra `empresa_id`. Não há fallback para outra empresa.
- A data da resolução é texto `YYYY-MM-DD` explícito. Data ausente, com hora ou inválida é recusada.

### Concorrência e transação

O serviço executa gravação, ativação e encerramento dentro de `emTransacao`.

O repositório PostgreSQL abre `db.transaction` e bloqueia as linhas da empresa com `SELECT ... FOR UPDATE`. Se a operação falhar, a transação não confirma escrita parcial.

O repositório em memória serializa operações da mesma empresa e restaura o estado anterior quando a escrita falha. Esse repositório serve aos testes desta sprint. Ele não comprova o bloqueio real do PostgreSQL.

---

## 3. Testes executados e resultados

| Comando | Resultado |
|---------|-----------|
| `node --experimental-strip-types --test tests/fiscal/rtc/parametros-rtc-validacao.test.mjs` | 17 testes aprovados |
| `node --test tests/fiscal/rtc/parametros-tributarios-rtc-persistencia.test.mjs` | 7 testes aprovados |
| `node --experimental-strip-types --test tests/fiscal/rtc/calcular-tributos-rtc.test.mjs` | 30 testes aprovados |
| `pnpm typecheck` | aprovado |

Os 17 testes da 03D cobriram rascunho incompleto, nulo versus zero, percentual negativo e acima de 100, mais de quatro casas, ativação incompleta, ativação com data final, ativação válida, encerramento válido, encerramento com data inválida, imutabilidade de versão ativa e encerrada, reabertura, sobreposição na mesma empresa, mesma vigência em empresas diferentes, ausência, ambiguidade, consulta histórica, data civil explícita, concorrência e rollback de escrita parcial.

---

## 4. Testes não executados

Não foi executado teste de integração contra a tabela `parametros_tributarios_rtc`.

Motivo: a migration `0021` ainda não foi aplicada. A `0019` também permanece pendente. Esta sprint não aplicou migration, não criou banco temporário e não alterou o PostgreSQL.

Por isso, os testes de concorrência e atomicidade comprovam a orquestração da aplicação no repositório em memória. Eles não comprovam `FOR UPDATE`, isolamento nem rollback no PostgreSQL real. Essa validação depende da aplicação futura da migration `0021`, fora desta sprint.

O teste do repositório PostgreSQL apenas leu o código e confirmou a presença de transação, `FOR UPDATE` e filtro por `empresa_id`.

---

## 5. Banco e migrations

Nenhum banco foi alterado. Nenhuma migration foi aplicada. Não houve `pnpm db:bootstrap --apply`, `DROP`, `TRUNCATE` nem criação de SQLite.

A migration `0021` continua somente no repositório. A sequência pendente da `0019` não foi corrigida.

---

## 6. Limitações e pendências

- O schema não possui fuso horário. A validação exige data civil explícita e não usa o fuso do servidor. A estratégia de fuso continua pendente, antes de integrar o resolvedor com operações reais.
- O resolvedor não foi ligado a PDV, venda, XML ou emissão.
- Operação já gravada ainda não possui snapshot. Esta sprint não recria cálculo histórico.
- `numeric(7,4)` continua podendo arredondar no PostgreSQL se um valor com mais de quatro casas chegar ao banco. A recusa ocorre na aplicação, antes da persistência.
- Permissões `parametros_rtc.*` não foram criadas.
- A confirmação de concorrência no PostgreSQL fica pendente até a migration `0021` ser aplicada em etapa autorizada.

---

## Encerramento

A validação dos parâmetros IBS/CBS está implementada na aplicação e não integrada às operações reais.

**Aguardando auditoria e aprovação do PO. Não iniciar CG-RTC-04.**
