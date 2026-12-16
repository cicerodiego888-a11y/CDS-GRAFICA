# CG-CADASTRO-FISCAL-02 — Implementação da classificação fiscal

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Projeto:** CDS Gráfica  
**Status:** Implementação concluída; aguardando auditoria do Tech Lead  
**Dependência:** CG-CADASTRO-FISCAL-01 concluída  
**Escopo:** Cadastro fiscal legado. Sem IBS/CBS, XML, assinatura ou transmissão.

## 1. Conclusão

Foi implementada a persistência da classificação fiscal legada em:

- produtos de papelaria;
- produtos gráficos;
- insumos.

Os campos fiscais são opcionais e não recebem defaults fiscais. A interface apresenta uma seção `Tributação` nos cadastros especializados e no cadastro legado.

Foram preservados os registros existentes e os snapshots comerciais não foram alterados.

## 2. Campos implementados

| Campo | Persistência em `itens` | Persistência em `materiais` | Tipo |
|---|---|---|---|
| NCM | Já existia | Novo | `text` |
| CFOP | Já existia | Novo | `text` |
| CST | Novo | Novo | `text` |
| CSOSN | Novo | Novo | `text` |
| Origem da mercadoria | Novo | Novo | `text` |
| CEST | Novo | Novo | `text` |
| Alíquota ICMS | Novo | Novo | `numeric(5,2)` |
| Alíquota PIS | Novo | Novo | `numeric(5,2)` |
| Alíquota COFINS | Novo | Novo | `numeric(5,2)` |

O campo `natureza_fiscal` continua sendo apenas natureza comercial/NF-e/NFS-e e não substitui CST/CSOSN.

## 3. Migration

Foi criada:

- `src/db/migrations/0017_classificacao_fiscal_legada.sql`

A migration:

- adiciona os campos em `itens` sem backfill;
- adiciona NCM, CFOP e os demais campos em `materiais`;
- preserva valores existentes;
- não atualiza registros;
- não cria registros;
- não altera histórico comercial;
- não inclui IBS/CBS;
- adiciona constraints somente para formatos fiscais novos e alíquotas;
- não cria constraints retroativas sobre NCM/CFOP existentes, para evitar incompatibilidade com dados legados já gravados em formatos diferentes.

A migration foi aplicada no PostgreSQL por meio do bootstrap incremental. O journal passou a indicar `pendentes=0`.

## 4. Schema

`src/db/schema.ts` foi atualizado com os novos campos em:

- `itens`;
- `materiais`.

As alíquotas usam `numeric(5,2)` em TypeScript como `number`, com validação de intervalo.

## 5. Validação e normalização

Foi criado `src/lib/classificacao-fiscal.ts`.

As regras implementadas são estruturais:

- NCM: exatamente 8 dígitos;
- CFOP: exatamente 4 dígitos;
- CST: exatamente 2 dígitos;
- CSOSN: exatamente 3 dígitos;
- origem da mercadoria: um dígito no domínio 0 a 8;
- CEST: exatamente 7 dígitos;
- alíquotas: números entre 0 e 100, com no máximo 2 casas decimais.

Campos vazios são persistidos como `null`.

A normalização não inventa códigos nem alíquotas.

## 6. Produtos de papelaria

Arquivos alterados:

- `src/app/(app)/produtos-comerciais/form.tsx`
- `src/app/(app)/produtos-comerciais/actions.ts`
- `src/lib/produtos-comerciais-cadastro.ts`
- `src/app/(app)/itens/form.tsx`
- `src/app/(app)/itens/actions.ts`

O cadastro especializado cria, edita e reabre os novos campos em `itens`.

O cadastro legado `/itens` também foi atualizado para manter consistência entre os formulários e evitar divergência de persistência.

Os campos não alteram estoque ou movimentação.

## 7. Produtos gráficos

Arquivos alterados:

- `src/app/(app)/produtos-servicos-graficos/form.tsx`
- `src/app/(app)/produtos-servicos-graficos/actions.ts`
- `src/lib/produtos-graficos-cadastro.ts`

Produtos gráficos usam a mesma estrutura fiscal da tabela `itens`.

Quando o registro é um serviço gráfico:

- NCM;
- CFOP;
- CST;
- CSOSN;
- origem;
- CEST;
- alíquotas de mercadoria

são definidos como `null`; a tela não aplica automaticamente classificação de mercadoria a serviço.

## 8. Insumos

Arquivos alterados:

- `src/app/(app)/insumos/form.tsx`
- `src/app/(app)/insumos/actions.ts`
- `src/lib/insumos-cadastro.ts`

Os insumos possuem classificação fiscal própria em `materiais`.

Não há:

- cópia automática da classificação do produto gráfico;
- cópia automática da classificação do insumo para o produto final;
- alteração da ficha técnica;
- alteração de estoque.

