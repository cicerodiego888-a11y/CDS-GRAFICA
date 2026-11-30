# SPRINT 8 — Movimentação Gerencial de Produtos Gráficos

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Rota:** `/estoque-gerencial?grupo=produto_grafico`  
- **Status:** concluída (aguardando auditoria/aprovação antes da Sprint 9)

## 1. Resultado

Entrada e saída gerenciais para produtos gráficos **físicos** (`produto_revenda=false` e `itens.tipo` não serviço), reutilizando o padrão transacional das Sprints 6–7 (`FOR UPDATE`, idempotência, auditoria), sem tocar legado/fiscal.

Distinção físico × serviço: `ehTipoServicoGrafico` (`itens.tipo` ∈ `servico` | `servico_impressao`) — **não** usa `naturezaFiscal`.

Evidência browser (GRAF-S4-001, `itemId=15`): entrada **40** → saldo **40**; saída **10** → saldo **30**; saída **999** rejeitada com saldo preservado. UI lista serviços excluídos (ART-CRI, IMP-A4, INST-CV, SRV-S4-001). Comerciais (saldo **22**) e insumos (saldo **21**) intactos.

DB: `itens.saldo_estoque` GRAF-S4-001 = **0**; MAT-001 `materiais.saldo` = **1200**; `estoque_saldos` = **0** linhas.

## 2. Migration

**Nenhuma migration adicional.** Schema `0013` já cobre `produto_grafico` + `item_id`.

## 3. Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/estoque-gerencial-movimentacao.ts` | `movimentarGraficoGerencial` + rejeição de serviço |
| `src/lib/estoque-gerencial-graficos-tx.ts` | Adapter Drizzle + `FOR UPDATE` |
| `src/app/(app)/estoque-gerencial/actions.ts` | `movimentarGraficoGerencialAction` |
| `src/app/(app)/estoque-gerencial/page.tsx` | UI gráficos físicos + aviso de serviços |
| `docs/CONTRATO-ESTOQUE-GERENCIAL.md` | Escopo Sprint 8 ativado |
| `tests/estoque-gerencial-graficos.test.mjs` | Casos 1–12 (domínio) |
| `tests/estoque-gerencial-sprint8.test.mjs` | Estático + Postgres + regressão |
| `package.json` | `test:sprint8-graficos-mov` |

## 4. Testes

```text
npm run test:sprint8-graficos-mov  → 17/17
npm run db:check                   → pendentes=0
Regressão Sprints 1–7              → todos pass
```

## 5. Isolamento confirmado

- Não altera `itens.saldo_estoque` / `materiais.saldo` / `estoque_saldos`
- Sem backfill / sincronização
- Empresa da sessão autenticada
- Fluxos de insumos e comerciais preservados

## 6. Limitações / pendências

- Estoque de serviços gráficos: fora desta sprint
- Inventário, reservas, compras, PDV, fiscal: sprints posteriores
- Tipos legados não-serviço (`acabamento`, `comunicacao_visual`, etc.) entram como físicos (critério Sprint 4)

## 7. Validação

1. `/estoque-gerencial?grupo=produto_grafico` → selecionar produto físico  
2. Entrada → reload → saldo/histórico  
3. Saída válida → saldo atualizado  
4. Saída > saldo → erro e saldo intacto  
5. Confirmar serviços fora da lista  
6. Conferir insumos/comerciais e saldos legados no banco  
