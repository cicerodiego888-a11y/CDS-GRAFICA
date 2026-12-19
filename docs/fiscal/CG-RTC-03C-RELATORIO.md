# CG-RTC-03C — PERSISTÊNCIA DOS PARÂMETROS TRIBUTÁRIOS IBS/CBS

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Contrato:** `docs/fiscal/CG-RTC-03B-CONTRATO-PARAMETROS-RTC.md` (CG-RTC-03B.2 aprovada)  
**Status:** persistência preparada; migration **não** aplicada; aguardando auditoria do PO

A CG-RTC-03C criou somente a estrutura persistente. Não há tela, permissão, resolvedor, ativação operacional, encerramento operacional nem ligação com o cálculo RTC. CG-RTC-03D não foi iniciada.

---

## 1. Arquivos criados e alterados

| Arquivo | Ação |
|---------|------|
| `src/db/migrations/0021_parametros_tributarios_rtc.sql` | Criado |
| `src/db/schema.ts` | Alterado: tabela Drizzle e índice único `(id, empresa_id)` em `usuarios` |
| `tests/fiscal/rtc/parametros-tributarios-rtc-persistencia.test.mjs` | Criado |
| `docs/fiscal/CG-RTC-03C-RELATORIO.md` | Criado |

Não foram alterados `itens`, `materiais`, `empresas.config`, `calcularTributosRtc`, cadastros, PDV, XML, NF-e, NFC-e nem `src/lib/auth.ts`.

---

## 2. Nome físico da tabela

O nome físico confirmado é `parametros_tributarios_rtc`.

A migration correspondente é `0021_parametros_tributarios_rtc.sql`. Ela permanece apenas no repositório.

---

## 3. Estrutura e tipos implementados

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `id` | `serial` | Não | gerado |
| `empresa_id` | `integer` | Não | nenhum |
| `codigo_versao` | `text` | Não | nenhum |
| `vigencia_inicio` | `date` | Não | nenhum |
| `vigencia_fim` | `date` | Sim | nenhum |
| `aliquota_ibs_uf` | `numeric(7,4)` | Sim | nenhum |
| `aliquota_ibs_mun` | `numeric(7,4)` | Sim | nenhum |
| `aliquota_cbs` | `numeric(7,4)` | Sim | nenhum |
| `reducao_base_percentual` | `numeric(7,4)` | Sim | nenhum |
| `fonte_informacao` | `text` | Sim | nenhum |
| `informado_por` | `integer` | Não | nenhum |
| `criado_em` | `timestamp` | Não | `now()` |
| `substitui_id` | `integer` | Sim | nenhum |
| `status` | `text` | Não | nenhum |
| `ativado_por` | `integer` | Sim | nenhum |
| `ativado_em` | `timestamp` | Sim | nenhum |
| `encerrado_por` | `integer` | Sim | nenhum |
| `encerrado_em` | `timestamp` | Sim | nenhum |

Os quatro campos de autoria ficaram na própria linha, nulos e sem default. A 03C não preenche esses campos. A gravação operacional da ativação e do encerramento permanece na 03D.

No Drizzle, os percentuais usam `numeric` com precisão 7, escala 4 e modo `string`. O helper legado `aliquota()` e `numeric(5,2)` não foram usados. Zero explícito e `NULL` permanecem valores distintos, porque as colunas aceitam nulo e não têm default `0`.

`status` não tem default. O estado inicial `rascunho` deverá ser informado explicitamente pela aplicação futura.

Não há campo de fuso horário.

---

## 4. Restrições e chaves estrangeiras

Unicidade:

- `codigo_versao` único por empresa: `parametros_tributarios_rtc_empresa_codigo_uidx`
- `(id, empresa_id)` único, para a sucessão na mesma empresa

`CHECK` de status: somente `rascunho`, `ativo` e `encerrado`.

`CHECK` de código: 1 a 80 caracteres em `A-Za-z0-9._:-`.

`CHECK` de vigência: `vigencia_fim` nula ou não anterior a `vigencia_inicio`.

`CHECK` de percentual armazenado, nos quatro campos: nulo, ou valor entre 0 e 100, inclusive.

`CHECK` de estado armazenado:

- `rascunho`: autoria de ativação e encerramento nula; `vigencia_fim` pode ser nula ou preenchida
- `ativo`: `vigencia_fim` nula, ativação preenchida e encerramento nulo
- `encerrado`: `vigencia_fim` preenchida, ativação e encerramento preenchidos

Chaves estrangeiras:

- `empresa_id` → `empresas(id)`
- `(informado_por, empresa_id)` → `usuarios(id, empresa_id)`
- `(substitui_id, empresa_id)` → `parametros_tributarios_rtc(id, empresa_id)`
- `(ativado_por, empresa_id)` → `usuarios(id, empresa_id)`
- `(encerrado_por, empresa_id)` → `usuarios(id, empresa_id)`

