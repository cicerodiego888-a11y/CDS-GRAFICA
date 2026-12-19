# CG-FISCAL-TRANSPORTE-02 — NÚCLEO F×NF (TRANSPORTE FIEL SEM TRANSFERÊNCIA)

**Data:** 2026-12-18  
**Tipo:** implementação de módulos TypeScript puros + testes unitários offline  
**Origem oficial:** `cicerodiego888-a11y/CDS-SISTEMAS---PREPARA-O-IBS---CBS`  
**Commit imutável:** `a7e41a8f7690496c5c759899fcbb09adb0d27b37`  
**Destino:** CDS Gráfica (`E:\PROJETOS CDS\CDS-GRAFICA`)

**Método:** `git show a7e41a8:<arquivo>` na cópia local da origem; porta TypeScript sem dependências de transferência/TEF/banco.

**Legenda de requisito**

| Status | Significado |
|--------|-------------|
| **IMPLEMENTADO E TESTADO** | Código entregue e coberto por teste nesta sprint |
| **IMPLEMENTADO, MAS NÃO TESTADO** | Código entregue sem prova automatizada dedicada |
| **NÃO IMPLEMENTADO** | Fora do escopo ou não entregue |
| **BLOQUEADO POR DEPENDÊNCIA** | Impedido por dependência não autorizada |

---

## 1. Arquivos criados

| Arquivo | Papel |
|---------|--------|
| `src/lib/fiscal-distribuicao-fxnf.ts` | Motor F×NF + valor fiscal líquido (puro) |
| `src/lib/fiscal-segregar-documento.ts` | Segregação fail-closed + asserts de isolamento |
| `tests/fiscal-transporte-fxnf-isolamento.test.mjs` | Cenários A–H + negativos + evidências estáticas |
| `docs/CG-FISCAL-TRANSPORTE-02-RELATORIO.md` | Este relatório |

**Arquivos existentes:** nenhum modificado (schema, PDV, XML, migrations, package.json intactos).

---

## 2. Funções transportadas

### 2.1 `fiscal-distribuicao-fxnf.ts`

Fonte: `backend/services/distribuidorEstoqueVenda.js` + `backend/services/vendas/valorFiscalLiquido.js`

| Função | Origem |
|--------|--------|
| `parseVendaFiscalFlag`, `round2`, `isFormaDinheiroFisico` | distribuidor |
| `obterFaixaQuantidadeFiscal`, `distribuirQuantidadeVenda` | distribuidor |
| `distribuirItemVenda`, `distribuirItemVendaMinimoFiscal` | distribuidor |
| `calcularValoresFiscaisItem`, `partilharValorLinha` (interno) | distribuidor |
| `somarPagamentosNaoDinheiro`, `calcularValorFiscalEfetivo` | distribuidor |
| `ajustarItensParaValorFiscalEfetivo` | distribuidor |
| `itemPermiteQuantidadeFracionada`, `itemTemQuantidadeFiscalInvalida` | distribuidor |
| `corrigirIntegridadeQuantidadesFiscais` | distribuidor |
| `distribuirItensVendaComValorFiscalEfetivo` | pipeline oficial |
| `ratearAjusteComercialFxNF`, `calcularValorFiscalLiquido` | valorFiscalLiquido |
| `aplicarValorFiscalLiquidoNosItens`, `calcularValorFiscalMaximoLiquido` | valorFiscalLiquido |
| `round2Liquido` | variante EPSILON do líquido (coexiste com `round2` do distribuidor) |

**Contrato de entrada explícito (interfaces):** `ItemComercialFxNf`, `EntradaDistribuicaoFxNf`, `OpcoesDistribuicaoFxNf` — quantidade/valor comercial, saldos F/NF, comprometidos F/NF, classificação via `itemFiscal`/`produto.item_fiscal`.

### 2.2 `fiscal-segregar-documento.ts`

Fonte: `backend/services/fiscal/segregarItensFiscaisDocumento.js`

