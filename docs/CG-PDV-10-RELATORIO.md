# CG-PDV-10 — Motor de finalização comercial

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-03 … CG-PDV-09  
**Tipo:** domínio + adapter TX + Route Handler (sem UI)

---

## 1. Objetivo

`POST /api/pdv/vendas/finalizar` — persistir venda comercial PDV de forma atômica (venda, itens, recebimentos, movimentos de caixa, baixas gerenciais, snapshot), com preços recalculados no servidor e idempotência.

---

## 2. Escopo cumprido

| Item | Estado |
|------|--------|
| Sessão autenticada + `pdv.vender` | **PASS** |
| Empresa/operador só da sessão | **PASS** |
| Terminal ativo + sessão de caixa aberta (revalidados na TX) | **PASS** |
| Operador revalidado no banco (empresa + ativo) | **PASS** |
| Itens rebuscados; preço/descrição do cliente ignorados | **PASS** (via CG-PDV-08) |
| Origens: `produto_comercial`, `produto_grafico`, `servico_grafico` | **PASS** |
| Insumos / inativos / não vendáveis rejeitados | **PASS** |
| Recálculo de preços/total (CG-PDV-08) | **PASS** |
| Saldo gerencial mercadorias; serviço sem baixa | **PASS** |
| Ledger exclusivo `estoque_gerencial_saldos` | **PASS** |
| Recebimentos XOR venda + movimentos de caixa | **PASS** |
| Snapshot comercial imutável (`venda`/`venda_itens` + response JSON) | **PASS** |
| TX única Drizzle `db.transaction` | **PASS** (código) |
| Idempotência `empresa:{id}:pdv:{key}` + fingerprint 0018 | **PASS** |
| Troco somente dinheiro; formas `FORMAS_PAGAMENTO_PADRAO` | **PASS** |
| Sem NFC-e / TEF / migration / UI finalização | **PASS** |

**Impedimento de schema/pagamentos:** nenhum — 0018 + XOR recebimentos + movimentos/estoque gerencial suficientes.

---

## 3. Arquivos

| Arquivo | Ação |
|---------|------|
| `src/lib/pdv-venda-finalizar.ts` | **Criado** — domínio, pagamentos, fingerprint, `finalizarVendaPdv` |
| `src/lib/pdv-venda-finalizar-db.ts` | **Criado** — adapter TX PostgreSQL |
| `src/app/api/pdv/vendas/finalizar/route.ts` | **Criado** — Route Handler |
| `tests/pdv-venda-finalizar.test.mjs` | **Criado** — unitários (memória) |
| `tests/pdv-venda-finalizar-postgres.test.mjs` | **Criado** — prova isolada (ou impedimento) |
| `package.json` | Script `test:pdv10` |
| `docs/CG-PDV-10-RELATORIO.md` | Este relatório |

**Reutilizados (não modificados):** `pdv-carrinho*`, `pdv-produtos*`, `pdv-caixa*`, `pdv-terminais*`, `estoque-gerencial-*-tx`, `pagamentos/core`, schema/migrations 0018.

---

## 4. Contrato HTTP

`POST /api/pdv/vendas/finalizar`

| Campo | Origem |
|-------|--------|
| `terminalId`, `caixaSessaoId`, `idempotencyKey`, `itens`, `pagamentos` | Body |
| `clienteId` | Body opcional (senão consumidor padrão) |
| `empresaId` / `operadorId` | **Sessão** — body ignorado |

**Auth:** cookie + `pdv.vender` (401 / 403).

**Sucesso:** `201` (nova) ou `200` (idempotente) com `{ dados, idempotente }`.  
`dados.fiscalStatus = "nao_emitido"` — venda comercial, **não** documento fiscal autorizado.

| Código domínio (exemplos) | HTTP |
|---------------------------|------|
| `IDEMPOTENCY_CONFLITO`, `SESSAO_CAIXA_FECHADA`, `TERMINAL_INATIVO`, `SALDO_INSUFICIENTE` | 409 |
| `PRODUTO_AUSENTE`, `CLIENTE_AUSENTE`, `TERMINAL_AUSENTE`, `CAIXA_AUSENTE` | 404 |
| Validação de payload / pagamentos | 422 |

