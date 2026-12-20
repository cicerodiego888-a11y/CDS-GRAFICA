# CG-NFCE-65-12E — EXECUÇÃO CONTROLADA DAS MIGRATIONS 0023 E 0024

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** PO, expressa, limitada a backup, aplicação de `0023` e `0024`, journal e validação  
**Banco autorizado:** `cds_Grafica`  
**Status:** aplicação concluída. Aguardando auditoria do PO.

Foram aplicados somente `0023_snapshot_emitente_venda.sql` e `0024_pagamento_recebido_troco_ordem.sql`. Não houve backfill, venda de teste, pagamento de teste, alteração de cadastro, DROP, TRUNCATE, RESET, restauração, operação SEFAZ, CG-DB-BOOTSTRAP nem CG-NFCE-65-13. Senhas não foram gravadas neste relatório.

---

## 1. Identificação do banco

Pré-check e pós-check, em transação somente leitura:

| Item | Valor |
|------|-------|
| Banco configurado | `cds_Grafica` |
| Banco conectado | `cds_Grafica` |
| Host configurado | `127.0.0.1` |
| Endereço do servidor | `127.0.0.1/32` |
| Porta | `5432` |
| Usuário | `cds_grafica_app` |
| PostgreSQL | `19.0` |
| Superusuário | não |
| Dono de `vendas` | `cds_grafica_app` |
| Dono de `pagamentos_recebimentos` | `cds_grafica_app` |
| Dono de `cds_schema_migrations` | `cds_grafica_app` |
| `INSERT` no journal | sim |
| `CREATE` no schema `public` | sim |

O usuário conectado é dono das tabelas alteradas e do journal. Isso atende à permissão necessária para `ALTER TABLE` e para o registro das migrations.

---

## 2. Data e horário da execução

| Etapa | Horário UTC | Horário local UTC-3 |
|-------|-------------|---------------------|
| Backup | `2026-12-19T21:34:56.777Z` | 2026-12-19 18:34:56 |
| Aplicação no journal | `2026-12-19T21:35:07.070Z` | 2026-12-19 18:35:07 |
| Pós-check | `2026-12-19T21:35:19.660Z` | 2026-12-19 18:35:19 |

`0023` e `0024` receberam o mesmo `applied_at` porque o bootstrap as gravou na mesma transação.

---

## 3. Pré-check

O pré-check foi executado antes do backup e repetido imediatamente antes do bootstrap. Os dois resultados coincidiram com a auditoria CG-NFCE-65-12D.

| Condição | Resultado |
|----------|-----------|
| Destino exato | `cds_Grafica` em `127.0.0.1:5432` |
| PostgreSQL | `19.0` |
| Journal | 23 registros, de `0000` a `0022` |
| Checksums `0000`–`0022` | iguais aos arquivos atuais |
| Pendentes | somente `0023` e `0024` |
| SHA-256 `0023` | `9b2e618978b5db87b24606aab8c61adb1cf17f896fb407a065c1edaef2e70d83` |
| SHA-256 `0024` | `846603a4f1bc329612125aa4ceffb41df5d1619353279b1f73f5ee5e04660a8e` |
| Colunas da `0023` | ausentes |
| Colunas da `0024` | ausentes |
| Aplicação parcial | nenhuma |
| Colunas da `0022` em `venda_itens` | 9 presentes |
| Outras sessões no banco | nenhuma |
| Sessão escrevendo ou aplicando migration | nenhuma |

`pnpm db:check`, somente leitura, retornou:

```text
Schema public: inicializado; pendentes=2; PostgreSQL 19.0.
```

Contagens do pré-check:

| Tabela | Antes |
|--------|------:|
| `vendas` | 0 |
| `venda_itens` | 0 |
| `pagamentos_recebimentos` | 0 |
| `movimentos_caixa` | 0 |
| `documentos_fiscais` | 0 |

`contas_receber.valor_recebido` no pré-check: `numeric(14,2)`, `NOT NULL`, default `0`.

Nenhuma condição divergiu. A execução não foi interrompida.

---

## 4. Backup

Backup novo do estado imediatamente anterior à aplicação.

| Item | Valor |
|------|-------|
| Caminho | `E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-12E_2026-12-19T21-34-56.777Z.dump` |
| Formato | `pg_dump` custom (`--format=custom`) |
| Ferramenta | PostgreSQL 19.0 |
| Tamanho | 267143 bytes |
| Data do arquivo | 2026-12-19 18:34:57 |
| `pg_dump` | código de saída 0 |
| `pg_restore --list` | código de saída 0 |
| Linhas da listagem | 601 |
| Entradas TOC | 586 |
| Tabelas listadas | 53 |

Tabelas exigidas presentes na listagem: `vendas`, `venda_itens`, `pagamentos_recebimentos`, `movimentos_caixa`, `documentos_fiscais`, `cds_schema_migrations`.

