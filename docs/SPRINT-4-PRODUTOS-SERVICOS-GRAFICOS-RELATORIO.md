# SPRINT 4 — Cadastro de Produtos e Serviços Gráficos

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Rota:** `/produtos-servicos-graficos`  
- **Status:** concluída (aguardando auditoria/aprovação antes da Sprint 5)

## 1. Resultado

Cadastro exclusivo do catálogo gráfico em `itens` com `produtoRevenda = false`, com seleção explícita de **Produto gráfico** × **Serviço gráfico**, formulário adaptado, ficha técnica só com `materiais`, busca/edição e bloqueio de produto comercial.

Evidência: `GRAF-S4-001` (produto) e `SRV-S4-001` (serviço) criados; produto editado e persistido; ambos na busca `S4-001`; **0** em Produtos Comerciais e Insumos; DB com `produto_revenda=false` e `saldo_estoque=0`.

## 2. Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/produtos-graficos-cadastro.ts` | Serviço: tipo, finalidade não comercial, bloqueio de comercial |
| `src/app/(app)/produtos-servicos-graficos/actions.ts` | `salvarProdutoGraficoAction`, ficha add/remove |
| `src/app/(app)/produtos-servicos-graficos/form.tsx` | Form client com seleção de tipo |
| `src/app/(app)/produtos-servicos-graficos/page.tsx` | Listagem + busca + filtros |
| `src/app/(app)/produtos-servicos-graficos/novo/page.tsx` | Criação |
| `src/app/(app)/produtos-servicos-graficos/[id]/page.tsx` | Detalhe + ficha |
| `tests/produtos-graficos-cadastro.test.mjs` | Unitários |
| `tests/produtos-graficos-sprint4.test.mjs` | Integração estática |
| `package.json` | `test:sprint4-graficos` |

## 3. Rotas / actions

| Rota / action | Função |
|---|---|
| `GET /produtos-servicos-graficos` | listagem (`produtoRevenda=false`) |
| `GET .../novo` | criar |
| `GET .../[id]` | detalhe/editar + ficha |
| `salvarProdutoGraficoAction` | create/update gráfico |
| `adicionarFichaGraficaAction` / `removerFichaGraficaAction` | ficha só materiais; rejeita comercial |

## 4. Testes

```text
npm run test:sprint4-graficos
→ 11/11 pass
```

## 5. Fronteiras

- Finalidade operacional ≠ `naturezaFiscal`.
- Sem `materiais` no cadastro do item; ficha só associa `materiais`.
- Sem PDV / OP / movimento de saldo nesta sprint.
- Comercial não é editável nesta tela.

## 6. Validação

1. `/produtos-servicos-graficos` → **+ Novo item gráfico**  
2. Cadastrar produto e serviço  
3. Buscar, editar, recarregar  
4. Confirmar ausência em `/produtos-comerciais` e `/insumos`