| Função | Origem |
|--------|--------|
| `itemPossuiParcelaFiscalMotor` | origem |
| `catalogoProdutoNaoFiscal` | origem + endurecimento Gráfica |
| `itemExclusivamenteNaoFiscal`, `itemEntraNaDocumentoFiscal` / `Nfce` / `Nfe` | origem |
| `somarValorFiscalItens`, `segregarItensParaDocumentoFiscal` | origem |
| `assertConjuntoFiscalIsolado` | origem + bloqueio por catálogo ausente |
| `aplicarDistribuicaoNosItensComerciais` | origem |
| `resolverParcelasMotorItemPersistencia` | origem (anti-promoção) |
| `assertPersistenciaItensAlinhadaAoCabecalho` | origem |
| `ErroIsolamentoFiscal` / `criarErroIsolamento` | códigos equivalentes |

Códigos preservados: `ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL`, `FISCAL_ITENS_DIVERGEM_CABECALHO`, `ITENS_SEM_PARCELA_MOTOR`.

---

## 3. Diferenças em relação à origem

| Tema | Tratamento |
|------|------------|
| `comprometidoMotorFxNf` / `EstoqueDisponivelService` | **Isolado.** Entrada explícita `comprometidoFiscal` / `comprometidoNaoFiscal` (default `0`). Sem consulta a estoque real. |
| Transferência NF→F | **Não transportada** (proibida). Motor consome só saldos informados. |
| Classificação de catálogo | **Mais estrita:** ausente/inválida = veto (origem só vetava `produto_item_fiscal === 0`). Campo preferido: `catalogoItemFiscalAutorizado`. |
| Builders XML / TEF / SQLite | **Fora do escopo** — testes A–H/H sem `buildNfceXml`. |
| `round2` | Duas variantes fiéis: distribuidor sem EPSILON; líquido com `Number.EPSILON` (`round2Liquido`). |
| Tipagem | Interfaces exportadas; corpo do motor com `// @ts-nocheck` para preservar matemática JS original. |

Nenhuma incompatibilidade matemática comprovada exigiu alterar a fórmula da origem.

---

## 4. Classificação dos requisitos

| Requisito | Status |
|-----------|--------|
| A. Distribuição quantidade F×NF | **IMPLEMENTADO E TESTADO** |
| B. Distribuição valor F×NF | **IMPLEMENTADO E TESTADO** |
| C. Descontos/acréscimos (líquido) | **IMPLEMENTADO E TESTADO** |
| D. Segregação itens F / NF | **IMPLEMENTADO E TESTADO** |
| E. Consistência parcelas × total | **IMPLEMENTADO E TESTADO** |
| F. Bloqueio fail-closed | **IMPLEMENTADO E TESTADO** |
| G. Proibição promoção comercial→fiscal | **IMPLEMENTADO E TESTADO** |
| Classificação catálogo obrigatória | **IMPLEMENTADO E TESTADO** |
| Sem transferência | **IMPLEMENTADO E TESTADO** (evidência estática + comportamento saldo insuficiente) |
| Sem acesso a banco | **IMPLEMENTADO E TESTADO** (módulos sem imports DB; evidência estática) |
| Sem fallback `??` comercial | **IMPLEMENTADO E TESTADO** |
| Integração PDV / XML / SEFAZ / migrations | **NÃO IMPLEMENTADO** (proibido nesta sprint) |
| Transferência substituta | **NÃO IMPLEMENTADO** (proibido) |

---

## 5. Testes executados e resultados

Comando:

```bash
node --experimental-strip-types --test tests/fiscal-transporte-fxnf-isolamento.test.mjs
```

**Resultado:** 24/24 pass (0 fail).

