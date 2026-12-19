# CG-FISCAL-TRANSPORTE-02 — AJUSTES DE AUDITORIA (COMPLEMENTO)

**Data:** 2026-12-18  
**Tipo:** correção pontual pós-auditoria PO — **sem** nova sprint, **sem** PDV/XML/banco/SEFAZ/migrations  
**Commit HEAD do repositório Gráfica:** `5e361a46b8dcd570ddfe95c742307b1bb8a226d1`  
**Autoridade matemática origem:** `a7e41a8f7690496c5c759899fcbb09adb0d27b37`

---

## 1. Escopo permitido e arquivos tocados

Somente os três arquivos de implementação/teste da sprint 02 foram alterados neste complemento (além deste relatório):

| Arquivo | Ação neste complemento |
|---------|------------------------|
| `src/lib/fiscal-distribuicao-fxnf.ts` | **MODIFICADO** — comprometido explícito + remoção de `@ts-nocheck` |
| `src/lib/fiscal-segregar-documento.ts` | **NÃO MODIFICADO** neste complemento (permanece da entrega 02) |
| `tests/fiscal-transporte-fxnf-isolamento.test.mjs` | **MODIFICADO** — testes de auditoria do comprometido + assert anti-`@ts-nocheck` |
| `docs/CG-FISCAL-TRANSPORTE-02-AJUSTES-AUDITORIA.md` | **CRIADO** (este documento) |

**Lista completa de arquivos modificados neste complemento:**  
1. `src/lib/fiscal-distribuicao-fxnf.ts`  
2. `tests/fiscal-transporte-fxnf-isolamento.test.mjs`  
3. `docs/CG-FISCAL-TRANSPORTE-02-AJUSTES-AUDITORIA.md`  

Nenhum outro arquivo do projeto foi editado para esta auditoria.

---

## 2. Questão 1 — `comprometidoFiscal` / `comprometidoNaoFiscal`

### 2.1 Situação anterior (entrega 02)

- Pipeline: `Number(entrada.comprometidoX != null ? entrada.comprometidoX : 0)` → **default silencioso 0**.
- Ramo de excedente: `Number((…comprometido…) \|\| 0)` → **presumia ausência = zero**.
- Comentário de cabeçalho dizia “default 0”.

### 2.2 Comportamento atual (após ajuste)

| Regra | Implementação |
|-------|----------------|
| Sem default silencioso | Pipeline repassa `entrada.comprometidoFiscal` / `comprometidoNaoFiscal` **como estão** (podem permanecer ausentes). |
| Obrigatório quando necessário | Só no ramo `excedente > 0` **e** `itemFiscal` resolvido (`excedenteFiscal != null`). |
| Ausência | `COMPROMETIDO_AUSENTE` — **não** presume zero. |
| Negativo / NaN / Infinity / não finito | `COMPROMETIDO_INVALIDO`. |
| Zero explícito | Aceito (`comprometidoFiscal: 0`) — equivale a “caller declara ausência de comprometimento”. |
| Comprometido &gt; 0 no excedente | Mantém matemática origem: `EXCEDENTE_CONSUMIRIA_COMPROMETIDO`. |

Função nova (exportada para teste): `lerComprometidoExplicito`.

### 2.3 Matemática preservada

Após validação bem-sucedida, o fluxo é idêntico ao commit `a7e41a8`:

- se `comprometido > 1e-9` → bloqueio `EXCEDENTE_CONSUMIRIA_COMPROMETIDO`;
- senão → aloca excedente na natureza fiscal/não fiscal conforme `itemFiscal`.

Não há transferência de estoque; não há consulta a serviço de estoque.

### 2.4 Classificação

| Item | Status |
|------|--------|
| Remover defaults silenciosos de zero | **IMPLEMENTADO E TESTADO** |
| Obrigatório quando necessário ao cálculo | **IMPLEMENTADO E TESTADO** |
| Validar ausente/negativo/inválido/não finito | **IMPLEMENTADO E TESTADO** |
| Não presumir ausência de comprometimento | **IMPLEMENTADO E TESTADO** |
| Preservar matemática original do motor | **IMPLEMENTADO E TESTADO** |