A listagem foi repetida imediatamente antes do bootstrap e novamente terminou com código 0. O backup da CG-NFCE-65-06 não foi usado como ponto de restauração desta sprint.

Comando de backup, sem senha no texto:

```powershell
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" `
  --format=custom `
  --no-owner `
  --file "E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-12E_2026-12-19T21-34-56.777Z.dump" `
  --host 127.0.0.1 `
  --port 5432 `
  --username cds_grafica_app `
  --dbname cds_Grafica
```

A senha foi fornecida só ao processo, pela variável de ambiente da conexão, e não foi impressa.

Validação:

```powershell
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" `
  --list "E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-12E_2026-12-19T21-34-56.777Z.dump"
```

Nenhuma restauração foi executada.

---

## 5. Journal antes

23 registros. Última migration: `0022_snapshot_tributario_venda_itens.sql`.

| Migration | SHA-256 | `applied_at` |
|-----------|---------|--------------|
| `0000_initial_schema.sql` | `2291884bd2ebe0ea43b9eda6a5151833a73e9d899dd1ecfd41d5e1c6861dc859` | `2026-12-16T01:59:54.348Z` |
| `0001_endereco_empresa.sql` | `508c0ed3ee5c6c2f3226398fde4a7d46b76a8cfd80c7d77ffaa40fb5ea1b53dc` | `2026-12-16T01:59:54.348Z` |
| `0002_exigir_limite_credito.sql` | `9cbd7c9b34460f102ed8319c9ee089c186bc65f0c3ff49af8df53844617bca09` | `2026-12-16T01:59:54.348Z` |
| `0003_venda_importacao.sql` | `42ba15908eae418df6a263fe9a08cec73c32b2a3d054ed16a5c4e9abf8d1bd53` | `2026-12-16T01:59:54.348Z` |
| `0004_recebimentos_transacionais.sql` | `dccfbd0500c769feb85d302252b52b7adf9c7d32d031f89c6f3451834dc1704e` | `2026-12-16T01:59:54.348Z` |
| `0005_recebimentos_integridade.sql` | `bbcf5118be859ebc0efbc444793a18b5163d15812175dde79b9dd10891611580` | `2026-12-16T01:59:54.348Z` |
| `0006_catalogo_produtos_papelaria.sql` | `9b21b10d55b3a90d3f53f0c1d072a342423f51be12610c3a387a880e43e368d8` | `2026-12-16T01:59:54.348Z` |
| `0007_estoque_produtos_papelaria.sql` | `5587b76633ff40fe38f3269b05680eb0248d323fa733737379710441b52724d9` | `2026-12-16T01:59:54.348Z` |
| `0008_central_entradas_nfe.sql` | `8ee121dcbc4b29c8b6226d42a62bfeed9d00c3cc277c423a58f281991cc652ed` | `2026-12-16T01:59:54.348Z` |
| `0009_nfe_itens_revisao.sql` | `5b9181038a1b4a323c0f2e98f10e000f9995de5f4e616ca62071ba8f97e68cbd` | `2026-12-16T01:59:54.348Z` |
| `0010_nfe_associacao_empresa_segura.sql` | `b13dab5e493bb7339b58bb729ea9e5831c27a597509fb5b07a24e6f71fae8f1e` | `2026-12-16T01:59:54.348Z` |
| `0011_estoque_contrato_operacional.sql` | `58bcf0998aefa5d56507e11e24e1bb8bfeb2e465052215acdf13894efc20e15f` | `2026-12-16T01:59:54.348Z` |
| `0012_estoque_movimentacoes_custo.sql` | `cf47c661abcee43fd3c906d2ac2ddf023b7ea7a2803aebdae40a2038c0498a6e` | `2026-12-16T01:59:54.348Z` |
| `0013_estoque_gerencial_independente.sql` | `3559b59134bb9d095bbe40d03c5e38632d7ce72ba1a10abe23c22ec6c7108d71` | `2026-12-16T01:59:54.348Z` |
| `0014_fiscal_csc_segredos.sql` | `962628700a3b6776bc235c2b744d2d349be2aac12011cfbc5973b4ff829703ea` | `2026-12-16T01:59:54.348Z` |
| `0015_fiscal_certificado_a1.sql` | `1de7e2923ed32a5f523bb12c5ee6339445c2048b23e0991e1c898f92f7432161` | `2026-12-16T01:59:54.348Z` |
| `0016_fiscal_comunicacao_ambientes.sql` | `81d2d8fb07946a898e2809e7105dcd8d82be4fe9d430a9a954f2e9a8f44edd89` | `2026-12-16T01:59:54.348Z` |
| `0017_classificacao_fiscal_legada.sql` | `8ac0a468169bcd15b339153907a97af1514ade009224db67e3cd342885d490ac` | `2026-12-16T01:59:54.348Z` |
| `0018_pdv_fundacao.sql` | `b46a03537a086837c69043b90bdf2185061a6dd8f205d9ff98b05f53364d2288` | `2026-12-18T03:29:13.512Z` |
| `0019_f12_sessao_caixa.sql` | `238f34ad8c4eaf5428daf75edc8d4785699b47a9b6e0e223bf86815dc82dd587` | `2026-12-19T18:57:08.139Z` |
| `0020_classificacao_ibs_cbs_itens.sql` | `91df48188c638080b152af7858cb25d369efcbcb7fa7d4c68bfd6e9502ea242e` | `2026-12-19T15:04:46.086Z` |
| `0021_parametros_tributarios_rtc.sql` | `dd050d26a5ad363776dd40083f2daa754a2084ea4a19d343982f3e5c07ad1001` | `2026-12-19T18:57:08.139Z` |
| `0022_snapshot_tributario_venda_itens.sql` | `1a6b331c113253c318d14d40537618390d10bee83c60e21d0bbab1f4b72cd012` | `2026-12-19T18:57:08.139Z` |

---

## 6. Aplicação

Imediatamente antes do bootstrap, o destino continuava `cds_Grafica`, as pendentes continuavam somente `0023` e `0024`, os checksums continuavam iguais aos aprovados e o backup continuava íntegro.

Comando executado uma única vez:

```text
pnpm db:bootstrap
```

Resultado real:

```text
$ node scripts/db/bootstrap.mjs --apply
Schema public: aplicadas 0023_snapshot_emitente_venda.sql, 0024_pagamento_recebido_troco_ordem.sql.
```

Código de saída: 0. Não houve erro, rollback informado, migration inesperada nem execução manual paralela.

O mecanismo oficial aplicou `0023`, registrou `0023`, aplicou `0024`, registrou `0024` e confirmou a transação. Migrations já registradas não foram reaplicadas.

---

## 7. Resultado individual das migrations

| Migration | Resultado | SHA-256 no journal | `applied_at` |
|-----------|-----------|--------------------|--------------|
| `0023_snapshot_emitente_venda.sql` | aplicada e registrada | `9b2e618978b5db87b24606aab8c61adb1cf17f896fb407a065c1edaef2e70d83` | `2026-12-19T21:35:07.070Z` |
| `0024_pagamento_recebido_troco_ordem.sql` | aplicada e registrada | `846603a4f1bc329612125aa4ceffb41df5d1619353279b1f73f5ee5e04660a8e` | `2026-12-19T21:35:07.070Z` |

Os checksums do journal coincidem com os arquivos e com os valores aprovados na autorização.

---

## 8. Journal depois

25 registros. Última migration: `0024_pagamento_recebido_troco_ordem.sql`. Nenhum registro duplicado.

`applied_at` de `0000`–`0022` permaneceu igual ao pré-check. Exemplos conferidos:

- `0020_classificacao_ibs_cbs_itens.sql`: `2026-12-19T15:04:46.086Z`
- `0022_snapshot_tributario_venda_itens.sql`: `2026-12-19T18:57:08.139Z`

`pnpm db:check` depois da aplicação:

```text
Schema public: inicializado; pendentes=0; PostgreSQL 19.0.
```

O pós-check não se limitou a esse resultado. As colunas foram lidas em `information_schema.columns`.

---

## 9. Verificação das 16 colunas

`vendas` passou de 32 para 45 colunas. `pagamentos_recebimentos` passou de 12 para 15 colunas.

### 9.1 Migration 0023

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `emitente_razao_social_snapshot` | `text` | `YES` | `NULL` |
| `emitente_nome_fantasia_snapshot` | `text` | `YES` | `NULL` |
| `emitente_cnpj_snapshot` | `text` | `YES` | `NULL` |
| `emitente_inscricao_estadual_snapshot` | `text` | `YES` | `NULL` |
| `emitente_inscricao_municipal_snapshot` | `text` | `YES` | `NULL` |
| `emitente_cep_snapshot` | `text` | `YES` | `NULL` |
| `emitente_endereco_snapshot` | `text` | `YES` | `NULL` |
| `emitente_numero_snapshot` | `text` | `YES` | `NULL` |
| `emitente_bairro_snapshot` | `text` | `YES` | `NULL` |
| `emitente_cidade_snapshot` | `text` | `YES` | `NULL` |
| `emitente_uf_snapshot` | `text` | `YES` | `NULL` |
| `emitente_codigo_municipio_ibge_snapshot` | `text` | `YES` | `NULL` |
| `regime_tributario_snapshot` | `text` | `YES` | `NULL` |

As 13 colunas conferem.

### 9.2 Migration 0024

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `valor_recebido` | `numeric(14,2)` | `YES` | `NULL` |
| `troco` | `numeric(14,2)` | `YES` | `NULL` |
| `ordem` | `integer` | `YES` | `NULL` |

As 3 colunas conferem.

`contas_receber.valor_recebido` permanece `numeric(14,2)`, `NOT NULL`, default `0`.

---

## 10. Contagens antes e depois

| Tabela | Antes | Depois |
|--------|------:|-------:|
| `vendas` | 0 | 0 |
| `venda_itens` | 0 | 0 |
| `pagamentos_recebimentos` | 0 | 0 |
| `movimentos_caixa` | 0 | 0 |
| `documentos_fiscais` | 0 | 0 |

As contagens históricas foram preservadas.

---

## 11. Ausência de backfill

As migrations aplicadas não contêm `UPDATE`, `INSERT` de dados comerciais nem preenchimento das colunas novas.

Como as tabelas estavam vazias, não havia registro anterior para preencher. A conferência posterior encontrou:

- linhas de `vendas` com qualquer coluna da `0023` preenchida: 0
- linhas de `pagamentos_recebimentos` com `valor_recebido`, `troco` ou `ordem` preenchidos: 0

Nenhum backfill foi executado.

---

## 12. Comandos executados e resultados reais

| Ordem | Comando | Resultado |
|------:|---------|-----------|
| 1 | pré-check somente leitura | aprovado; journal `0000`–`0022`; colunas novas ausentes |
| 2 | `pg_dump` custom do estado atual | código 0; 267143 bytes |
| 3 | `pg_restore --list` | código 0; tabelas exigidas presentes |
| 4 | pré-check repetido | aprovado; estado inalterado |
| 5 | `pg_restore --list` repetido | código 0 |
| 6 | `pnpm db:check` | `pendentes=2` |
| 7 | `pnpm db:bootstrap` | aplicadas `0023` e `0024`; código 0 |
| 8 | pós-check somente leitura | 25 registros; 16 colunas corretas; contagens iguais |
| 9 | `pnpm db:check` | `pendentes=0` |

Consultas do pós-check, em `READ ONLY` com `ROLLBACK`:

```sql
SELECT migration_name, sha256, applied_at
FROM cds_schema_migrations
ORDER BY migration_name;