`substitui_id` não pode ser o próprio `id`.

### Limitação de precisão

O PostgreSQL, com `numeric(7,4)`, pode arredondar o valor para quatro casas antes de avaliar um `CHECK`. Por isso, `numeric(7,4)` e os `CHECK` de intervalo **não** rejeitam, isoladamente, uma entrada original com mais de quatro casas.

Os `CHECK` desta migration garantem somente o valor já armazenado entre 0 e 100, inclusive. A aplicação deverá validar a entrada original, inclusive o excesso de casas, antes da persistência na CG-RTC-03D.

---

## 5. Estratégia de integridade multiempresa

A integridade não depende só do filtro da aplicação.

`usuarios` recebeu o índice único `usuarios_id_empresa_uidx` em `(id, empresa_id)`. Esse índice não altera dado de usuário. Ele existe para permitir a chave estrangeira composta.

Com isso:

- `informado_por` só pode apontar para usuário da mesma `empresa_id`
- `ativado_por` e `encerrado_por`, quando preenchidos, seguem a mesma regra
- `substitui_id`, quando preenchido, só pode apontar para versão da mesma empresa
- `empresa_id` continua obrigatório e referencia `empresas.id`

Referência cruzada entre empresas é recusada pelo banco.

---

## 6. Proteção de imutabilidade e limitações

Foi criado o trigger `parametros_tributarios_rtc_imutabilidade_trg`, com a função `parametros_tributarios_rtc_proteger_imutabilidade()`.

O banco impede:

- exclusão de versão `ativo` ou `encerrado`
- alteração de `id`, `empresa_id`, `codigo_versao`, `informado_por`, `criado_em` e `substitui_id`
- qualquer alteração de versão `encerrado`
- alteração de percentual, fonte, data inicial ou autoria de ativação em versão `ativo`
- passagem de `rascunho` para `encerrado`
- reabertura de versão encerrada

Em versão `ativo`, o trigger só admite a mudança estrutural para `encerrado`, com `vigencia_fim` preenchida e sem troca de percentual. Isso não implementa o encerramento operacional. Data, permissão, conflito e transação continuam na 03D.

Limitações deixadas para a 03D:

- validar a entrada original antes da persistência, inclusive mais de quatro casas
- validar ativação completa: três alíquotas, fonte e ausência de conflito
- validar sobreposição de vigência
- impedir duas versões `ativo` abertas na mesma empresa
- resolver vigência e recusar ausência ou ambiguidade
- testar concorrência e transação

A 03C não cria exclusão de rascunho. O trigger apenas impede apagar versão ativa ou encerrada.

O Drizzle não modela trigger. A proteção de imutabilidade está na migration. O schema declara tabela, tipos, unicidade, chaves e `CHECK`.

---

## 7. Testes executados e resultados

Os testes de estrutura leram a migration e o schema. Não aplicaram a migration no banco real.

| Comando | Resultado |
|---------|-----------|
| `node --test tests/fiscal/rtc/parametros-tributarios-rtc-persistencia.test.mjs` | 7 testes aprovados |
| `pnpm typecheck` | aprovado |
| `node --experimental-strip-types --test tests/fiscal/rtc/calcular-tributos-rtc.test.mjs` | 30 testes aprovados; cálculo intacto e desligado da nova tabela |

Os testes de persistência cobriram: criação da tabela sem seed nem backfill; `numeric(7,4)` nulo e sem default; `CHECK` de 0 a 100; documentação da limitação de casas; unicidade por empresa; status restrito; chaves compostas multiempresa; trigger de imutabilidade; ausência de alteração em `itens`, `materiais` e no cálculo.

---

## 8. PostgreSQL não foi alterado

Nenhuma migration foi aplicada. Não houve `pnpm db:bootstrap --apply`, escrita em `app_db` nem alteração de produção.

A migration `0021` está somente no repositório.

---

## 9. Migration 0019

Esta etapa não executou bootstrap, não aplicou migration e não tentou corrigir a sequência. A migration `0019_f12_sessao_caixa.sql` permanece pendente, no mesmo estado anterior a esta etapa. A `0020` já aplicada não foi reaplicada.

---

## 10. CG-RTC-03D

A CG-RTC-03D não foi iniciada. Não há validação de transição, ativação, encerramento, resolução de vigência nem integração com PDV, XML ou emissão fiscal.

---

## Encerramento

A persistência dos parâmetros IBS/CBS está preparada e não aplicada.

**Aguardando auditoria do PO. Não iniciar CG-RTC-03D.**