---

## 3. Questão 2 — `// @ts-nocheck`

### 3.1 Situação anterior

O módulo `fiscal-distribuicao-fxnf.ts` desativava a verificação de tipos do arquivo inteiro.

### 3.2 Abordagem adotada (sem alterar fórmulas)

1. **Removido** `// @ts-nocheck`.
2. Mantidos contratos exportados tipados (`ItemComercialFxNf`, `EntradaDistribuicaoFxNf`, `OpcoesDistribuicaoFxNf`).
3. Introduzido escape **local** `type JsAny = any` + anotações em:
   - parâmetros das funções portadas do JS;
   - callbacks `.map` / `.reduce` / `.filter` / `.sort`;
   - união sucesso/erro após `if (!maxRes.sucesso)` (`const maxRes: JsAny = …`);
   - `Record<string, string>` no mapa de unidades.
4. `tsc --noEmit` do projeto: **exit 0**.

### 3.3 Incompatibilidades documentadas (precisas)

Com `strict: true`, tipar o motor JS **sem** escape local gera erros que **não** são bugs de fórmula, e sim de inferência:

| Código TS | Motivo | Tratamento |
|-----------|--------|------------|
| `TS7006` / `TS7031` | parâmetros/callbacks do JS sem tipos | anotar `JsAny` / `any` |
| `TS7053` | indexação `map[lower]` em objeto literal | `Record<string, string>` |
| `TS2339` | após `sucesso`, união ainda inclui ramo de erro | `const maxRes: JsAny` / `minRes: JsAny` |
| `TS7034` / `TS7005` | `itensMax = []` sem tipo | `JsAny[]` |
| `TS18048` | narrowing incompleto em `{ ok: false }` custom | união discriminada em `lerComprometidoExplicito` |

**Nenhuma fórmula foi alterada para satisfazer o compilador.**  
`JsAny` **não** é `@ts-nocheck`: o restante do arquivo e do projeto continua verificado; apenas os pontos dinâmicos da porta JS são anotados.

### 3.4 Classificação

| Item | Status |
|------|--------|
| Revisar `@ts-nocheck` | **IMPLEMENTADO E TESTADO** (removido; assert no teste estático) |
| Preservar matemática sem desligar o módulo | **IMPLEMENTADO E TESTADO** (`tsc` OK + testes) |
| Documentar incompatibilidade | **IMPLEMENTADO** (tabela acima) |

`fiscal-segregar-documento.ts` já era tipado sem `@ts-nocheck` e **não** precisou de alteração neste complemento.

---

## 4. Evidências solicitadas pelo PO

### 4.1 Conteúdo integral dos módulos / testes

Os conteúdos **integrais e autoritativos** estão nos arquivos do working tree (não duplicados aqui para evitar divergência de cópia):

| Arquivo | Linhas | SHA-256 |
|---------|--------|---------|
| `src/lib/fiscal-distribuicao-fxnf.ts` | 1370 | `B87262958DF0E86EF6735FBC43F372C0761852FE988A17BFD8035D49B3605453` |
| `src/lib/fiscal-segregar-documento.ts` | 357 | `CA174A3823AAAF5FB30FB896C2C1626D32C647B1832294BE2E6F5A7DF17BDDB7` |
| `tests/fiscal-transporte-fxnf-isolamento.test.mjs` | 693 | `1A105F35A9EBCC087A5CCCAA4492622F4A6D63E8A6C68AAD42FD7DFAF5D307C3` |

Abrir os paths acima para auditoria literal linha a linha. Trechos críticos alterados neste complemento:

#### `lerComprometidoExplicito` + ramo de excedente (extrato)

