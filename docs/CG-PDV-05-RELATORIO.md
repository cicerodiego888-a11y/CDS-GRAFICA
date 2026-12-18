# CG-PDV-05 — Serviço de abertura de caixa

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-03 (0018) · CG-PDV-04 (terminais APROVADO)  
**Tipo:** serviço de domínio + Route Handler (sem UI)

---

## 1. Objetivo

Abrir sessão de caixa com movimento inicial de `abertura` de forma **atômica**, reutilizando `exigirPdvTerminalAtivo` e o schema da migration 0018.

---

## 2. Escopo cumprido

| Item | Estado |
|------|--------|
| Serviço de domínio + adapter DB | **PASS** |
| `POST /api/pdv/caixa/sessoes` | **PASS** |
| Body: `terminalId`, `valorAbertura` | **PASS** |
| Empresa/operador só da sessão autenticada | **PASS** |
| Permissão `caixa.abrir` | **PASS** |
| `exigirPdvTerminalAtivo` | **PASS** |
| `valorAbertura` numérico ≥ 0 | **PASS** |
| Sessão + movimento na mesma transação | **PASS** (`db.transaction`) |
| Unique parcial 1 aberta / terminal → HTTP 409 | **PASS** |
| Sem criação automática de terminal | **PASS** |
| Schema 0018 suficiente (sem migration) | **PASS** |

---

## 3. Arquivos

| Arquivo | Papel |
|---------|--------|
| `src/lib/pdv-caixa.ts` | Domínio: validação, `abrirCaixaSessao`, erros/HTTP |
| `src/lib/pdv-caixa-db.ts` | Adapter: TX PostgreSQL sessão + movimento; mapeia 23505 → conflito |
| `src/app/api/pdv/caixa/sessoes/route.ts` | `POST` abertura |
| `tests/pdv-caixa-abertura.test.mjs` | Suite da sprint (memória; sem resíduos no oficial) |
| `package.json` | Script `test:pdv05` |
| `docs/CG-PDV-05-RELATORIO.md` | Este relatório |

**Reutilizado:** `src/lib/pdv-terminais.ts` (`exigirPdvTerminalAtivo`), `src/lib/pdv-terminais-db.ts`.

**Não alterados:** migrations, schema, dados históricos, UI, fechamento/sangria/suprimento, venda, TEF, NFC-e.

---

## 4. Contrato HTTP

`POST /api/pdv/caixa/sessoes`

| Campo | Origem |
|-------|--------|
| `terminalId` | Body |
| `valorAbertura` | Body |
| `empresaId` | **Sessão** (`sessao.empresa.id`) — body ignorado |
| `operadorId` | **Sessão** (`sessao.usuario.id`) — body ignorado |

**Auth:** cookie sessão + `caixa.abrir` (403 se ausente; 401 sem sessão).

**Sucesso 201:**
```json
{
  "dados": {
    "sessao": { "id", "empresaId", "terminalId", "operadorId", "status": "aberta", "saldoAbertura", "abertoEm" },
    "movimento": { "id", "tipo": "abertura", "valor", "caixaSessaoId", "usuarioId", "descricao", ... }
  }
}
```

| Código domínio | HTTP |
|----------------|------|
| `TERMINAL_AUSENTE` | 404 |
| `TERMINAL_INATIVO` / `SESSAO_JA_ABERTA` | 409 |
| `VALOR_*` / ids inválidos | 422 |

---

## 5. Atomicidade

1. `BEGIN` (Drizzle `db.transaction`).  
2. `INSERT pdv_caixa_sessoes` (`status='aberta'`, `saldo_abertura`, `terminal_id`, `operador_id`, `empresa_id`).  
3. `INSERT movimentos_caixa` (`tipo='abertura'`, `caixa_sessao_id`, `valor=saldo_abertura`, `usuario_id=operador`).  
4. `COMMIT` — ou `ROLLBACK` integral se qualquer etapa falhar (incl. unique `pdv_caixa_sessoes_aberta_terminal_idx`).

Garantias de teste (memória espelhando a unidade atômica): sessão sem movimento **não** persiste; movimento sem sessão **não** persiste.

---

## 6. Testes

Comando: `pnpm test:pdv05`  
Banco oficial: **não** usado (sem registros residuais).

| Caso | Resultado |
|------|-----------|
| Abertura válida | **PASS** |
| Terminal inexistente | **PASS** |
| Terminal inativo | **PASS** |
| Valor negativo / inválido | **PASS** |
| Permissão (`caixa.abrir` na rota) | **PASS** (estrutural) |
| Body não substitui empresa/operador | **PASS** |
| 2ª abertura mesmo terminal → conflito | **PASS** |
| Dois terminais abertos simultaneamente | **PASS** |
| Falha no movimento → rollback da sessão | **PASS** |
| `pnpm exec tsc --noEmit` | **PASS** (exit 0) |

**9/9** testes.

---

## 7. Proibições respeitadas

- Sem migration / alteração de schema.  
- Sem alteração de dados históricos.  
- Sem auto-criação de terminal.  
- Sem fechamento, sangria, suprimento, venda, UI, TEF, NFC-e.  
- Sem operações financeiras reais no oficial.  
- Impedimento de schema: **nenhum**.

---

## 8. Pendências

1. Fechamento / sangria / suprimento (sprints futuras).  
2. UI de abertura de caixa.  
3. Teste de integração HTTP opcional (TX+ROLLBACK) se desejado — unitário cobre o contrato.

**Próxima sprint:** **não iniciada.**

---

## 9. Veredito

**APROVADA**

Abertura de caixa atômica entregue sobre a 0018, com reuso do gate de terminal ativo (PDV-04) e conflito 409 para segunda sessão no mesmo terminal.
