# CG-PDV-08 — Motor de carrinho e cálculo comercial

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-03 … CG-PDV-07B  
**Tipo:** cálculo comercial read-only (sem persistir venda / estoque)

---

## 1. Objetivo

Calcular subtotais e total do carrinho no servidor, revalidando produtos no banco e sem confiar em preço/totais do cliente.

---

## 2. Escopo cumprido

| Item | Estado |
|------|--------|
| `POST /api/pdv/carrinho/calcular` | **PASS** |
| Auth + `pdv.visualizar` + empresa da sessão | **PASS** |
| Body só `produtoId` + `quantidade` (resto ignorado) | **PASS** |
| Rebusca no banco + revalidação ativo/vendável/classificação | **PASS** |
| Preço = `itens.preco_venda` (3 origens) | **PASS** |
| Centavos + qty `numeric(14,4)`; sem float monetário | **PASS** |
| `origemCatalogo` por item | **PASS** |
| Saldo gerencial só físico/papelaria; serviço `null` | **PASS** |
| Sem bloqueio por saldo insuficiente | **PASS** |
| Sem escrita / baixa / reserva | **PASS** |

**Impedimento:** nenhum (preço e qty com fontes/regras existentes).

---

## 3. Classificação no carrinho

| Origem | Critério | Estoque nesta sprint |
|--------|----------|----------------------|
| `produto_comercial` | `produto_revenda = true` | Lê `estoque_gerencial_saldos` (informativo) |
| `produto_grafico` | físico (não serviço) | Idem |
| `servico_grafico` | `ehTipoServicoGrafico` | `saldoGerencial: null` |
| Insumo (`materiais`) | fora de `itens` | Rejeitado como ausente |

---

## 4. Arquivos

| Arquivo | Papel |
|---------|--------|
| `src/lib/pdv-carrinho.ts` | Domínio: parse qty, centavos, cálculo, erros |
| `src/lib/pdv-carrinho-db.ts` | Adapter read-only `itens` + saldo gerencial |
| `src/app/api/pdv/carrinho/calcular/route.ts` | POST |
| `tests/pdv-carrinho.test.mjs` | Suite |
| `package.json` | `test:pdv08` |
| `docs/CG-PDV-08-RELATORIO.md` | Este relatório |

**Reutilizado (sem alterar comportamento):** `classificarItemParaPdv` / `itemElegivelPdv` (07B), `formatarCentavos` (pagamentos).

---

## 5. Contrato HTTP

`POST /api/pdv/carrinho/calcular`

```json
{ "itens": [{ "produtoId": 1, "quantidade": 2 }] }
```

Campos de preço/desconto/total/descrição/`empresaId` no body: **ignorados**.

**200:**
```json
{
  "dados": {
    "itens": [{
      "produtoId": 1,
      "codigo": "PAP-1",
      "descricao": "…",
      "unidade": "un",
      "quantidade": "2",
      "precoUnitario": "2.50",
      "subtotal": "5.00",
      "origemCatalogo": "produto_comercial",
      "saldoGerencial": "40.0000"
    }],
    "total": "5.00"
  }
}
```

---

## 6. Testes

`pnpm test:pdv08` → **13/13 PASS**  
Regressão `pnpm test:pdv07b` → **14/14 PASS**  
`tsc --noEmit` → **PASS** (exit 0)

| Caso | Resultado |
|------|-----------|
| Papelaria / gráfica / serviço | **PASS** |
| Insumo / inexistente | **PASS** |
| Inativo / não vendável | **PASS** |
| Serviço sem saldo / sem regra estoque | **PASS** |
| Manipulação de preço no body | **PASS** |
| Qty inválida / carrinho vazio | **PASS** |
| Empresa da sessão / permissão rota | **PASS** |
| Subtotais + total + arredondamento | **PASS** |
| Adapter sem insert/update | **PASS** |

---

## 7. Proibições respeitadas

Sem migration/schema; sem venda/recebimento/caixa; sem baixa/reserva; sem desconto/tributação; sem UI/NFC-e/TEF; serviços PDV-04…07B não alterados.

---

## 8. Pendências

1. Finalização comercial (validar saldo obrigatório).  
2. Persistência de venda / movimentos.  
3. UI do carrinho.

**Próxima sprint:** **não iniciada.**

---

## 9. Veredito

**APROVADA**

Motor de cálculo do carrinho entregue com preço servidor, três origens elegíveis, precisão em centavos e sem efeito colateral em estoque.