## 9. Remoção do código fiscal fixo

O motor de demonstração em `src/lib/fiscal.ts` continha a string fixa:

- `CSOSN 102`;
- `CST 00`.

Essa classificação não representa um dado persistido aprovado e poderia induzir uso indevido.

O código agora retorna `cst: "Não informado"` no cálculo demonstrativo. Nenhuma implementação tributária ou XML foi criada nesta sprint.

O cálculo aproximado anterior continua fora do escopo desta implementação e não deve ser tratado como cálculo fiscal aprovado.

## 10. Migração no PostgreSQL

Comandos executados:

- `pnpm db:check`
- `pnpm db:bootstrap`
- `pnpm db:check`

Resultados:

- antes da aplicação: `pendentes=1`;
- migration aplicada: `0017_classificacao_fiscal_legada.sql`;
- após a aplicação: `pendentes=0`;
- PostgreSQL detectado: versão 19.

O bootstrap também foi corrigido para aplicar migrations pendentes sem considerar primeiro os novos campos ainda ausentes como corrupção do journal.

## 11. Testes executados

### Testes focados

Comando:

`pnpm test:cadastro-fiscal`

Resultado:

- 27 testes aprovados;
- 0 falhas.

Cobertura incluída:

- campos opcionais vazios permanecem nulos;
- formatos NCM, CFOP, CST, CSOSN, origem e CEST;
- intervalos de alíquotas;
- migração sem backfill;
- cadastro e edição de insumo;
- cadastro e edição de produto comercial;
- cadastro e edição de produto gráfico;
- serviço não recebe classificação automática de mercadoria;
- regressão sem movimentação de estoque.

### PostgreSQL transacional

Comando:

`pnpm test:cadastro-fiscal:postgres`

O teste:

- cria temporariamente um item em `itens`;
- cria temporariamente um insumo em `materiais`;
- edita e recupera os campos fiscais;
- executa `ROLLBACK`;
- não preserva os registros temporários.

Resultado:

- 1 teste aprovado;
- 0 falhas.

### TypeScript

Comando:

`pnpm exec tsc --noEmit`

Resultado:

- exit 0.

### Verificação de banco

Comando:

`pnpm db:check`

Resultado:

- migrations atualizadas;
- `pendentes=0`.

## 12. Arquivos alterados

### Migration e schema

- `src/db/migrations/0017_classificacao_fiscal_legada.sql`
- `src/db/schema.ts`
- `scripts/db/bootstrap.mjs`

### Código fiscal legado

- `src/lib/classificacao-fiscal.ts`
- `src/lib/fiscal.ts`

### Produtos de papelaria

- `src/lib/produtos-comerciais-cadastro.ts`
- `src/app/(app)/produtos-comerciais/form.tsx`
- `src/app/(app)/produtos-comerciais/actions.ts`
- `src/app/(app)/itens/form.tsx`
- `src/app/(app)/itens/actions.ts`

### Produtos gráficos

- `src/lib/produtos-graficos-cadastro.ts`
- `src/app/(app)/produtos-servicos-graficos/form.tsx`
- `src/app/(app)/produtos-servicos-graficos/actions.ts`

### Insumos

- `src/lib/insumos-cadastro.ts`
- `src/app/(app)/insumos/form.tsx`
- `src/app/(app)/insumos/actions.ts`

### Testes

- `tests/classificacao-fiscal-cadastro.test.mjs`
- `tests/classificacao-fiscal-postgres.test.mjs`
- `tests/insumos-cadastro.test.mjs`
- `tests/produtos-comerciais-cadastro.test.mjs`
- `tests/produtos-graficos-cadastro.test.mjs`
- `package.json`

## 13. Limites confirmados

Não foram implementados:

- IBS/CBS;
- cálculo tributário aprovado;
- XML fiscal;
- assinatura;
- transmissão;
- alteração de estoque;
- alteração da ficha técnica;
- alteração dos snapshots comerciais;
- preenchimento de dados fiscais históricos;
- uso de alíquotas/códigos presumidos.

## 14. Pendências

Para uso fiscal futuro, ainda depende de aprovação contábil:

- quais CST ou CSOSN efetivamente se aplicam;
- quais origens da mercadoria se aplicam;
- quais CEST são aplicáveis;
- alíquotas efetivas por operação e cenário;
- regra de escolha entre CST e CSOSN;
- campos RTC separados em sprint própria.

## 15. Confirmação de escopo

Não houve limpeza ou recriação de tabelas.

Os registros existentes não foram atualizados pela migration.

Os testes PostgreSQL temporários foram executados dentro de transações revertidas.

Nenhuma sprint seguinte foi iniciada.

**Aguardar auditoria do Tech Lead.**