| Suite | Resultado |
|-------|-----------|
| Evidências estáticas (sem transferência/TEF/SQLite; sem fallback `??`) | PASS |
| A — exclusivamente fiscal | PASS |
| B — exclusivamente não fiscal | PASS |
| C — mista referência 1,00 + 1,99 | PASS |
| D — múltiplos F e NF | PASS |
| E — injeção NF no conjunto fiscal | PASS |
| F — divergência cabeçalho + veto catálogo `=0` | PASS |
| G — conferência totais fiscais + comercial | PASS |
| H — ausência de dados NF no conjunto fiscal | PASS |
| Anti-promoção / persistência alinhada | PASS |
| Negativos segregação (campo ausente, catálogo ausente, soma diverge) | PASS |
| Negativos motor (qtd negativa, clamp valor≤0, arredondamento, parcelas, saldo F insuficiente, estoque insuficiente, desconto) | PASS |

Typecheck do projeto:

```bash
node ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
```

**Resultado:** exit 0 (sem erros).

Regressões de arquivos existentes: **não aplicáveis a alterações** — nenhum arquivo pré-existente foi modificado. Suite PDV/XML não foi reexecutada por escopo (somente módulos novos isolados).

---

## 6. Evidências de ausência de transferência

- Nenhum `import`/`require` de `transferenciaNaoFiscalParaFiscalPdv`, `pdvTransferenciaNaoFiscalFiscalConfig`, `prepararEntradasMotorComTransferenciaPdv`.
- Teste estático falha se essas strings entrarem nos módulos.
- Cenário “saldo fiscal insuficiente”: `quantidadeFiscalMax = saldoFiscal`; resto vai para NF **sem** inventar saldo fiscal.

## 7. Evidências de ausência de acesso ao banco

- Módulos sem `drizzle-orm`, `pg`, SQLite, repositórios ou queries.
- Funções puras: todos os saldos/comprometidos/classificações entram por parâmetro.
- Teste estático cobre strings de banimento de persistência.

---

## 8. Pendências

1. Integração com finalização PDV / persistência de parcelas (sprint futura, com aprovação PO).
2. Adaptação dos builders NFC-e/NF-e para consumir apenas parcelas Motor (sem promoção).
3. Decisão de produto: mapeamento explícito estoque fiscal/gerencial da Gráfica → `saldoFiscal`/`saldoNaoFiscal` (sem presunção automática).
4. Script npm dedicado (`test:fxnf`) **não** criado (proibido alterar `package.json` nesta sprint).

## 9. Limitações

- Catálogo obrigatório é **mais rigoroso** que a origem: testes/callers devem passar `catalogoItemFiscalAutorizado` (ou `produto_item_fiscal`/`catalogo_item_fiscal`).
- Cenários G/H da origem que dependiam de `buildNfceXml` foram reescritos para asserts de conjunto/total (XML fora do escopo).
- `partilharValorLinha` da origem clampa valor de linha a ≥0; valores comerciais negativos não preservam sinal no partilhamento (fidelidade à origem).
- Comprometido da origem via serviço de estoque foi substituído por parâmetros explícitos (equivalente funcional com default 0).

---

## 10. Recomendação para a próxima sprint

**CG-FISCAL-TRANSPORTE-03 (proposta):** contrato de entrada oficial Gráfica → motor F×NF **sem** transferência:

- Montar `EntradaDistribuicaoFxNf[]` a partir de saldos fiscais/gerenciais **já existentes**, com classificação de catálogo explícita.
- Persistir `quantidade_fiscal` / `valor_fiscal` / NF nas linhas **somente** após o motor (anti-promoção).
- Ainda **sem** SEFAZ, TEF, migrations de schema fiscal amplo, ou alteração do fluxo comercial PDV-11 aprovado — salvo aprovação explícita do PO para o mínimo necessário de colunas.

---

## 11. Veredito desta sprint

**NÚCLEO F×NF ENTREGUE — AGUARDANDO AUDITORIA DO PRODUCT OWNER**

1. Matemática fiel à origem (commit `a7e41a8`), com isolamento documentado da dependência de comprometido/transferência.  
2. Testes A–H + negativos: **24/24 PASS**.  
3. Sem caminho de transferência; sem banco; sem fallback comercial→fiscal.  
4. TypeScript do projeto: **aprovado** (`tsc --noEmit`).  
5. PDV / XML / SEFAZ / migrations: **não iniciados**.

**Próxima sprint:** **não iniciada.**
