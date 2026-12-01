# CDS Gráfica — Relatório Sprint PAP-01

**Objetivo:** preparar o cadastro comercial de produtos de papelaria para futura integração, sem implementar compras, estoque, PDV ou emissão fiscal.

## 1. Auditoria inicial

### Cadastro existente

O CDS Gráfica já possui a entidade `itens`, usada pelo catálogo comercial de produtos e serviços. Ela já contém código interno, nome, descrição, categoria, unidade comercial, custo estimado, preço de venda, status ativo/inativo e campos fiscais (`ncm`, `cfop`, `codigoServico` e `naturezaFiscal`). O índice `itens_codigo_idx` já garante código único por empresa.

O cadastro já tem formulário, página de listagem, detalhe e Server Action em `/itens`. A listagem, o detalhe e a atualização usam a empresa da sessão. O custo e o preço existentes são `numeric(14,2)`.

### Separação de materiais

Matéria-prima da produção é armazenada separadamente em `materiais`, com saldo, custo médio e movimentações em `movimentacoes_estoque`. Não é necessário criar uma segunda entidade de produto: a extensão de `itens` distingue explicitamente produto de revenda por `produto_revenda`, sem modificar `materiais` ou seus saldos.

### Referência CDS Sistemas

O CDS Sistemas possui uma tabela própria `produtos`, com código, unidade, custo/preço, código de barras e campos fiscais, além de integração com seu estoque e PDV. A referência confirma esses atributos como parte de um cadastro comercial, mas sua tabela e seus fluxos de estoque não foram copiados. A Gráfica mantém seu schema, banco e configuração independentes.

### Fontes inspecionadas

- CDS Gráfica: `src/db/schema.ts`; páginas, formulário e ações em `src/app/(app)/itens/`; permissões em `src/lib/auth.ts`; materiais e movimentações em `src/app/(app)/estoque/actions.ts`; migrations em `src/db/migrations/`; testes existentes em `tests/`.
- CDS Sistemas: `C:\CDS-SISTEMAS\backend\database.js` e `C:\CDS-SISTEMAS\backend\rotas\produtos.js`.

### Lacunas identificadas

- `itens.codigo` já era único por empresa, mas não existia campo de código de barras nem unicidade correspondente.
- Não havia um atributo explícito para identificar produto de revenda separado dos materiais de produção.
- O formulário convertia custo e preços com `parseFloat`, permitindo entradas malformadas e valores com precisão além da escala do banco antes da conversão.
- A composição de ficha técnica no detalhe de item validava a empresa do item, mas não validava explicitamente a empresa dos materiais relacionados; ações de inclusão/remoção também precisavam restringir os vínculos à sessão.
- Não há URL `PAP01_TEMP_DATABASE_URL` configurada nem cliente `psql`/`postgres` disponível neste ambiente. Por isso, não foi feita integração com banco nem executada migration.

## 2. Implementação

- Reutilizado o cadastro existente `/itens`; não foi criada outra entidade.
- Adicionados `codigo_barras` opcional e `produto_revenda` com default `false`. Produtos existentes permanecem sem classificação de revenda até edição explícita.
- Adicionado índice único `(empresa_id, codigo_barras)`. Valores `NULL` permanecem permitidos, portanto o código de barras é opcional.
- Mantida a unicidade existente de `(empresa_id, codigo)`. A aplicação verifica duplicidades e o índice único continua sendo a proteção contra concorrência.
- O código da empresa vem exclusivamente da sessão autenticada. Atualizações restringem a consulta por `id + empresa_id` e recusam item não encontrado naquela empresa.
- A ficha técnica foi restringida aos itens e materiais da empresa autenticada, sem alterar regras ou saldos de estoque.
- O formulário reutiliza categoria, unidade comercial, custo/preço e campos fiscais já existentes. Nenhuma regra tributária nova foi criada.
- Custo, preço de venda, preço mínimo e preços por faixa são validados sem arredondamento silencioso para a escala atual `numeric(14,2)`.
- Inativar continua sendo atualização de `ativo`; nenhum registro ou histórico é apagado.
- Nenhuma ação de cadastro escreve em saldo ou movimento de estoque.

## 3. Arquivos alterados

1. `src/db/schema.ts`
2. `src/db/migrations/0006_catalogo_produtos_papelaria.sql`
3. `src/lib/catalogo-produtos.ts`
4. `src/app/(app)/itens/actions.ts`
5. `src/app/(app)/itens/form.tsx`
6. `src/app/(app)/itens/page.tsx`
7. `src/app/(app)/itens/[id]/page.tsx`
8. `tests/catalogo-produtos.test.ts`
9. `docs/SPRINT-PAP-01-RELATORIO.md`

## 4. Testes e validações

### Testes direcionados do PAP-01

Comando:

```text
node_modules\.bin\tsx.cmd --test tests\catalogo-produtos.test.ts
```

Resultado: **10 aprovados, 0 falhos, 0 ignorados**. Casos cobertos:

- criação válida de produto de revenda e permissão de produto sem código de barras;
- duplicidade de código interno e de barras dentro da mesma empresa;
- mesmo código interno e código de barras permitidos em empresas diferentes;
- rejeição de atualização de item de outra empresa;
- rejeição de valores monetários negativos, malformados, fora do limite ou com casas decimais excedentes;
- inativação sem apagar o registro;
- ausência de movimentação de estoque no fluxo de cadastro;
- migration com colunas e índice únicos esperados.

### Regressão relacionada

Comando:

```text
node_modules\.bin\tsx.cmd --test tests\catalogo-produtos.test.ts tests\estoque-contrato.test.ts tests\vendas-importacao.test.ts
```

Resultado: **34 aprovados, 0 falhos, 0 ignorados**.

### Typecheck

Comando: `npm run typecheck`

Resultado: **passou** (`tsc --noEmit`).

### Lint

O ESLint dos arquivos alterados, excluindo o formulário, passou. Ao incluir `form.tsx`, o ESLint reportou a regra preexistente `@next/next/no-html-link-for-pages` no link “Cancelar” (`<a href="/itens">`, linha 91); esse link já existia antes da Sprint e não foi alterado.

### Integração PostgreSQL

Não executada: não havia URL de banco PAP-01 temporário explicitamente configurada. Nenhum banco foi acessado, nenhuma migration foi aplicada e nenhum teste conectou ao banco operacional. A validação de duplicidade no banco real permanece dependente de executar a migration e os testes de integração em uma instância temporária isolada.

## 5. Migration e impacto

`0006_catalogo_produtos_papelaria.sql` adiciona duas colunas à tabela `itens` e um índice único por empresa para código de barras. O índice de código interno já existia e não é recriado. A migration não altera materiais, saldos, movimentos, vendas ou dados fiscais. **Não foi aplicada** a qualquer banco.

## 6. Pendências para auditoria

- Executar a migration e testes de integração somente em banco temporário PAP-01 dedicado, com URL validada, antes de qualquer implantação.
- O Tech Lead deve revisar a classificação explícita de produto de revenda e os campos monetários validados na escala existente `numeric(14,2)`.
- O lint existente do link “Cancelar” no formulário permanece fora do escopo desta correção.

**Status:** entregue para auditoria do Tech Lead. A Sprint PAP-01 não é declarada aprovada; nenhuma etapa posterior foi iniciada.
