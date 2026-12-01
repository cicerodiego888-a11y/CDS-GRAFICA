# SPRINT 6 — Movimentação Gerencial de Insumos

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Rota:** `/estoque-gerencial?grupo=insumo`  
- **Status:** concluída (aguardando auditoria/aprovação antes da Sprint 7)

## 1. Resultado

Primeiro fluxo real de movimentação no Estoque Gerencial, restrito ao grupo `insumo`: entrada e saída com motivo, saldo atual, histórico, transação atômica com `SELECT … FOR UPDATE`, sem tocar legado/fiscal.

Evidência browser (MAT-001): entrada **25** → saldo **25**; saída **5** → saldo **20**; saída **999** rejeitada com `Saldo gerencial insuficiente (disponível: 20.0000)` e saldo preservado. DB: `materiais.saldo` permaneceu **1200**; fiscal `estoque_saldos` **0** linhas; 2 movimentos em `estoque_gerencial_movimentos`.

## 2. Migration

**Nenhuma migration adicional.** Schema `0013` já possui `usuario_id`, `saldo_anterior`, `saldo_apos`, `motivo`, `chave_idempotencia` e demais campos de auditoria.

## 3. Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/estoque-gerencial-movimentacao.ts` | Domínio entrada/saída, validações, idempotência |
| `src/lib/estoque-gerencial-insumos-tx.ts` | Adapter Drizzle + `FOR UPDATE` |
| `src/app/(app)/estoque-gerencial/actions.ts` | `movimentarInsumoGerencialAction` |
| `src/app/(app)/estoque-gerencial/page.tsx` | UI consulta + form + histórico |
| `docs/CONTRATO-ESTOQUE-GERENCIAL.md` | Escopo Sprint 6 ativado |
| `tests/estoque-gerencial-movimentacao.test.mjs` | Casos 1–10 + extras |
| `tests/estoque-gerencial-sprint6.test.mjs` | Estático + Postgres concorrência/legado |
| `package.json` | `test:sprint6-insumos-mov` |

## 4. Testes

```text
npm run test:sprint6-insumos-mov  → 15/15
npm run db:check                  → pendentes=0
Regressão: sprint1-areas, sprint2-insumos, sprint3-comerciais,
           sprint4-graficos, sprint5-gerencial → todos pass
```

## 5. Isolamento confirmado

- Não altera `materiais.saldo` / `materiais.custo_medio`
- Não altera `itens.saldo_estoque`
- Não escreve em `estoque_saldos` (ledger 2F/2J)
- Sem backfill / sincronização automática
- Empresa sempre da sessão autenticada

## 6. Limitações / pendências

- Só grupo `insumo` (comerciais e gráficos: Sprint 7+)
- Sem inventário, reservas, custo médio aplicado, compras, PDV, fiscal
- Serviços 2F–2K preservados sem cutover

## 7. Validação

1. `/estoque-gerencial` → Movimentar (Insumos)  
2. Selecionar insumo → Entrada com quantidade e motivo  
3. Recarregar → conferir saldo e histórico  
4. Registrar saída válida  
5. Tentar saída > saldo → mensagem de erro e saldo intacto  
6. Conferir no banco que `materiais.saldo` não mudou  
