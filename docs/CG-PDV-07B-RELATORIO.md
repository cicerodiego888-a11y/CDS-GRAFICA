# CG-PDV-07B — Incluir serviços gráficos na consulta do PDV

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Base:** CG-PDV-07  
**Tipo:** ajuste mínimo na consulta (sem UI / sem escrita)

---

## 1. Objetivo

Incluir serviços gráficos em `GET /api/pdv/produtos`, com origem explícita e **sem** saldo de estoque.

---

## 2. Classificação (após 07B)

| Tipo | Critério no modelo | `origemCatalogo` | Saldo gerencial |
|------|--------------------|------------------|-----------------|
| Papelaria | `produto_revenda = true` | `produto_comercial` | Se existir em `estoque_gerencial_saldos` |
| Produto gráfico físico | `produto_revenda = false` e **não** `ehTipoServicoGrafico` | `produto_grafico` | Se existir (grupo gráfico) |
| Serviço gráfico | `ehTipoServicoGrafico(tipo)` | `servico_grafico` | **Sempre `null`** |
| Insumo | Tabela `materiais` | — | Não consultado |

Filtros preservados: `ativo = true`, `permite_venda_direta = true`.

**Preço / descrição:** `itens.preco_venda` e `descricao`/`nome` — fontes reais; **sem impedimento**.

---

## 3. Alterações (mínimas)

| Arquivo | Mudança |
|---------|---------|
| `src/lib/pdv-produtos.ts` | `servico_grafico` na origem; classificação via `ehTipoServicoGrafico`; saldo forçado `null` para serviço |
| `src/lib/pdv-produtos-db.ts` | SQL elegível inclui serviços; subquery de saldo exclui `servico` / `servico_impressao` |
| `tests/pdv-produtos.test.mjs` | Casos 07B + regressão 07 |
| `package.json` | Script `test:pdv07b` |
| `docs/CG-PDV-07B-RELATORIO.md` | Este relatório |

**Não alterados:** schema, migrations, cadastro, auth, paginação/busca da rota, CG-PDV-08.

---

## 4. Testes

Comando: `pnpm test:pdv07b` (equivale à suite `pdv-produtos`)

| Caso | Resultado |
|------|-----------|
| Papelaria incluída | **PASS** |
| Produto físico gráfica incluído | **PASS** |
| Serviço gráfico incluído (`servico_grafico`) | **PASS** |
| Insumo excluído (só `itens`) | **PASS** |
| Serviço inativo / não vendável excluído | **PASS** |
| Preço do serviço da fonte real | **PASS** |
| Serviço sem saldo (mesmo se houver número espúrio) | **PASS** |
| Busca, paginação, permissões | **PASS** |
| Typecheck | **PASS** (exit 0) |

**14/14** testes.

---

## 5. Veredito

**APROVADA**

Consulta PDV passa a listar papelaria, produto gráfico físico e serviço gráfico, com origem discriminada; serviços sem saldo e sem baixa nesta etapa.

**CG-PDV-08:** **não iniciada.**
