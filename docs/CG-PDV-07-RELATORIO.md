# CG-PDV-07 — Consulta de produtos comerciais no PDV

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-03 … CG-PDV-06  
**Tipo:** consulta read-only + Route Handler (sem UI)

---

## 1. Objetivo

Expor produtos elegíveis à seleção no PDV, com classificação segura do modelo atual e sem inventar campos/catálogos.

---

## 2. Classificação real (modelo inspecionado)

| Tipo (regra PO) | Fonte no modelo | Entra no PDV? |
|-----------------|-----------------|---------------|
| **1. Insumos** | Tabela `materiais` (grupo gerencial `insumo`) | **Não** — consulta não lê `materiais` |
| **2. Produtos da gráfica** | `itens` com `produto_revenda = false` e tipo **≠** `servico` / `servico_impressao` | **Sim** (`origemCatalogo: produto_grafico`) |
| **3. Produtos da papelaria** | `itens` com `produto_revenda = true` | **Sim** (`origemCatalogo: produto_comercial`) |
| Serviço gráfico | `itens.tipo` ∈ {`servico`, `servico_impressao`} (`ehTipoServicoGrafico`) | **Não** |

Filtros adicionais de “vendável”: `ativo = true` e `permite_venda_direta = true`.

**Fontes confiáveis usadas**

| Dado | Coluna / ledger |
|------|-----------------|
| Preço | `itens.preco_venda` |
| Código | `itens.codigo` |
| GTIN/EAN | `itens.codigo_barras` (não existe `gtin` em `itens`) |
| Unidade | `itens.unidade_comercial` |
| Saldo | `estoque_gerencial_saldos.saldo` (grupo `produto_comercial` ou `produto_grafico`) — `null` se não houver registro |

**Não usados:** `materiais.saldo`, `itens.saldo_estoque` (legado), qualquer saldo fiscal.

Impedimento de schema: **nenhum** para preço/código/GTIN via `codigo_barras`/disponibilidade elegível.

---

## 3. Escopo cumprido

| Item | Estado |
|------|--------|
| `GET /api/pdv/produtos` | **PASS** |
| Busca descrição / código / GTIN (`codigo_barras`) | **PASS** |
| Paginação limitada (máx. 50) | **PASS** |
| Só ativos/vendáveis elegíveis | **PASS** |
| Retorno id, descrição, código/GTIN, unidade, preço | **PASS** |
| Saldo gerencial opcional | **PASS** |
| Sem saldo fiscal | **PASS** |
| Empresa da sessão + `pdv.visualizar` | **PASS** |
| Sem duplicar cadastro | **PASS** |

---

## 4. Arquivos

| Arquivo | Papel |
|---------|--------|
| `src/lib/pdv-produtos.ts` | Domínio: classificação, mapeamento, paginação, listagem |
| `src/lib/pdv-produtos-db.ts` | Adapter Drizzle read-only (`itens` + subquery gerencial) |
| `src/app/api/pdv/produtos/route.ts` | GET |
| `tests/pdv-produtos.test.mjs` | Suite da sprint |
| `package.json` | Script `test:pdv07` |
| `docs/CG-PDV-07-RELATORIO.md` | Este relatório |

**Reutilizado:** `ehTipoServicoGrafico` (`produtos-graficos-cadastro.ts`), schema `itens` / `estoque_gerencial_saldos`.

**Não alterados:** cadastro de produtos, migrations, estoque, UI, venda.

---

## 5. Contrato HTTP

`GET /api/pdv/produtos?q=&pagina=1&limite=20`

| Item | Valor |
|------|--------|
| Auth | Sessão cookie |
| Permissão | `pdv.visualizar` |
| Tenant | `sessao.empresa.id` |
| `q` | Busca em nome, descrição, código, `codigo_barras` (até 80 chars) |
| `limite` | 1…50 (padrão 20) |

**200:**
```json
{
  "dados": [
    {
      "id": 1,
      "descricao": "…",
      "codigo": "PAP-001",
      "gtin": "789…",
      "unidade": "un",
      "precoVenda": 2.5,
      "origemCatalogo": "produto_comercial",
      "saldoGerencial": 40
    }
  ],
  "pagina": 1,
  "limite": 20,
  "total": 1
}
```

---

## 6. Testes

Comando: `pnpm test:pdv07`  
Banco oficial: **não** usado.

| Caso | Resultado |
|------|-----------|
| Classificação papelaria / gráfica / serviço | **PASS** |
| Insumos fora (só `itens`) | **PASS** |
| Busca por descrição | **PASS** |
| Busca por código/GTIN | **PASS** |
| Ativo disponível / inativo oculto | **PASS** |
| Gráfica + papelaria sim; serviço não | **PASS** |
| Paginação e limite máximo | **PASS** |
| Empresa da sessão | **PASS** |
| Permissão na rota | **PASS** |
| Typecheck `tsc --noEmit` | **PASS** (exit 0) |

**12/12** testes.

---

## 7. Proibições respeitadas

- Somente consulta (sem escrita).  
- Sem migration / schema / alteração de cadastro.  
- Sem alterar estoque fiscal ou gerencial.  
- Sem carrinho, venda, recebimento, UI, NFC-e, TEF.  
- Sem inventar campos; GTIN = `codigo_barras`.

---

## 8. Pendências

1. Carrinho / finalização de venda (sprints futuras).  
2. UI de busca PDV.  
3. Nota: PDV-02 citava gráfico físico fora do v1; a **regra obrigatória desta sprint** inclui produtos gráficos físicos e exclui só serviços — aplicada conforme o modelo.

**Próxima sprint:** **não iniciada.**

---

## 9. Veredito

**APROVADA**

Consulta PDV entregue com classificação segura (papelaria + gráfica física; insumos e serviços fora), preço/`codigo_barras`/saldo gerencial a partir de fontes existentes.
