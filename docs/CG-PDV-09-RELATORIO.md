# CG-PDV-09 — Interface do catálogo e carrinho

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-03 … CG-PDV-08  
**Tipo:** UI operacional integrada às APIs existentes

---

## 1. Objetivo

Tela de PDV para selecionar terminal, ver situação do caixa, buscar catálogo elegível e montar carrinho com totais **somente** do servidor.

---

## 2. Escopo cumprido

| Funcionalidade | Estado |
|----------------|--------|
| Terminais ativos (`GET …/terminais?apenasAtivos=1`) | **PASS** |
| Seleção de terminal | **PASS** |
| Caixa aberto (`GET …/sessoes/aberta`) | **PASS** |
| Situação clara (aberto vs fechado ≠ erro de sistema) | **PASS** |
| Busca produtos (`GET …/produtos`) | **PASS** |
| Origens papelaria / gráfico / serviço | **PASS** |
| Insumos ausentes (API já filtra; UI não lista materiais) | **PASS** |
| Add / qty / remover + `POST …/carrinho/calcular` | **PASS** |
| Totais só com cálculo confiável do servidor | **PASS** |
| Serviço sem saldo; mercadoria com saldo informativo | **PASS** |
| Sem abrir/fechar caixa / venda / NFC-e / TEF | **PASS** |

**Impedimento:** nenhum — APIs 04–08 suficientes.

---

## 3. Arquivos

| Arquivo | Ação |
|---------|------|
| `src/app/(app)/pdv/page.tsx` | **Criado** — `exigirPermissao("pdv.visualizar")` |
| `src/components/pdv-operacao.tsx` | **Criado** — UI cliente |
| `src/components/sidebar.tsx` | **Menu** + item `/pdv` |
| `tests/pdv-ui.test.mjs` | **Criado** |
| `package.json` | Script `test:pdv09` |
| `docs/CG-PDV-09-RELATORIO.md` | Este relatório |

**Não alterados:** serviços/APIs CG-PDV-04 … 08, schema, migrations.

---

## 4. Comportamento de cálculo

1. Estado local do carrinho: apenas `{ produtoId, quantidade }`.  
2. A cada mudança → `POST /api/pdv/carrinho/calcular` com esses campos.  
3. Totais anteriores são invalidados (`resultado = null`) até nova resposta OK.  
4. Enquanto pendente/erro: mostra “Valores pendentes…” / mensagem de falha — **não** apresenta total antigo como atual.  
5. Preço da listagem do catálogo é só referência visual; subtotais/total vêm do servidor.

---

## 5. Testes

`pnpm test:pdv09` → **4/4 PASS**  
Regressão `pnpm test:pdv08` → **13/13 PASS**  
`tsc --noEmit` → **PASS** (exit 0)

| Caso | Resultado |
|------|-----------|
| Página + permissão | **PASS** |
| Menu PDV | **PASS** |
| Integração APIs (terminais/caixa/produtos/carrinho) | **PASS** |
| Sem POST abertura de caixa / sem venda / sem localStorage | **PASS** |

---

## 6. Proibições respeitadas

Sem migration/schema; sem alteração de APIs aprovadas; sem venda/recebimento/movimento; sem abrir/fechar caixa na UI; sem estoque write; sem desconto/tributação; sem NFC-e/TEF; sem dados simulados; carrinho não persistido como venda.

---

## 7. Pendências

1. Finalização de venda / pagamento.  
2. Abertura de caixa pela UI (outra sprint).  
3. Cadastro de terminais pela UI (hoje via API/gestão).

**Próxima sprint:** **não iniciada.**

---

## 8. Veredito

**APROVADA**

Interface PDV integrada às APIs existentes, com autoridade de preço/total no servidor e distinção clara entre caixa fechado e erro de sistema.
