# CG-PDV-10 — Motor de finalização de vendas

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisitos:** CG-PDV-03 … CG-PDV-09  
**Tipo:** domínio + adapter TX + Route Handler (sem UI, sem NFC-e)

---

## 1. Objetivo

`POST /api/pdv/vendas/finalizar` — finalizar venda comercial no PDV com atomicidade no PostgreSQL, integrando venda, itens, recebimentos, caixa e estoque gerencial.

---

## 2. Fundação reutilizada

| Sprint | Reuso |
|--------|--------|
| CG-PDV-04 | Terminais (`pdv_terminais`) |
| CG-PDV-05 / 06 | Sessão de caixa aberta |
| CG-PDV-07 / 07B | Três origens; GTIN = `itens.codigo_barras`; insumos fora |
| CG-PDV-08 | `calcularCarrinhoPdv` — preço oficial `itens.preco_venda` |
| CG-PDV-09 | UI de catálogo/carrinho **não** redesenhada |

Serviços aprovados das sprints 04–09 **não** foram alterados. A reconsulta transacional de catálogo replica a leitura do carrinho no adapter PDV-10, usando a mesma função de cálculo.

---

## 3. Arquivos

| Arquivo | Ação |
|---------|------|
| `src/lib/pdv-venda-finalizar.ts` | Domínio, pagamentos/troco, fingerprint, `finalizarVendaPdv` |
| `src/lib/pdv-venda-finalizar-db.ts` | Adapter TX: revalidação, persistência, baixa gerencial |
| `src/app/api/pdv/vendas/finalizar/route.ts` | Route Handler |
| `tests/pdv-venda-finalizar.test.mjs` | Unitários em memória |
| `tests/pdv-venda-finalizar-postgres.test.mjs` | Motor real em PostgreSQL descartável |
| `tests/stubs/alias-at-hook.mjs` | Resolução `@/` nos testes do adapter |
| `tests/stubs/register-pdv10-alias.mjs` | Registro do hook |
| `package.json` | Script `test:pdv10` |
| `docs/CG-PDV-10-RELATORIO.md` | Este relatório |

**Não alterados:** `schema.ts`, migrations, motores fiscais, DPAPI, instalação Electron, UI PDV.

---

## 4. Endpoint e contrato

`POST /api/pdv/vendas/finalizar`

| Campo | Origem |
|-------|--------|
| `terminalId`, `caixaSessaoId`, `idempotencyKey`, `itens`, `pagamentos` | Body |
| `clienteId` | Body opcional (senão consumidor padrão) |
| `empresaId` / `operadorId` | **Sessão autenticada** |
| Preço, total, descrição | **Servidor** (`itens.preco_venda` + CG-PDV-08) |

**Auth:** cookie + `pdv.vender` (401 / 403). Terminal ativo. Sessão de caixa aberta no terminal.

**Sucesso:** `201` (nova) ou `200` (idempotente) com `{ dados, idempotente }`.  
`dados.fiscalStatus = "nao_emitido"`. `dados.troco` calculado no servidor.

Pagamentos: `formaPagamento` (ou alias `forma` do contrato) ∈ `FORMAS_PAGAMENTO_PADRAO`. Dinheiro aceita `valorEntregue` e/ou `troco`. Troco só em dinheiro e não pode exceder o valor entregue. Soma dos `valor` fecha o total da venda.

| Código | HTTP |
|--------|------|
| `IDEMPOTENCY_CONFLITO`, `SESSAO_CAIXA_FECHADA`, `TERMINAL_INATIVO`, `SALDO_INSUFICIENTE`, `PRODUTO_INDISPONIVEL`, `PAGAMENTOS_DIVERGENTES` | 409 |
| `PRODUTO_AUSENTE`, `CLIENTE_AUSENTE`, `TERMINAL_AUSENTE`, `CAIXA_AUSENTE` | 404 |
| Validação de payload / pagamentos | 422 |

---

## 5. Fluxo transacional

Uma única `db.transaction` Drizzle/PostgreSQL:

1. Releitura de idempotência na TX.  
2. Operador da empresa, ativo.  
3. Terminal ativo (`FOR UPDATE`).  
4. Sessão de caixa aberta no mesmo terminal (`FOR UPDATE`).  
5. Cliente informado ou consumidor padrão.  
6. Reconsulta de `itens` na TX + `calcularCarrinhoPdv` (preço oficial; origens comercial / gráfico / serviço).  
7. Revalidação dos pagamentos contra o total recalculado.  
8. Lock e validação de `estoque_gerencial_saldos` só para mercadoria.  
9. `INSERT vendas` + `venda_itens` (snapshots comerciais e fiscais do cadastro).  
10. `INSERT pagamentos_recebimentos` (`CONFIRMADO`, XOR `venda_id`) + `movimentos_caixa` (`entrada`, valor aplicado, sem troco no caixa).  
11. Baixa `movimentarComercialGerencial` / `movimentarGraficoGerencial`; serviço gráfico não movimenta.  
12. `venda_eventos` + `idempotency_response_json`.  
13. `COMMIT`. Qualquer falha → `ROLLBACK` integral.