```typescript
function lerComprometidoExplicito(valor, nomeCampo) {
  if (valor === undefined || valor === null || valor === '') {
    return { ok: false, codigo: 'COMPROMETIDO_AUSENTE', mensagem: /* ... */ };
  }
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0) {
    return { ok: false, codigo: 'COMPROMETIDO_INVALIDO', mensagem: /* ... */ };
  }
  return { ok: true, valor: n };
}

// no excedente:
const lido = lerComprometidoExplicito(bruto, nomeCampo);
if (!lido.ok) return { sucesso: false, codigo: lido.codigo, /* ... */ };
const comprometido = lido.valor;
if (comprometido > 1e-9) {
  return { sucesso: false, codigo: 'EXCEDENTE_CONSUMIRIA_COMPROMETIDO', /* ... */ };
}
```

#### Pipeline (sem default 0)

```typescript
comprometidoFiscal: entrada.comprometidoFiscal,
comprometidoNaoFiscal: entrada.comprometidoNaoFiscal,
```

### 4.2 `git rev-parse HEAD`

```
5e361a46b8dcd570ddfe95c742307b1bb8a226d1
```

### 4.3 `git status --short` (arquivos desta entrega F×NF)

```
?? src/lib/fiscal-distribuicao-fxnf.ts
?? src/lib/fiscal-segregar-documento.ts
?? tests/fiscal-transporte-fxnf-isolamento.test.mjs
?? docs/CG-FISCAL-TRANSPORTE-02-RELATORIO.md
?? docs/CG-FISCAL-TRANSPORTE-02-AJUSTES-AUDITORIA.md
```

(Arquivos ainda untracked em relação ao HEAD; nenhum staged/commit neste complemento.)

### 4.4 Testes

Comando:

```bash
node --experimental-strip-types --test tests/fiscal-transporte-fxnf-isolamento.test.mjs
```

**Resultado:** `29/29 PASS` (antes 24; **+5** testes de auditoria do comprometido).

### 4.5 `tsc --noEmit`

Comando:

```bash
node ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
```

**Resultado:** exit code `0` (sem erros, incluindo os módulos F×NF **sem** `@ts-nocheck`).

### 4.6 Demonstração — ausência de transferência de estoque

Busca em ambos os módulos:

```
transferenciaNaoFiscal | prepararEntradasMotor | comprometidoMotorFxNf | TefManager
```

**Resultado:** nenhum match.

Comportamento: saldo fiscal insuficiente **sem** `permitirVendaSemEstoque` falha; com excedente, exige comprometido explícito — **não** cria saldo fiscal via transferência.

### 4.7 Demonstração — ausência de acesso ao banco

Busca:

```
drizzle-orm | better-sqlite3 | from 'pg' | from "pg"
```

**Resultado:** nenhum match.

Grep de `import` / `require` / `from ` nos dois módulos: **nenhuma dependência externa** (módulos puros).

---

## 5. Pendências / limitações

1. `JsAny` / `any` nos parâmetros internos do motor permanece como escape tipado local (documentado na §3.3) — tipagem estrutural completa de cada retorno união exigiria remodelar o JS original e foi **recusada** para não arriscar a matemática.
2. Integração PDV / XML / SEFAZ / migrations: **fora de escopo** (não iniciada).
3. Callers futuros do ramo `permitirVendaSemEstoque` **devem** passar `comprometidoFiscal` / `comprometidoNaoFiscal` explícitos (incluindo `0`).

---

## 6. Veredito deste complemento

**AJUSTES DE AUDITORIA CONCLUÍDOS — AGUARDANDO NOVA AUDITORIA DO PRODUCT OWNER**

- Defaults silenciosos de comprometido: **removidos**.  
- Validação fail-closed quando o cálculo precisa: **implementada e testada**.  
- `@ts-nocheck`: **removido**; `tsc` do projeto **aprovado**.  
- Matemática do excedente / bloqueio por comprometido &gt; 0: **preservada**.  
- Sem transferência, sem banco, sem nova sprint.
