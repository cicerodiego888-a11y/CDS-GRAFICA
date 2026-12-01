# SPRINT 2J — Extensão do contrato operacional de estoque

- **Projeto:** CDS Gráfica
- **Data:** 2026-11-30
- **Banco:** a migration `0012` foi criada e **não** foi aplicada em `app_db` nem em banco de cliente.
- **Fora desta sprint:** telas de movimentação manual, PDV, entrada de produto acabado, emissão fiscal e alteração do fluxo de produção.

## 1. Resultado

O contrato da Sprint 2F permanece. Esta sprint acrescenta movimentações de matéria-prima já classificada, inventário por contexto, custo médio operacional e recebimento de compra atômico.

Nenhuma operação lê, copia ou distribui `materiais.saldo`. Saída e ajuste negativo recusam quantidade acima do disponível (`saldo - saldo_reservado`) e não deixam saldo operacional negativo. Fiscal e gerencial não se misturam.

## 2. Operações

| Operação | Função | Efeito |
|---|---|---|
| Entrada complementar | `entrarMateriaPrimaComplementar` | Soma quantidade no contexto já classificado; recalcula custo médio |
| Saída | `sairMateriaPrima` | Baixa disponível; preserva custo médio |
| Ajuste | `ajustarMateriaPrima` | Positivo ou negativo; negativo exige disponível; positivo pode informar custo |
| Inventário | `inventariarMateriaPrima` | Contagem física de **um** contexto; diferença vira movimento `inventario` |
| Recebimento | `receberCompraMateriais` | Entradas + status `recebida` + conta a pagar + custo, na mesma transação |

Invariantes: contexto explícito; empresa da sessão; chave idempotente; sem escrita parcial; produção 2F/2H intacta.

Inventário não rateia contagem entre fiscal e gerencial. Cada chamada informa um único contexto.

## 3. Custo médio

Armazenado em `estoque_saldos.custo_medio` (por empresa, tipo, contexto e material/item). Não substitui o saldo físico.

| Caso | Regra |
|---|---|
| Classificação inicial | `custoUnitario` opcional; ausente vira `0.0000` |
| Entrada complementar / compra | média ponderada sobre o **saldo operacional** do contexto |
| Saída, consumo, ajuste negativo, inventário para baixo | preserva `custo_medio` |
| Ajuste/inventário para cima com custo | média ponderada; sem custo, preserva o atual |
| Custo inválido (formato, negativo) | `DECIMAL_INVALIDO` |
| Custo zero | permitido (brinde/amostra) e participa da média |

Movimentos gravam `custo_unitario`, `custo_medio_anterior` e `custo_medio_apos` quando aplicável.

## 4. Migration `0012`

Arquivo: `src/db/migrations/0012_estoque_movimentacoes_custo.sql`

- Coluna `custo_medio` em `estoque_saldos`
- Tipos `entrada_complementar`, `saida`, `ajuste`, `inventario` em `estoque_movimentos`
- Colunas `compra_id`, `motivo`, `referencia`, custos no movimento
- `compras.chave_recebimento` / `payload_recebimento` para idempotência do recebimento
- Índices únicos de chave de recebimento e de entrada por compra+material
- Não altera `materiais` nem faz backfill

## 5. Testes

```text
npm run test:sprint2j   → 8 aprovados, 0 falhos
npm run test:sprint2f   → 9 aprovados, 0 falhos
npm run test:sprint2h   → 9 aprovados, 0 falhos
npx tsc --noEmit        → código 0
```

Não foram executados `db:bootstrap`, seed nem escrita no `app_db`.

## 6. Arquivos

- `src/db/migrations/0012_estoque_movimentacoes_custo.sql`
- `src/db/schema.ts`
- `src/lib/estoque-operacao.ts`
- `src/lib/compra-estoque.ts`
- `src/lib/estoque-operacao-tx.ts`
- `tests/estoque-sprint-2j.test.mjs`
- `tests/estoque-sprint-2f.test.mjs` (compatibilidade de leitura)
- `tests/db-bootstrap.test.mjs` (lista esperada)
- `package.json`
- `docs/SPRINT-2J-RELATORIO.md`

## 7. Pendências para o Tech Lead

1. Autorizar aplicação da `0012` só em banco novo / implantação (não no `app_db` legado, salvo decisão explícita).
2. Autorizar Sprint de integração das telas `movimentarEstoqueAction` e `receberCompraAction` a este contrato (ainda escrevem em `materiais.saldo`).
3. Confirmar que inventário permanece sempre por um contexto (sem rateio automático).
4. Confirmar exigência conjunta de `estoque.movimentar` e `compras.receber` no recebimento operacional.
