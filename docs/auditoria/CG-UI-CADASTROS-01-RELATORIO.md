# CG-UI-CADASTROS-01 — Padronização visual das telas de cadastro

**Data:** 2026-12-24  
**Status:** implementação visual entregue para auditoria do PO.

## 1. Telas contempladas

As três listagens passaram a usar o mesmo padrão estrutural:

1. Produtos comerciais — `/produtos-comerciais`
2. Insumos — `/insumos`
3. Produtos e serviços gráficos — `/produtos-servicos-graficos`

Em cada tela foram removidos o quadro **Finalidade desta área**, os cards de indicadores e o quadro **Recursos**. Permanecem título, descrição curta, botão de novo cadastro, pesquisa, filtros do módulo, tabela, ações e quantidade de registros.

## 2. Arquivos alterados

- `src/app/(app)/produtos-comerciais/page.tsx`
- `src/app/(app)/insumos/page.tsx`
- `src/app/(app)/produtos-servicos-graficos/page.tsx`
- `src/components/cadastro-lista.tsx` (novo)
- `tests/sprint1-areas-menu.test.mjs`
- `tests/insumos-sprint2.test.mjs`
- `tests/produtos-comerciais-sprint3.test.mjs`
- `tests/produtos-graficos-sprint4.test.mjs`

Nenhum arquivo de action, formulário, endpoint, schema ou migration desta sprint foi alterado.

## 3. Componentes reutilizados ou criados

Reutilizados:

- `PageHeader`, `Flash`, `Tabela`, `Badge`, `btn` de `src/components/ui.tsx`

Criados em `src/components/cadastro-lista.tsx`:

- `CadastroFiltros` — barra de pesquisa e filtros
- `CadastroTabelaSecao` — tabela com rodapé de quantidade
- `SituacaoCadastro` — identificação visual de Ativo/Inativo
- `AcoesCadastro` — ícones discretos de visualizar e editar

`AreaIntro`, `AreaResumo` e `AreaRecursos` continuam em `src/components/area-modulo.tsx` porque a tela de estoque gerencial ainda os utiliza. Essa tela ficou fora do escopo.

## 4. Funcionalidades preservadas

- Permissões de visualização, criação e edição de cada módulo
- Pesquisa por texto e filtros de situação
- Filtro de família em produtos e serviços gráficos
- Links de catálogo legado e de estoque gerencial já existentes
- Limite de 300 registros e texto de quantidade no rodapé
- Abertura da ficha pelo nome do registro
- Visualizar e editar apontam para a ficha já existente
- Ativar/inativar continua no checkbox da ficha, como antes

As consultas de listagem mantêm os mesmos filtros de negócio: `produtoRevenda = true` nos comerciais, `materiais` nos insumos e `produtoRevenda = false` nos gráficos.

## 5. Testes executados

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | passou |
| `pnpm test:sprint1-areas` | 5/5 |
| `pnpm test:sprint2-insumos` | 13/13 |
| `pnpm test:sprint3-comerciais` | 13/13 |
| `pnpm test:sprint4-graficos` | 13/13 |

Verificação em CDS-ERP no servidor oficial `127.0.0.1:3000`:

- Produtos comerciais: layout limpo, pesquisa `clips` retornou 1 registro, rodapé `Exibindo 1 registro(s). Total de revenda na empresa: 20.`
- Insumos: layout limpo, pesquisa `papel` retornou 8 registros, rodapé `Exibindo 8 registro(s). Total na empresa: 15.`
- Produtos e serviços gráficos: layout limpo, filtro **Só serviços** retornou 1 registro, rodapé `Exibindo 1 registro(s). Total gráfico na empresa: 15.`
- Ícone Visualizar abriu a ficha existente do serviço gráfico, com o checkbox **Ativo** preservado.

## 6. Regras de negócio e banco

Nenhuma regra de negócio, endpoint, contrato, validação, permissão, migration ou schema foi alterado nesta sprint. F12, estoque, PDV, financeiro e fiscal não foram modificados.

## 7. Pendências

- A imagem de referência citada pelo PO não estava anexada a esta solicitação nem localizada no repositório. O layout seguiu a especificação escrita e o padrão visual indigo/slate já usado no sistema.
- A listagem continua sem controles de página numerada, porque esse era o comportamento anterior: até 300 registros e a quantidade no rodapé.
