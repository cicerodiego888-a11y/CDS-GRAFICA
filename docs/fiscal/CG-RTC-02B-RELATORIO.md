# CG-RTC-02B — CADASTRO DA CLASSIFICAÇÃO IBS/CBS

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Escopo:** classificação IBS/CBS opcional nos cadastros existentes de produtos  
**Status:** implementação concluída; migration proposta e **não** aplicada no banco oficial; aguardando auditoria do PO

Não foram adicionadas alíquotas, reduções nem Imposto Seletivo. O cálculo RTC, o PDV, F×NF, snapshots, XML e a comunicação SEFAZ não foram alterados. `materiais` e o cadastro de insumos permaneceram fora desta sprint. CG-RTC-03 não foi iniciada.

A classificação gravada no produto não autoriza emissão NF-e/NFC-e nem cálculo tributário.

---

## 1. Arquivos alterados ou criados

| Arquivo | Ação |
|---------|------|
| `src/db/schema.ts` | Alterado: `cstIbsCbs` e `cClassTrib` em `itens`, nulos e sem default |
| `src/db/migrations/0020_classificacao_ibs_cbs_itens.sql` | Criado |
| `src/lib/classificacao-rtc-cadastro.ts` | Criado: validação isolada do par RTC |
| `src/lib/produtos-comerciais-cadastro.ts` | Alterado |
| `src/lib/produtos-graficos-cadastro.ts` | Alterado |
| `src/app/(app)/itens/actions.ts` | Alterado |
| `src/app/(app)/itens/form.tsx` | Alterado |
| `src/app/(app)/produtos-comerciais/actions.ts` | Alterado |
| `src/app/(app)/produtos-comerciais/form.tsx` | Alterado |
| `src/app/(app)/produtos-servicos-graficos/actions.ts` | Alterado |
| `src/app/(app)/produtos-servicos-graficos/form.tsx` | Alterado |
| `tests/fiscal/rtc/classificacao-rtc-cadastro.test.mjs` | Criado |
| `docs/fiscal/CG-RTC-02B-RELATORIO.md` | Criado |

`src/lib/catalogo-produtos.ts` não precisou de alteração: o tipo de insert passa a incluir as colunas novas a partir do schema.

Não houve novo menu, tela ou cadastro. Os campos entram nas seções fiscais já existentes.

---

## 2. Migration proposta

Arquivo: `src/db/migrations/0020_classificacao_ibs_cbs_itens.sql`

```sql
ALTER TABLE itens
  ADD COLUMN IF NOT EXISTS cst_ibs_cbs text,
  ADD COLUMN IF NOT EXISTS c_class_trib text;
```

A migration:

- adiciona somente essas duas colunas em `itens`;
- não define default;
- não faz backfill;
- não altera dados existentes;
- não altera `materiais`.

A migration **não** foi aplicada no banco oficial `cds_Grafica`.

---

## 3. Contrato aplicado

Os dois campos são opcionais. Vazios, gravam `null`. Informados, precisam vir juntos.

| Regra | Comportamento |
|-------|----------------|
| Os dois vazios | Aceito. Produto continua cadastrável |
| Só CST IBS/CBS ou só `cClassTrib` | Recusado com `PAR_INCOMPLETO` |
| CST IBS/CBS | Exatamente 3 dígitos |
| `cClassTrib` | Exatamente 6 dígitos |
| Par informado | Validado por `validarCstCClassTrib` no catálogo v1.71 |
| NCM, CST ICMS, CSOSN | Não geram nem completam o par RTC |
| Serviço | O par informado é preservado. A natureza de serviço continua zerando só a classificação legada de mercadoria |
| Emissão e cálculo | Não são disparados pelo cadastro |

O módulo `src/lib/classificacao-rtc-cadastro.ts` encapsula o validador aprovado e devolve os códigos `PAR_INCOMPLETO`, `ENTRADA_INVALIDA`, `CST_INEXISTENTE`, `CCLASSTRIB_INEXISTENTE` e `PAR_INCOMPATIVEL`.

---

## 4. Integração nos cadastros existentes

| Cadastro | Persistência | Tela |
|----------|--------------|------|
| Legado `/itens` | `salvarItemAction` lê e grava o par, inclusive quando a natureza é serviço | Campos `CST IBS/CBS` e `cClassTrib` na seção de tributação |
| Comercial | `montarDadosProdutoComercial` e a action gravam e reabrem o par | Mesmos campos na identificação fiscal |
| Gráfico | `montarDadosProdutoGrafico` e a action gravam e reabrem o par, também no serviço | Campos visíveis para produto e para serviço |

A classificação legada de NCM, CFOP, CST, CSOSN, origem, CEST e alíquotas ICMS/PIS/COFINS permanece com as regras anteriores.

---

## 5. Testes executados e resultados

Comando:

```text
node --experimental-strip-types --test tests/fiscal/rtc/classificacao-rtc-cadastro.test.mjs tests/produtos-comerciais-cadastro.test.mjs tests/produtos-graficos-cadastro.test.mjs tests/classificacao-fiscal-cadastro.test.mjs tests/insumos-cadastro.test.mjs tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs tests/fiscal/rtc/carregamento-catalogo.test.mjs tests/fiscal/rtc/calcular-tributos-rtc.test.mjs
```

Resultado final: **81 passed, 0 failed, 0 skipped, 0 cancelled**. Duração observada: `948.2462ms`.

| Arquivo | Casos | Resultado |
|---------|-------|-----------|
| `tests/fiscal/rtc/classificacao-rtc-cadastro.test.mjs` | 10 | PASS |
| `tests/produtos-comerciais-cadastro.test.mjs` | 7 | PASS |
| `tests/produtos-graficos-cadastro.test.mjs` | 7 | PASS |
| `tests/classificacao-fiscal-cadastro.test.mjs` | 5 | PASS |
| `tests/insumos-cadastro.test.mjs` | 8 | PASS |
| `tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs` | 10 | PASS |
| `tests/fiscal/rtc/carregamento-catalogo.test.mjs` | 4 | PASS |
| `tests/fiscal/rtc/calcular-tributos-rtc.test.mjs` | 30 | PASS |

A primeira execução teve 80 PASS e 1 FAIL no teste da migration, porque o comentário do SQL contém a palavra `default`. O DDL em si não tem `DEFAULT`. O teste passou a conferir só as linhas de DDL. A segunda execução ficou 81 PASS.

Aceite coberto pelos testes novos:

- produto comercial e gráfico gravam e recuperam o par;
- cadastro legado, comercial e gráfico leem e reabrem os campos nas actions e formulários;
- os dois campos vazios são aceitos;
- CST isolado ou `cClassTrib` isolado é recusado;
- par inválido ou incompatível é recusado pelo catálogo;
- classificação legada permanece intacta;
- produto sem RTC continua cadastrável;
- serviço gráfico preserva o par RTC informado;
- insumos continuam com a classificação legada, sem campos RTC.

Typecheck: `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` — **PASS**.

As telas de cadastro não foram exercidas no navegador contra o banco oficial, porque a migration não foi aplicada e o schema da aplicação já referencia as colunas novas.

O Node emitiu o aviso já conhecido do projeto (`MODULE_TYPELESS_PACKAGE_JSON`). Não é falha de teste.

---

## 6. Encerramento

Os cadastros existentes de produto passaram a armazenar a classificação IBS/CBS opcional, com validação pelo catálogo v1.71. A migration `0020` está proposta e não foi aplicada no banco oficial.

Aguardando auditoria do PO. CG-RTC-03 não foi iniciada.