SELECT migration_name, count(*)::int AS total
FROM cds_schema_migrations
GROUP BY migration_name
HAVING count(*) > 1;

SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'vendas'
  AND column_name IN (
    'emitente_razao_social_snapshot',
    'emitente_nome_fantasia_snapshot',
    'emitente_cnpj_snapshot',
    'emitente_inscricao_estadual_snapshot',
    'emitente_inscricao_municipal_snapshot',
    'emitente_cep_snapshot',
    'emitente_endereco_snapshot',
    'emitente_numero_snapshot',
    'emitente_bairro_snapshot',
    'emitente_cidade_snapshot',
    'emitente_uf_snapshot',
    'emitente_codigo_municipio_ibge_snapshot',
    'regime_tributario_snapshot'
  );

SELECT column_name, data_type, numeric_precision, numeric_scale, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'pagamentos_recebimentos'
  AND column_name IN ('valor_recebido', 'troco', 'ordem');

SELECT column_name, data_type, numeric_precision, numeric_scale, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'contas_receber'
  AND column_name = 'valor_recebido';
```

---

## 13. Ocorrências e ressalvas

Nenhuma falha de pré-check, backup, bootstrap ou pós-check.

Ressalvas de registro, sem efeito no critério de sucesso:

- o nome do backup usa o carimbo UTC `2026-12-19T21-34-56.777Z`, com ponto nos milissegundos;
- o pós-check genérico do bootstrap continua sem exigir as 16 colunas novas; a prova desta sprint foi a consulta direta a `information_schema.columns`;
- as tabelas comerciais envolvidas estavam vazias, então a prova de ausência de backfill sobre linhas históricas ficou limitada à contagem zero e à consulta de campos preenchidos, também zero.

Nenhuma outra estrutura foi alterada por esta sprint além das 16 colunas e dos dois registros de journal.

---

## 14. Critério de sucesso

| Critério | Resultado |
|----------|-----------|
| Backup novo criado e validado | sim |
| Migration `0023` aplicada | sim |
| Migration `0024` aplicada | sim |
| Journal atualizado até `0024` | sim |
| 16 colunas verificadas | sim |
| Tipos, nulabilidade e defaults corretos | sim |
| Checksums corretos | sim |
| Nenhum backfill | sim |
| Contagens históricas preservadas | sim |
| Nenhuma outra estrutura ou dado alterado | sim |

A CG-NFCE-65-12E está concluída no limite da autorização recebida. A execução para aqui e aguarda auditoria do PO. CG-DB-BOOTSTRAP e CG-NFCE-65-13 não foram iniciadas.
