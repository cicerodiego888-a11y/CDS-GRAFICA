# CG-NFCE-MIGRATIONS-OFICIAIS-01 — Relatório

Aplicação oficial das migrations 0032 e 0033 no banco `cds_Grafica`.

As duas migrations foram aplicadas pelo bootstrap oficial. O journal passou de 0031 para 0033. Nenhum documento fiscal foi criado ou transmitido. Os gates de comunicação permaneceram fechados.

## 1. Confirmação prévia

Leitura somente em `cds_Grafica`, antes de qualquer escrita:

- banco: `cds_Grafica`
- usuário: `cds_grafica_app`
- servidor: `127.0.0.1:5432`
- journal: 32 entradas, última `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- vendas: 11, todas sem cliente
- documentos fiscais: 0
- `documentos_fiscais.cliente_id`: `NOT NULL`
- tabelas NFC-e oficiais: ausentes

O banco e o journal corresponderam ao esperado. A aplicação seguiu.

## 2. Arquivos oficiais

Inseridos em `src/db/migrations`, nesta ordem:

- `0032_cg_nfce65_oficial.sql` — versão final aprovada em CG-NFCE-MIGRATION-0032-AJUSTE-FINAL-01
- `0033_cg_nfce_cliente_id_anulavel.sql` — `ALTER COLUMN cliente_id DROP NOT NULL`

O DDL da 0032 oficial coincide com `docs/auditoria/nfce65-migration-0032-ajuste-final-01/0032_cg_nfce65_oficial.sql`. O DDL da 0033 oficial coincide com a proposta aprovada em CG-NFCE-SEM-CLIENTE-PERSISTENCIA-02.

## 3. Bootstrap oficial

Comando:

```text
node scripts/db/bootstrap.mjs --apply --confirm-database cds_Grafica
```

Resultado:

```text
Destino efetivo: database=cds_Grafica; usuario=cds_grafica_app; schema=public; servidor=127.0.0.1/32; porta=5432; PostgreSQL=19.0.
Backup validado: arquivo=E:\PROJETOS CDS\CDS-GRAFICA\backups\db\cds_Grafica_pre_migration_2026-12-25T12-15-30-642Z.dump; tamanho=304195; pg_restore_list=ok.
Schema public: aplicadas 0032_cg_nfce65_oficial.sql, 0033_cg_nfce_cliente_id_anulavel.sql.
```

`--check` posterior: `pendentes=0; estrutura=ok`.

Nenhuma outra migration pendente foi aplicada.

## 4. Journal

Antes:

- 32 entradas
- última: `0031_cg_pdv_pagamento_divisao_fiscal.sql`

Depois:

- 34 entradas
- últimas: `0032_cg_nfce65_oficial.sql`, `0033_cg_nfce_cliente_id_anulavel.sql`

## 5. Schema final

Tabelas criadas e vazias:

- `nfce_numeracao`
- `nfce_emissao_tentativas`
- `nfce_emissao_historico`

`documentos_fiscais` recebeu as colunas da 0032, inclusive `natureza_emissao`, `xml_enviado`, `xml_autorizado`, `n_recibo`, `n_prot`, `c_stat`, `x_motivo`, `digest_value`, `qr_code`, `tp_emis`, `tentativas`, `ultima_tentativa_em`, `reconciliacao_aberta`, `timeout_em` e `atualizado_em`.

`documentos_fiscais.cliente_id` ficou anulável. A FK `documentos_fiscais_cliente_id_clientes_id_fk` permanece.

`nfce_emissao_tentativas.venda_id` é `integer NOT NULL`.

FKs compostas presentes:

- `nfce_emissao_tentativas_documento_empresa_fk`
- `nfce_emissao_tentativas_documento_venda_fk`
- `nfce_emissao_tentativas_venda_empresa_fk`
- `nfce_emissao_historico_tentativa_documento_fk`

Índices presentes:

- `documentos_fiscais_id_empresa_uidx`
- `documentos_fiscais_id_venda_uidx`
- `vendas_id_empresa_uidx`
- `nfce_emissao_tentativas_id_documento_uidx`
- `docfiscal_nfce_oficial_venda_uidx`
- `docfiscal_nfce_oficial_numero_uidx`
- `docfiscal_nfce_oficial_chave_uidx`
- `docfiscal_nfce_oficial_idempotencia_uidx`
- `docfiscal_nfce_oficial_nprot_uidx`
- `nfce_emissao_tentativas_nprot_uidx`
- `nfce_emissao_tentativas_documento_idx`
- `nfce_emissao_historico_documento_idx`
- `nfce_emissao_tentativas_reconciliacao_idx`

Constraints de ambiente, resultado, série e número da 0032 estão presentes. A restrição `n_prot <> n_recibo` não foi criada.

## 6. Testes

Persistência e integridade no PostgreSQL descartável, com o bootstrap oficial já incluindo 0032 e 0033:

```text
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce65-migrations-oficiais-01.test.mjs
```

Resultado: 2/2 passaram.

No banco descartável:

1. o journal chegou em 0033
2. `cliente_id` ficou anulável
3. NFC-e sem cliente persistiu com `cliente_id` nulo e `venda_id` preenchido
4. a tentativa copiou empresa e venda do documento
5. tentativa sem venda foi recusada
6. tentativa com venda de outra empresa foi recusada

Também passaram, entre outros:

- `tests/nfce65-migration-0032-ajuste-final-01.test.mjs`
- `tests/nfce65-sem-cliente-persistencia-01.test.mjs`
- `tests/nfce65-sem-cliente-persistencia-02.test.mjs`
- `tests/nfce65-etapa-e.test.mjs`, `etapa-f` e `etapa-g`
- `tests/nfce65-gate-seguranca-01.test.mjs`
- `tests/db-bootstrap.test.mjs`
- `pnpm typecheck`

No oficial, as verificações foram somente leitura. Os testes de escrita recusam `cds_Grafica`.

## 7. Estado do banco oficial

Leitura final em `cds_Grafica`:

- journal: `0033_cg_nfce_cliente_id_anulavel.sql`
- vendas: 11, todas sem cliente
- documentos fiscais: 0
- XML, recibo e protocolo: 0
- `nfce_numeracao`, `nfce_emissao_tentativas` e `nfce_emissao_historico`: 0 linhas
- `documentos_fiscais.cliente_id`: anulável
- A1, CSC, F12, estoque e pagamentos: sem alteração nesta sprint
- registros históricos de venda: 11, iguais aos da leitura prévia

## 8. Comunicação externa

`GATE_HOMOLOGACAO_NFCE65_ETAPA_A` permanece:

- `comunicacaoHomologacaoLiberada: false`
- `cadastrarEndpointsReais: false`
- `transmitir: false`

Nenhum gate foi aberto. Nenhuma consulta ou transmissão para SEFAZ/SVRS ocorreu. Nenhum documento foi transmitido.
