# CONTRATO — Estoque Gerencial Independente

- **Projeto:** CDS Gráfica  
- **Sprint:** 5  
- **Status:** contrato ativo (estrutura criada; movimentações em sprints posteriores)

## 1. Decisão arquitetural

O **Estoque Gerencial** possui estrutura própria de saldos e movimentações, **fora** da estrutura fiscal e **fora** do ledger operacional 2F/2J (`estoque_saldos` / `estoque_movimentos` com `contexto ∈ {fiscal, gerencial}`).

| Proibido como dependência | Motivo |
|---|---|
| Tabelas fiscais (NF-e, NFC-e, documentos de entrada como autorização) | Gerencial não espera emissão/autorização fiscal |
| `naturezaFiscal` do item | Finalidade operacional ≠ natureza fiscal |
| Saldo fiscal / movimentos fiscais | Sem transferência nem compensação |
| Cópia automática de `materiais.saldo` ou `itens.saldo_estoque` | Histórico legado não é classificado automaticamente |
| Leitura de `estoque_saldos` com `contexto = fiscal` | Isolamento |

## 2. Grupos de catálogo suportados

| Grupo | Entidade | Critério de vínculo |
|---|---|---|
| `insumo` | `materiais` | `material_id` da mesma `empresa_id` |
| `produto_comercial` | `itens` | `item_id` com `produto_revenda = true` e mesma empresa |
| `produto_grafico` | `itens` | `item_id` com `produto_revenda = false` e mesma empresa |

Identidade de um saldo gerencial:

```text
(empresa_id, grupo_catalogo, entidade)
```

onde `entidade` é `material_id` (insumo) ou `item_id` (comercial/gráfico).

Não existe coluna de contexto fiscal nesta estrutura: **todo saldo aqui é gerencial**.

Serviços gráficos (`tipo = servico`) permanecem no grupo `produto_grafico` por finalidade (`produto_revenda = false`); saldo físico só nasce com movimentação explícita futura — esta sprint **não** cria linhas.

## 3. Tabelas

### 3.1 `estoque_gerencial_saldos`

- `empresa_id`, `grupo_catalogo`, `material_id` XOR `item_id`
- `saldo`, `saldo_reservado`, `custo_medio` (default 0)
- Índices únicos parciais por grupo/entidade
- Sem seed; tabelas iniciam vazias

### 3.2 `estoque_gerencial_movimentos`

Estrutura preparada para sprints verticais (entrada, saída, ajuste, inventário, reserva, consumo, etc.).  
**Sprint 5 não grava movimentos.**

Sem FKs para documentos fiscais. Sem tipos `transferencia_fiscal_gerencial` / compensações.

## 4. Relação com 2F–2K (compatibilidade)

| Serviço atual | Depende de | Situação |
|---|---|---|
| `estoque-operacao` / `estoque-operacao-tx` | `estoque_saldos` + contexto fiscal\|gerencial | **Preservado**; não removido |
| `producao-estoque` (2H) | mesmo ledger | **Preservado** |
| `compra-estoque` (2J) | mesmo ledger + compras | **Preservado** |
| `estoque-papelaria` | `itens.saldo_estoque` | **Preservado** (legado comercial) |
| Cadastro insumos/comerciais/gráficos | não grava saldo gerencial nesta fase | Intactos |

**Migração incremental proposta (não nesta sprint):**

1. Novas UIs e fluxos gerenciais escrevem apenas em `estoque_gerencial_*`.
2. Produção/compras legadas continuam no ledger 2F/2J até sprint de cutover.
3. Não reprocessar histórico; não sincronizar automaticamente `estoque_saldos.contexto = gerencial` → `estoque_gerencial_saldos`.
4. Cutover futuro documentará leitura dual e desligamento gradual do contexto `gerencial` no ledger misto.

## 5. Escopo ativado / pendente

| Sprint | Escopo |
|---|---|
| 5 | Estrutura `estoque_gerencial_*` + vínculos dos 3 grupos (sem movimentos) |
| 6 | Entrada e saída gerenciais do grupo `insumo` |
| 7 | Entrada e saída gerenciais do grupo `produto_comercial` |
| **8** | **Entrada e saída gerenciais do grupo `produto_grafico` (físico; serviços excluídos via `itens.tipo`)** |
| Posterior | Inventário, reservas/consumo, estoque de serviços, custo médio aplicado, compras, PDV, fiscal |

Sprints 6–8 não alteram o schema da 0013: auditoria já cobre `usuario_id`, `saldo_anterior`, `saldo_apos`, `tipo_movimento`, `quantidade`, `motivo`, `empresa_id`, entidade (`material_id` ou `item_id`), `criado_em`.
