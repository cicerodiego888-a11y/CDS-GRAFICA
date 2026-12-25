# CG-UI-CADASTROS-02 — Paginação visual das listagens

**Data:** 2026-12-24  
**Status:** implementação visual entregue para auditoria do PO.

## 1. Telas contempladas

As três listagens passaram a ter paginação visual no rodapé:

1. Produtos comerciais — `/produtos-comerciais`
2. Insumos — `/insumos`
3. Produtos e serviços gráficos — `/produtos-servicos-graficos`

Em cada tela o rodapé mostra a quantidade exibida, o total da consulta, o total da empresa, o seletor de itens por página (10, 20 ou 50), o indicador da página atual, os botões Anterior e Próxima e a numeração de páginas.

## 2. Arquivos alterados

- `src/lib/cadastro-paginacao.ts` (novo)
- `src/components/cadastro-lista.tsx`
- `src/app/(app)/produtos-comerciais/page.tsx`
- `src/app/(app)/insumos/page.tsx`
- `src/app/(app)/produtos-servicos-graficos/page.tsx`
- `tests/cadastro-paginacao.test.mjs` (novo)
- `tests/sprint1-areas-menu.test.mjs`
- `tests/insumos-sprint2.test.mjs`
- `tests/produtos-comerciais-sprint3.test.mjs`
- `tests/produtos-graficos-sprint4.test.mjs`

Nenhum arquivo de action, formulário, endpoint, schema ou migration desta sprint foi alterado.

## 3. Componentes reutilizados ou criados

Reutilizados:

- `PageHeader`, `Flash`, `Tabela`, `Badge`, `btn` de `src/components/ui.tsx`
- `CadastroFiltros`, `CadastroTabelaSecao`, `SituacaoCadastro` e `AcoesCadastro` de `src/components/cadastro-lista.tsx`

Criados:

- `CadastroPaginacao` em `src/components/cadastro-lista.tsx`
- helpers `lerPaginacaoCadastro`, `calcularPaginacaoCadastro`, `hrefCadastro` e `numerosPaginaCadastro` em `src/lib/cadastro-paginacao.ts`

O padrão visual segue o rodapé já usado em requisições de reposição (Anterior / Próxima e Página X de Y), com numeração e seletor de tamanho de página.

## 4. Funcionalidades preservadas

- Permissões de visualização, criação e edição de cada módulo
- Pesquisa por texto e filtros de situação
- Filtro de família em produtos e serviços gráficos
- Links de catálogo legado e de estoque gerencial já existentes
- Limite de 300 registros navegáveis
- Totais da empresa no rodapé, sem filtro, como antes
- Abertura da ficha pelo nome do registro
- Visualizar e editar apontam para a ficha já existente

As consultas de listagem mantêm os mesmos filtros de negócio: `produtoRevenda = true` nos comerciais, `materiais` nos insumos e `produtoRevenda = false` nos gráficos.

A pesquisa envia o tamanho de página atual e volta para a página 1. Os links de paginação preservam `q`, `situacao`, `familia` e `porPagina`.

## 5. Testes executados

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | passou |
| `node --experimental-strip-types --test tests/cadastro-paginacao.test.mjs` | 4/4 |
| `pnpm test:sprint1-areas` | 5/5 |
| `pnpm test:sprint2-insumos` | 13/13 |
| `pnpm test:sprint3-comerciais` | 13/13 |
| `pnpm test:sprint4-graficos` | 13/13 |

Verificação em CDS-ERP no servidor oficial `127.0.0.1:3000`:

- Produtos comerciais: 20 registros, 10 por página, página 1 com `Exibindo 1–10 de 20` e página 2 com `Exibindo 11–20 de 20`. Pesquisa `papel` a partir da página 2 voltou para a página 1 com 1 registro e manteve 10 itens por página. Seletor **20** mostrou `Exibindo 1–20 de 20` e `Página 1 de 1`.
- Insumos: 15 registros, página 1 com `Exibindo 1–10 de 15` e página 2 com `Exibindo 11–15 de 15`. Pesquisa `papel` a partir da página 2 voltou para a página 1 com 8 registros.
- Produtos e serviços gráficos: 15 registros, página 1 com `Exibindo 1–10 de 15` e página 2 com `Exibindo 11–15 de 15`. Filtro **Só serviços** a partir da página 2 voltou para a página 1 com 1 registro e manteve 10 itens por página.

## 6. Regras de negócio e banco

Nenhuma regra de negócio, endpoint, contrato, validação, permissão, migration ou schema foi alterado nesta sprint. F12, estoque, PDV, financeiro e fiscal não foram modificados.

## 7. Pendências

- A imagem de referência citada pelo PO não estava anexada a esta solicitação nem localizada no repositório. A paginação seguiu a especificação escrita e o padrão visual indigo/slate já usado no sistema.
