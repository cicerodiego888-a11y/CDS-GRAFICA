# CG-PDV-06 — Consulta da sessão aberta por terminal

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-03 · CG-PDV-04 · CG-PDV-05  
**Tipo:** consulta read-only + Route Handler (sem UI)

---

## 1. Objetivo

Consultar a sessão de caixa **aberta** de um terminal na empresa da autenticação, sem abrir/fechar caixa nem gerar movimentos.

---

## 2. Escopo cumprido

| Item | Estado |
|------|--------|
| `GET /api/pdv/caixa/sessoes/aberta?terminalId=` | **PASS** |
| Auth + `pdv.visualizar` | **PASS** |
| Validação de `terminalId` | **PASS** |
| Empresa só de `sessao.empresa.id` | **PASS** |
| Filtro `status = aberta` + terminal + empresa | **PASS** |
| Dados operacionais (id, terminal, operador, status, saldo, abertoEm) | **PASS** |
| Sem aberta → HTTP 200 `{ sessao: null }` | **PASS** |
| Sem `empresaId`/`operadorId` do cliente | **PASS** |
| Reuso schema 0018 / domínio caixa / terminais | **PASS** |

---

## 3. Arquivos

| Arquivo | Ação |
|---------|------|
| `src/lib/pdv-caixa.ts` | **Aditivo:** `consultarSessaoCaixaAberta`, tipos de consulta (abertura PDV-05 inalterada em comportamento) |
| `src/lib/pdv-caixa-db.ts` | **Aditivo:** `repositorioConsultaCaixaSessaoDb()` |
| `src/app/api/pdv/caixa/sessoes/aberta/route.ts` | **Criado** — GET |
| `tests/pdv-caixa-consulta.test.mjs` | **Criado** |
| `package.json` | Script `test:pdv06` |
| `docs/CG-PDV-06-RELATORIO.md` | Este relatório |

**Não alterados no comportamento:** abertura (`abrirCaixaSessao` / `repositorioAberturaCaixaDb`), terminais PDV-04, migrations, schema, UI.

Regressão: `pnpm test:pdv05` → **9/9 PASS**.

---

## 4. Contrato HTTP

`GET /api/pdv/caixa/sessoes/aberta?terminalId={id}`

| Item | Valor |
|------|--------|
| Auth | Sessão cookie |
| Permissão | `pdv.visualizar` |
| Tenant | `sessaoAuth.empresa.id` |
| Query | `terminalId` (obrigatório) |

**200 com sessão:**
```json
{
  "sessao": {
    "id": 3,
    "terminal": { "id": 10, "codigo": "CX-01", "nome": "Caixa 1" },
    "operadorId": 9,
    "status": "aberta",
    "saldoAbertura": 50,
    "abertoEm": "…"
  }
}
```

**200 sem sessão aberta:** `{ "sessao": null }`  
**404** terminal inexistente na empresa · **422** `terminalId` inválido · **403** sem permissão · **401** sem auth

---

## 5. Testes

Comando: `pnpm test:pdv06`  
Banco oficial: **não** usado.

| Caso | Resultado |
|------|-----------|
| Sessão aberta encontrada | **PASS** |
| Nenhuma aberta → `null` | **PASS** |
| Terminal inexistente | **PASS** |
| `terminalId` inválido | **PASS** |
| Sessão de outra empresa não retornada | **PASS** |
| Sessão fechada não retornada | **PASS** |
| Permissão / empresa da sessão (rota) | **PASS** |
| Typecheck `tsc --noEmit` | **PASS** (exit 0) |
| Regressão PDV-05 | **PASS** (9/9) |

**7/7** testes da sprint.

---

## 6. Proibições respeitadas

- Sem migration / schema.  
- Sem alteração de dados históricos.  
- Sem abrir/fechar caixa ou movimentos.  
- Sem sangria, suprimento, venda, carrinho, UI.  
- Sem mudança de comportamento dos serviços aprovados PDV-04/05.  
- Sem resíduos no banco oficial.

---

## 7. Pendências

1. Fechamento / sangria / suprimento (sprints futuras).  
2. UI de status de caixa.  
3. Enriquecer `operador` com nome (opcional; hoje `operadorId`).

**Próxima sprint:** **não iniciada.**

---

## 8. Veredito

**APROVADA**

Consulta read-only da sessão aberta por terminal entregue, com isolamento por empresa e HTTP 200 + `null` quando não houver caixa aberto.