Estoque fiscal, `itens.saldo_estoque` e `materiais` não entram na baixa.

---

## 6. Idempotência

- Chave persistida: `idempotency_key` única por `(empresa_id, key)`.  
- `chave_importacao = empresa:{empresaId}:pdv:{idempotencyKey}`.  
- Fingerprint SHA-256 do payload canônico (sem a key).  
- Mesma key + mesmo fingerprint → JSON original.  
- Mesma key + fingerprint diferente → `IDEMPOTENCY_CONFLITO` (HTTP 409).  
- Corrida UNIQUE → releitura. Sem migration nova.

---

## 7. Evidência PostgreSQL isolada

Banco descartável `cds_pdv10_*` criado no cluster local, schema aplicado com as migrations existentes (`bootstrap --apply`), motor **real** (`finalizarVendaPdv` + adapters Drizzle). Banco destruído ao final.

`cds_Grafica` **não** recebeu escrita de teste. Após a prova: `0` vendas com chave `empresa:%:pdv:pdv10-%` no oficial; nenhum banco `cds_pdv10_*` residual.

| Prova | Resultado |
|-------|-----------|
| COMMIT venda papelaria + baixa `produto_comercial` 40 → 38 | **PASS** |
| COMMIT produto gráfico + baixa `produto_grafico` 5 → 4 | **PASS** |
| COMMIT serviço gráfico sem movimento gerencial | **PASS** |
| Preço adulterado (`0.01`) ignorado; total `5.00` | **PASS** |
| Troco: entregue `10.00` / venda `5.00` → troco `5.00`; caixa registra `5.00` | **PASS** |
| `itens.saldo_estoque` intacto; `movimentacoes_estoque` = 0; `documentos_fiscais` = 0 | **PASS** |
| Estoque insuficiente / inativo / não vendável / insumo | **PASS** |
| Caixa fechado / terminal inativo | **PASS** |
| Trigger de falha em `movimentos_caixa` → 0 venda/recebimento/caixa residual; saldo intacto | **PASS** (ROLLBACK) |
| Replay mesma key + mesmo payload | **PASS** |
| Mesma key + payload diferente → 409 | **PASS** |
| Duas requests concorrentes mesma key → 1 venda | **PASS** |
| Duas requests concorrentes, saldo 3, qty 2+2 → 1 sucesso, 1 `SALDO_INSUFICIENTE`, saldo `1.0000` | **PASS** |

---

## 8. Testes

`pnpm test:pdv10` → **19/19 PASS**  
`pnpm typecheck` → **PASS**

| Caso obrigatório | Resultado |
|------------------|-----------|
| 1. Papelaria | **PASS** (unitário + PG) |
| 2. Produto físico gráfico | **PASS** |
| 3. Serviço gráfico | **PASS** |
| 4. Serviço sem baixa | **PASS** |
| 5. Baixa gerencial | **PASS** |
| 6. Estoque insuficiente | **PASS** |
| 7. Produto inativo | **PASS** |
| 8. Insumo | **PASS** |
| 9. Caixa fechado | **PASS** |
| 10. Terminal inativo | **PASS** |
| 11. Preço adulterado ignorado | **PASS** |
| 12. Falha → rollback | **PASS** (PG real) |
| 13. Idempotência mesmo payload | **PASS** |
| 14. Conflito de payload | **PASS** |
| 15. Concorrência sem duplicar | **PASS** |
| 16. Pagamento e troco | **PASS** |

### Regressões

| Suite | Resultado |
|-------|-----------|
| `test:pdv04` | 11/11 PASS |
| `test:pdv05` | 9/9 PASS |
| `test:pdv06` | 7/7 PASS |
| `test:pdv07` / `test:pdv07b` | 14/14 PASS |
| `test:pdv08` | 13/13 PASS |
| `test:pdv09` | 4/4 PASS |

---

## 9. Proibições respeitadas

Sem NF-e/NFC-e/SEFAZ; sem TEF/PIX externo/adquirência; sem pagamento real; sem alteração de `schema.ts`/migrations; sem escrita de teste em `cds_Grafica`; sem alteração dos motores fiscais, DPAPI ou instalação Electron; sem redesenho de UI; sem alteração dos serviços 04–09.

---

## 10. Pendências e limitações

1. UI de pagamento/finalização — sprint futura.  
2. Fechamento / sangria / suprimento — fora desta sprint.  
3. NFC-e / TEF / PIX externo — fora do escopo comercial.  
4. Troco não possui coluna própria; retorna no JSON e no evento da venda.  
5. Snapshot de linha usa `itens.codigo`; GTIN permanece `itens.codigo_barras` no catálogo, sem invenção.

**Próxima sprint:** **não iniciada.**

---

## 11. Veredito

**APROVADA**

Motor de finalização comercial implementado e comprovado em PostgreSQL isolado (COMMIT, ROLLBACK, idempotência e concorrência) com o adapter real. Entrega para auditoria do PO.
