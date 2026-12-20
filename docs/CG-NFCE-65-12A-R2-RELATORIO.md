# CG-NFCE-65-12A-R2 — REMOÇÃO DO BLOQUEIO DESNECESSÁRIO DA EMPRESA

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** PO, após a auditoria `docs/CG-NFCE-65-12A-R1-REVISAO-BLOQUEIO.md`  
**Status:** correção concluída para auditoria. CG-NFCE-65-12B não iniciada.

A leitura de `empresas` na finalização do PDV deixou de usar `FOR UPDATE`. A consulta continua na mesma transação, filtrada pela empresa da venda, e o snapshot continua sendo copiado uma única vez para a venda.

---

## 1. Arquivos alterados

| Arquivo | Alteração |
|---------|-----------|
| `src/lib/pdv-venda-finalizar-db.ts` | Removido somente `.for("update")` da consulta de `empresas` |
| `tests/pdv-snapshot-emitente.test.mjs` | Passa a comprovar que a consulta de `empresas` não usa `FOR UPDATE` e que terminal, caixa e estoque continuam bloqueados |
| `docs/CG-NFCE-65-12A-R2-RELATORIO.md` | Este relatório |

Nenhuma migration foi criada. O schema não foi alterado. A migration `0023` não foi aplicada. O banco oficial não recebeu escrita. Outras consultas de `empresas` não foram alteradas. A numeração comercial não foi alterada.

---

## 2. Trecho corrigido

Antes:

```ts
.from(empresas)
.where(eq(empresas.id, dados.empresaId))
.for("update");
```

Depois:

```ts
.from(empresas)
.where(eq(empresas.id, dados.empresaId));
```

A consulta permanece dentro de `persistirFinalizacao`, na transação aberta por `db.transaction`. Depois da leitura, `capturarSnapshotEmitente(empresa)` copia os dados e o `INSERT` da venda grava essa cópia. Não há nova leitura de `empresas`.

---

## 3. Bloqueios preservados

Em `src/lib/pdv-venda-finalizar-db.ts` restam somente estes `FOR UPDATE`:

| Recurso | Linha | Situação |
|---------|-------|----------|
| Saldo de estoque gerencial | `validarEstoqueGerencialTx` | preservado |
| Terminal | leitura de `pdvTerminais` | preservado |
| Sessão de caixa | leitura de `pdvCaixaSessoes` | preservado |
| Empresa | leitura de `empresas` | `FOR UPDATE` removido |

Também foram preservados F12, idempotência comercial, snapshot tributário dos itens, snapshot do emitente, `fiscal_status`, pagamentos, caixa, estoque e isolamento por empresa.

---

## 4. Testes executados e resultados reais

Comandos:

```text
node --experimental-strip-types --test tests/pdv-snapshot-emitente.test.mjs tests/nfce-pdv-snapshot.test.mjs tests/nfce-composicao.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/pdv-venda-finalizar.test.mjs tests/pdv-venda-finalizar-postgres.test.mjs tests/nfce-pdv-snapshot-postgres.test.mjs tests/nfce-pdv-snapshot-tributario-postgres.test.mjs tests/nfce-pdv-snapshot-emitente-postgres.test.mjs tests/f12-02-postgres.test.mjs tests/nfce-composicao-postgres.test.mjs
pnpm exec tsc --noEmit
```

| Grupo | Resultado |
|-------|-----------|
| Unitários do snapshot do emitente, leitura NFC-e e composição | 29 testes, 29 aprovados, 0 falhas |
| Finalização PDV, PostgreSQL de finalização, snapshots NFC-e, F12 e composição | 24 testes, 24 aprovados, 0 falhas |
| `pnpm exec tsc --noEmit` | concluído sem erro |

O teste ajustado confirma que o trecho da consulta de `empresas` não contém `.for("update")` e que as consultas de `pdvTerminais`, `pdvCaixaSessoes` e `estoqueGerencialSaldos` continuam com `.for("update")`.

Os testes PostgreSQL usaram banco descartável e recusaram o nome `cds_Grafica`. A regressão F12 confirmou o banco oficial intacto. O teste da CG-NFCE-65-12A confirmou que o journal oficial continua sem a `0023` e que as colunas novas de `vendas` não existem no banco oficial.

---

## 5. Confirmação

- O `FOR UPDATE` foi removido somente da leitura de `empresas` na finalização PDV.
- Terminal, sessão de caixa e saldo de estoque continuam com `FOR UPDATE`.
- Nenhuma migration foi criada ou aplicada.
- Nenhum schema foi alterado.
- Nenhuma escrita foi feita no banco oficial.
- A lógica comercial, a numeração, o XML e a SEFAZ não foram alterados.
- A CG-NFCE-65-12B não foi iniciada.
- Nenhum commit foi criado nesta correção.

**Aguardando auditoria do PO.**
