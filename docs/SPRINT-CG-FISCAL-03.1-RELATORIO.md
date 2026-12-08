# CG-FISCAL-03.1 — Correção de tipagem do inspector A1

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-07  
**Dependência:** CG-FISCAL-03 (erro de tipagem identificado)  
**Conclusão:** APROVADA

## Causa do erro

Em `fiscal-pkcs12-inspector.ts`, o filtro das chaves PKCS#12 usava type predicate:

```ts
.filter((key): key is forge.pki.PrivateKey => Boolean(key));
```

Nas declarações de `@types/node-forge`, `pkcs12.Bag.key` é tipado como `pki.rsa.PrivateKey | undefined`.  
Já `pki.PrivateKey` é a união `rsa.PrivateKey | ed25519.Key` — um tipo **mais amplo** do que o parâmetro do filtro.

O TypeScript exige que o tipo do predicate seja atribuível ao tipo do parâmetro. Por isso:

- `TS2677` no predicate (`PrivateKey` não é atribuível a `PrivateKey | undefined` no sentido exigido pelo narrowing);
- `TS2345` na chamada a `chaveCorresponde`, em cascata, porque o array não era corretamente estreito.

Nenhum comportamento de inspeção estava incorreto em runtime; o problema era exclusivamente de tipagem.

## Correção aplicada

1. Predicate alinhado ao tipo real do bag: `forge.pki.rsa.PrivateKey`.
2. Parâmetro de `chaveCorresponde` tipado como `forge.pki.rsa.PrivateKey`, removendo o cast interno desnecessário — mesma lógica de comparação de módulo/expoente RSA.

Sem `any`. Sem mudança de fluxo PKCS#12, senha, CNPJ, titular, validade, criptografia, storage, UI ou banco.

## Arquivos alterados

- `src/lib/fiscal-pkcs12-inspector.ts`
- `docs/SPRINT-CG-FISCAL-03.1-RELATORIO.md` (este relatório)

## Testes executados

| Suite | Resultado |
|-------|-----------|
| `pnpm test:fiscal02` (inspector A1 + regressões) | **13/13 pass** |
| `pnpm test:fiscal012` | **10/10 pass** |
| `pnpm exec tsc --noEmit` | Inspector **sem erros**; permanece erro fora de escopo (abaixo) |

## Resultado do TypeScript

Erro do inspector **eliminado**.

Erro restante (fora de escopo, não alterado):

```
src/lib/produtos-graficos-cadastro.ts(132,77): error TS2339:
Property 'modalidade' does not exist on type 'RegraPreco | undefined'.
```

## Pendências

1. Corrigir tipagem em `produtos-graficos-cadastro.ts` em sprint autorizada separada.
2. CG-FISCAL-04 (emissão/comunicação SEFAZ) **não** iniciada — aguardar auditoria do Tech Lead.

## Critério de aprovação

- Tipagem do inspector corrigida  
- Comportamento preservado  
- Regressões fiscal02 / fiscal012 aprovadas  

**Resultado final: APROVADA**
