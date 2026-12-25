# CG-NFCE-MIGRATION-0032-AJUSTE-FINAL-01 — Relatório

Fechamento da última ressalva da 0032 revisada: `nfce_emissao_tentativas.venda_id` passou a `integer NOT NULL`.

Nada foi gravado em `src/db/migrations`. O banco oficial não foi alterado. Nenhuma comunicação SEFAZ/SVRS ocorreu.

## 1. Toda tentativa legítima NFC-e possui venda

Confirmado no código atual:

- `reservarNumeracao` exige `vendaId` e grava `documentos_fiscais.venda_id`
- a leitura do documento oficial tipa `venda_id` como `number`
- `persistirTentativa` copia `atual.vendaId` para a tentativa
- o índice único da NFC-e oficial exige `venda_id IS NOT NULL`

A NFC-e oficial do CDS nasce da venda PDV. Tentativa sem venda não é caminho legítimo.

Com `venda_id` anulável, o PostgreSQL em `MATCH SIMPLE` ignorava a FK composta `(documento_id, venda_id)` quando a venda vinha nula. `NOT NULL` fecha essa lacuna.

## 2. SQL final

- `docs/auditoria/nfce65-migration-0032-ajuste-final-01/0032_cg_nfce65_oficial.sql`
- `docs/auditoria/nfce65-migration-0032-ajuste-final-01/0032_cg_nfce65_oficial.rollback.sql`

Alteração em relação à revisada:

```sql
venda_id integer NOT NULL REFERENCES vendas(id)
```

FKs compostas e índices da versão revisada foram mantidos.

O rollback continua recusando se houver documento oficial, tentativa, histórico, XML, recibo ou protocolo. `venda_id NOT NULL` some com o `DROP TABLE nfce_emissao_tentativas`. O rollback não apaga `documentos_fiscais`.

## 3. Testes

```text
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce65-migration-0032-ajuste-final-01.test.mjs
```

Resultado: 2/2 passaram.

No banco descartável, depois da 0032 final e da 0033:

1. `nfce_emissao_tentativas.venda_id` ficou `NOT NULL`
2. tentativa sem venda foi recusada
3. tentativa com venda de outra empresa foi recusada
4. documento, empresa e venda correspondentes foram aceitos, inclusive pela persistência
5. NFC-e sem cliente persistiu com `cliente_id` nulo e `venda_id` preenchido
6. rollback limpo removeu as tabelas da 0032
7. rollback com material foi recusado; documentos permaneceram 2

Evidências: `docs/auditoria/nfce65-migration-0032-ajuste-final-01/evidencias.json`.

O banco descartável foi removido ao final.

## 4. Banco oficial

Leitura somente em `cds_Grafica`, antes e depois:

- banco: `cds_Grafica`
- journal: `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `0032` e `0033`: ausentes do diretório oficial e do journal
- tabelas NFC-e oficiais: ausentes
- vendas: `11`
- documentos fiscais: `0`

`src/db/migrations` permanece em `0031_cg_pdv_pagamento_divisao_fiscal.sql`.
