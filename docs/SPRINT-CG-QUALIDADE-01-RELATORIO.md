# CG-QUALIDADE-01 — Correção pontual de tipagem do cadastro de produtos

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-07  
**Conclusão:** APROVADA

## Causa

Na linha 132, o cast usava:

```ts
modalidade as DadosItemCatalogo["regraPreco"]["modalidade"]
```

`DadosItemCatalogo` deriva de `itens.$inferInsert`. Como `regra_preco` tem default no schema Drizzle, `regraPreco` no insert é opcional (`RegraPreco | undefined`). Indexar `["modalidade"]` sobre esse tipo gera `TS2339`.

Em runtime a regra já existia: modalidade inválida/ausente cai em `"unidade"`. O problema era só de tipagem — o `Set.has` não estreitava `string` para `ModalidadePreco`.

## Correção

- Type guard `ehModalidadePreco` sobre a lista canônica de `ModalidadePreco`.
- `modalidade` tipada como `ModalidadePreco` após validação (fallback `"unidade"` inalterado).
- `regraPreco: { modalidade, precoBase: precoVenda }` sem cast frágil.

Sem `any`. Sem mudança de regra comercial, banco, UI ou módulos fiscais.

## Arquivos alterados

- `src/lib/produtos-graficos-cadastro.ts`
- `docs/SPRINT-CG-QUALIDADE-01-RELATORIO.md`

## Testes

| Comando | Resultado |
|---------|-----------|
| `pnpm test:sprint4-graficos` | **11/11 pass** |
| `pnpm exec tsc --noEmit` | **exit 0** (sem erros) |

## Pendências

Nenhum erro TypeScript restante registrado nesta execução.  
CG-FISCAL-04 **não** iniciada — aguardar auditoria do Tech Lead.

**Resultado final: APROVADA**
