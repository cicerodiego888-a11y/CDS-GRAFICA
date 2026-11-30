# SPRINT 5 — Base independente do Estoque Gerencial

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Rota:** `/estoque-gerencial`  
- **Status:** concluída (aguardando auditoria/aprovação antes da Sprint 6)

## 1. Resultado

Estrutura própria de Estoque Gerencial criada e isolada do ledger fiscal/misto 2F–2J. Tabelas `estoque_gerencial_saldos` e `estoque_gerencial_movimentos` aplicadas via migration `0013`. Nenhum saldo legado migrado. Página atualizada com os três grupos (insumos, comerciais, gráficos), o que está operacional e o que permanece pendente.

Evidência browser: `/estoque-gerencial` — saldos próprios **0**, movimentos **0**, cadastros nos grupos (ex.: 10 / 1 / 13), mensagem explícita de que nenhum saldo foi classificado automaticamente.

## 2. Migration / tabelas

| Artefato | Papel |
|---|---|
| `0013_estoque_gerencial_independente.sql` | Cria estrutura; sem `INSERT`; sem FKs fiscais |
| `estoque_gerencial_saldos` | Saldo por empresa + `grupo_catalogo` + entidade |
| `estoque_gerencial_movimentos` | Ledger gerencial preparado (sem lançamentos nesta sprint) |

Grupos: `insumo` → `materiais`; `produto_comercial` → `itens` (`produto_revenda=true`); `produto_grafico` → `itens` (`produto_revenda=false`).

## 3. Arquivos

| Arquivo | Papel |
|---|---|
| `docs/CONTRATO-ESTOQUE-GERENCIAL.md` | Contrato e migração incremental vs 2F–2K |
| `src/db/migrations/0013_estoque_gerencial_independente.sql` | Schema SQL |
| `src/db/schema.ts` | Drizzle: `estoqueGerencialSaldos` / `estoqueGerencialMovimentos` |
| `src/lib/estoque-gerencial.ts` | Identidade, vínculo, resumo dos grupos |
| `src/app/(app)/estoque-gerencial/page.tsx` | Hub com estado real |
| `tests/estoque-gerencial.test.mjs` | Isolamento / vínculos |
| `tests/estoque-gerencial-sprint5.test.mjs` | Migration, página, DB vazio |
| `package.json` | `test:sprint5-gerencial` |
| `scripts/db/bootstrap.mjs` | Colunas exigidas pós-0013 |

## 4. Dependências 2F–2K (preservadas)

| Serviço | Situação |
|---|---|
| `estoque-operacao` / tx | Intactos (`estoque_saldos` fiscal\|gerencial) |
| `producao-estoque` (2H) | Intactos |
| `compra-estoque` (2J) | Intactos |
| `estoque-papelaria` | Intactos (`itens.saldo_estoque`) |

Cutover futuro documentado no contrato: novos fluxos gerenciais em `estoque_gerencial_*`; sem reprocessar histórico.

## 5. Testes

```text
npm run test:sprint5-gerencial
→ 12/12 pass

npm run db:check
→ pendentes=0
```

## 6. Fronteiras desta sprint

- Sem movimentações reais.
- Sem cópia de `materiais.saldo` / `itens.saldo_estoque` / saldo fiscal.
- Sem PDV, inventário, reservas, custo médio aplicado ou estoque fiscal.
- `naturezaFiscal` não classifica saldo gerencial.

## 7. Validação

1. `npm run db:bootstrap` (já aplicada `0013` neste ambiente)  
2. Abrir `/estoque-gerencial`  
3. Confirmar três grupos com contagem de cadastros e **0** saldos próprios  
4. Confirmar recursos Disponíveis vs Pendentes  
5. `npm run test:sprint5-gerencial`
