# G2.4.2 — Migration para venda à vista sem cliente

**Data:** 2026-12-24  
**Status:** etapa entregue para auditoria do PO. Migration aplicada só no PostgreSQL descartável. Banco oficial intacto.

## 1. Migration

**Nome:** `src/db/migrations/0030_cg_pdv_g242_venda_sem_cliente.sql`

```sql
ALTER TABLE vendas
  ALTER COLUMN cliente_id DROP NOT NULL;
```

A FK `vendas_cliente_id_clientes_id_fk` permanece. `contas_receber.cliente_id` e `documentos_fiscais.cliente_id` continuam `NOT NULL`. Nenhuma venda histórica foi atualizada ou apagada.

Rollback de auditoria: `docs/auditoria/pdv-g242/0030_rollback.sql`.

O schema Drizzle em `src/db/schema.ts` já declara `vendas.clienteId` anulável, com `references(() => clientes.id)`.

A proposta NFC-e `0030_cg_nfce65_oficial` continua fora de `src/db/migrations`.

## 2. Arquivos alterados

- `src/db/migrations/0030_cg_pdv_g242_venda_sem_cliente.sql`
- `src/db/schema.ts` (já refletia a coluna anulável desde G2.4.1)
- `tests/pdv-venda-finalizar-postgres.test.mjs`
- testes de arquitetura NFC-e que exigiam ausência de qualquer arquivo `0030` em `src/db/migrations`
- evidências em `docs/auditoria/pdv-g242/`

## 3. Bancos

| Banco | Uso |
| --- | --- |
| `cds_nfce65g234_55ac96b598b9` | Apply, rollback, reapply e testes |
| `cds_Grafica` | Somente leitura. Journal `0029`, 30 migrations, `vendas.cliente_id` `NOT NULL`, 0 vendas |

Backup pré-migration do descartável: `backups/db/cds_nfce65g234_55ac96b598b9_pre_migration_2026-12-24T18-58-22-374Z.dump` e o backup do reapply.

## 4. Apply e rollback

1. Antes: journal `0029`, `vendas.cliente_id` `NOT NULL`, 28 vendas, 0 sem cliente.
2. Apply: journal `0030`, `vendas.cliente_id` anulável, FK preservada, 28 vendas históricas iguais.
3. Rollback: journal voltou a `0029`, coluna voltou a `NOT NULL`, 28 vendas preservadas.
4. Reapply: journal `0030`, coluna anulável, histórico intacto.

Evidências: `antes.json`, `depois-apply.json`, `rollback.json`, `depois-rollback.json`, `depois-reapply.json`, `historico.json`.

## 5. Testes obrigatórios

HTTP autenticado em `127.0.0.1:3010`, banco descartável. Produto `G234-PAR`, `10.00`.

| Teste | Resultado |
| --- | --- |
| Venda à vista sem cliente | HTTP `201`. Venda `000029`. `cliente_id` nulo. Snapshot `Consumidor final`. |
| Venda à vista com cliente | HTTP `201`. Venda `000030`. `cliente_id=2`. Snapshot `Cliente Prazo PDV`. |
| Venda a prazo sem cliente | HTTP `409`. `CLIENTE_PRAZO_OBRIGATORIO`. |
| Venda a prazo com cliente | HTTP `201`. Venda `000031`. `cliente_id=2`. `contas_receber` `#5`. |
| FK de cliente preservada | Insert com `cliente_id=999999` recusado. PostgreSQL `23503`. |
| Histórico preservado | As 28 vendas anteriores mantiveram `id`, `numero`, `cliente_id` e snapshot. Consumidor padrão histórico permanece em 24 vendas. |
| NFC-e sem cliente | Recusada. `XML_DADOS_INCOMPLETOS`: `Venda sem cliente não pode compor NFC-e oficial.` |
| Sem consumidor padrão automático | Venda `000029` gravou `cliente_id` nulo. Total de vendas no consumidor padrão permaneceu `24`. |

HTTP: `docs/auditoria/pdv-g242/http-vendas.json`.  
Registros: `docs/auditoria/pdv-g242/registros.json`.  
FK: `docs/auditoria/pdv-g242/fk-nfce.json`.  
NFC-e: `docs/auditoria/pdv-g242/nfce-sem-cliente.json`.

Para o A Prazo no descartável, o saldo fiscal da fixture `G234-PAR` foi reposto só nesse banco. F12, estoque oficial e TEF não foram alterados.

## 6. Testes automatizados

| Comando | Resultado |
| --- | --- |
| `pnpm test:pdv10` | 22/22 |
| `pnpm test:pdvpag` | 10/10 |
| `pnpm typecheck` | ok |

O teste PostgreSQL isolado confirma coluna anulável, FK, persistência à vista sem e com cliente, A Prazo sem cliente recusada, A Prazo com cliente aprovada, histórico intacto e NFC-e sem cliente recusada.

## 7. Banco oficial

`cds_Grafica` depois da etapa: journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, `vendas.cliente_id` `NOT NULL`, 0 vendas. A migration `0030` não foi aplicada no oficial. Nenhuma transmissão à SEFAZ.

Evidências: `oficial-antes.json`, `oficial-depois.json`.

## 8. Parada para auditoria

A venda à vista sem cliente persiste no banco descartável. O banco oficial permanece no journal `0029`. Aguardando auditoria do PO.