---

## 5. Atomicidade (código)

Uma única `db.transaction`:

1. Revalida operador, terminal, caixa (`FOR UPDATE` na sessão).  
2. Resolve cliente / consumidor padrão.  
3. Rebusca itens (ativo + vendável) para snapshot fiscal.  
4. `INSERT vendas` + `venda_itens`.  
5. `INSERT pagamentos_recebimentos` (`CONFIRMADO`, XOR `venda_id`) + `movimentos_caixa` (`entrada`).  
6. Baixas `movimentarComercialGerencial` / `movimentarGraficoGerencial` (chave `empresa:{id}:pdv-venda:{vendaId}:item:{itemId}`); serviços pulados.  
7. `venda_eventos` + `idempotency_response_json`.  
8. Qualquer falha → rollback integral.

---

## 6. Idempotência

- Chave obrigatória (`validarChaveIdempotencia`).  
- `chave_importacao = empresa:{empresaId}:pdv:{idempotencyKey}`.  
- Fingerprint SHA-256 do payload canônico (sem a key).  
- Mesma key + mesmo fingerprint → retorna JSON persistido.  
- Mesma key + fingerprint diferente → `IDEMPOTENCY_CONFLITO`.  
- Corrida UNIQUE `vendas_empresa_idempotency_idx` → re-leitura.

---

## 7. Testes

Comando: `pnpm test:pdv10` → **18/18 PASS**

| Caso | Resultado |
|------|-----------|
| Papelaria / gráfico / serviço / mista | **PASS** |
| Insumo (id fora de `itens`) / inativo | **PASS** |
| Preço recalculado servidor | **PASS** |
| Saldo insuficiente | **PASS** |
| Serviço sem baixa | **PASS** |
| Caixa fechado / terminal inativo | **PASS** |
| Rota `pdv.vender` + sessão | **PASS** (estrutural) |
| Recebimentos + movimentos | **PASS** |
| Idempotência / conflito | **PASS** |
| Falha por etapa → sem persistência (memória) | **PASS** |
| Concorrência sem saldo negativo (memória) | **PASS** |
| Typecheck `tsc --noEmit` | **PASS** |
| Regressão `test:pdv08` / `test:pdv09` | **PASS** |

### Prova PostgreSQL isolada

| Tentativa | Resultado |
|-----------|-----------|
| `CREATE DATABASE` com role `cds_grafica_app` | **NEGADO** (`rolcreatedb=false`) |
| `CREATE SCHEMA` no oficial | **NEGADO** |
| Superuser `postgres` | senha **indisponível** nesta sessão |
| `PDV10_TEMP_DATABASE_URL` | **ausente** |

**Veredito de prova:** atomicidade integral em PostgreSQL **não comprovada** neste ambiente. O teste registra o impedimento e **não** escreve no banco oficial. Para fechar a evidência: provisionar `PDV10_TEMP_DATABASE_URL` (banco descartável) ou role de teste com `CREATEDB`.

---

## 8. Proibições respeitadas

Sem migration/schema; sem alteração PDV-04…09; sem UI de finalização; sem fechamento/sangria/suprimento; sem NFC-e/TEF/SEFAZ; sem dados no oficial; sem SQLite.

---

## 9. Pendências

1. Prova TX em PostgreSQL isolado (credencial/banco temp).  
2. UI de pagamento/finalização (sprint futura).  
3. Fechamento / sangria / suprimento.  
4. Emissão NFC-e (fora do escopo comercial).

**Próxima sprint:** **não iniciada.**

---

## 10. Veredito

**APROVADA COM RESSALVA**

Motor de finalização comercial implementado (domínio + adapter TX + API) com idempotência e regras de estoque/pagamento do contrato. Ressalva: evidência de commit/rollback/concorrência em PostgreSQL isolado **bloqueada** por ausência de `CREATEDB` / `PDV10_TEMP_DATABASE_URL` — não afirmar atomicidade integral comprovada em PG neste lab.
