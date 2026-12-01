# SPRINT 7 — Movimentação Gerencial de Produtos Comerciais

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Rota:** `/estoque-gerencial?grupo=produto_comercial`  
- **Status:** concluída (aguardando auditoria/aprovação antes da Sprint 8)

## 1. Resultado

Entrada e saída gerenciais para o grupo `produto_comercial` (`itens` com `produtoRevenda=true`), reutilizando o domínio/transação da Sprint 6 (`FOR UPDATE`, idempotência, auditoria), sem tocar legado/fiscal.

Evidência browser (COM-S3-001, `itemId=14`): entrada **30** → saldo **30**; saída **8** → saldo **22**; saída **999** rejeitada com `Saldo gerencial insuficiente (disponível: 22.0000)` e saldo preservado. Histórico persistiu após reload. Regressão insumos: MAT-001 entrada **+1** → saldo gerencial **21** (fluxo Sprint 6 intacto).

DB pós-evidência: `itens.saldo_estoque` do COM-S3-001 = **0.0000**; `materiais.saldo` MAT-001 = **1200**; `estoque_saldos` = **0** linhas.

## 2. Migration

**Nenhuma migration adicional.** Schema `0013` já cobre saldos/movimentos gerenciais (incl. `produto_comercial` + `item_id`).

## 3. Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/estoque-gerencial-movimentacao.ts` | Domínio estendido: `movimentarComercialGerencial` |
| `src/lib/estoque-gerencial-comerciais-tx.ts` | Adapter Drizzle + `FOR UPDATE` para comerciais |
| `src/app/(app)/estoque-gerencial/actions.ts` | `movimentarComercialGerencialAction` |
| `src/app/(app)/estoque-gerencial/page.tsx` | UI dual `insumo` / `produto_comercial` |
| `docs/CONTRATO-ESTOQUE-GERENCIAL.md` | Escopo Sprint 7 ativado |
| `tests/estoque-gerencial-comerciais.test.mjs` | Casos 1–11 (domínio/mock) |
| `tests/estoque-gerencial-sprint7.test.mjs` | Estático + Postgres + regressão insumo |
| `package.json` | `test:sprint7-comerciais-mov` |

## 4. Testes

```text
npm run test:sprint7-comerciais-mov  → 16/16
npm run db:check                     → pendentes=0
Regressão: sprint1–6 (incl. insumos) → OK
```

Casos obrigatórios cobertos: entrada/saída, overdraw, qty inválida, outra empresa, `produtoRevenda=false`, idempotência, falha parcial, concorrência, isolamento legado, histórico, regressão insumos.

## 5. Isolamento confirmado

- Não altera `itens.saldo_estoque`
- Não altera `materiais.saldo` / `materiais.custo_medio`
- Não escreve em `estoque_saldos` (ledger 2F/2J)
- Sem backfill / sincronização automática
- Empresa sempre da sessão autenticada
- Fluxo de insumos Sprint 6 permanece operacional

## 6. Limitações / pendências

- Produtos gráficos e serviços: fora desta sprint (Sprint 8+)
- Sem inventário, reservas, custo médio aplicado, compras, PDV, fiscal
- Serviços 2F–2K preservados sem cutover

## 7. Validação

1. `/estoque-gerencial` → Movimentar (Comerciais)  
2. Selecionar produto comercial → Entrada com quantidade e motivo  
3. Recarregar → conferir saldo e histórico  
4. Registrar saída válida  
5. Tentar saída > saldo → mensagem de erro e saldo intacto  
6. Abrir Insumos (MAT-001) → movimentar e confirmar saldo atualizado  
7. Conferir no banco que `itens.saldo_estoque` e `materiais.saldo` não mudaram  
