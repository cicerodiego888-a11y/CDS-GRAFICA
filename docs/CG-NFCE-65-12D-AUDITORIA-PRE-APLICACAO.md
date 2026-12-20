# CG-NFCE-65-12D — AUDITORIA PRÉ-APLICAÇÃO DAS MIGRATIONS 0023 E 0024

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Banco de referência:** `cds_Grafica` em `127.0.0.1:5432`  
**Tipo:** auditoria técnica, somente leitura  
**Status:** auditoria concluída. Nenhuma migration foi aplicada. Aguardando auditoria e autorização expressa do PO.

Nenhuma migration, `pnpm db:bootstrap --apply`, escrita no banco oficial, alteração de schema, alteração de código, backfill, DROP, TRUNCATE, RESET, operação SEFAZ ou SQLite temporário foi executada. O banco oficial foi inspecionado em transação `READ ONLY`, encerrada com `ROLLBACK`. Backup novo não foi criado.

---

## 1. Estado do repositório

O repositório contém 25 arquivos em `src/db/migrations`, de `0000_initial_schema.sql` a `0024_pagamento_recebido_troco_ordem.sql`. A sequência numérica é contínua: cada arquivo `NNNN_*.sql` corresponde ao índice esperado pelo carregador de `scripts/db/bootstrap.mjs`.

O journal de runtime do projeto é a tabela `cds_schema_migrations`. O arquivo `drizzle/meta/_journal.json` existe, mas está vazio:

```json
{"version":"7","dialect":"postgresql","entries":[]}
```

Esse arquivo não é a fonte usada pelo bootstrap. A auditoria do estado aplicado foi feita contra `cds_schema_migrations`, não contra o journal Drizzle.

SHA-256 recalculado agora, a partir dos bytes de cada arquivo:

| Migration | Bytes | SHA-256 |
|-----------|------:|---------|
| `0000_initial_schema.sql` | 34130 | `2291884bd2ebe0ea43b9eda6a5151833a73e9d899dd1ecfd41d5e1c6861dc859` |
| `0001_endereco_empresa.sql` | 118 | `508c0ed3ee5c6c2f3226398fde4a7d46b76a8cfd80c7d77ffaa40fb5ea1b53dc` |
| `0002_exigir_limite_credito.sql` | 100 | `9cbd7c9b34460f102ed8319c9ee089c186bc65f0c3ff49af8df53844617bca09` |
| `0003_venda_importacao.sql` | 2236 | `42ba15908eae418df6a263fe9a08cec73c32b2a3d054ed16a5c4e9abf8d1bd53` |
| `0004_recebimentos_transacionais.sql` | 2113 | `dccfbd0500c769feb85d302252b52b7adf9c7d32d031f89c6f3451834dc1704e` |
| `0005_recebimentos_integridade.sql` | 3075 | `bbcf5118be859ebc0efbc444793a18b5163d15812175dde79b9dd10891611580` |
| `0006_catalogo_produtos_papelaria.sql` | 247 | `9b21b10d55b3a90d3f53f0c1d072a342423f51be12610c3a387a880e43e368d8` |
| `0007_estoque_produtos_papelaria.sql` | 1403 | `5587b76633ff40fe38f3269b05680eb0248d323fa733737379710441b52724d9` |
| `0008_central_entradas_nfe.sql` | 1424 | `8ee121dcbc4b29c8b6226d42a62bfeed9d00c3cc277c423a58f281991cc652ed` |
| `0009_nfe_itens_revisao.sql` | 4964 | `5b9181038a1b4a323c0f2e98f10e000f9995de5f4e616ca62071ba8f97e68cbd` |
| `0010_nfe_associacao_empresa_segura.sql` | 2453 | `b13dab5e493bb7339b58bb729ea9e5831c27a597509fb5b07a24e6f71fae8f1e` |
| `0011_estoque_contrato_operacional.sql` | 7027 | `58bcf0998aefa5d56507e11e24e1bb8bfeb2e465052215acdf13894efc20e15f` |
| `0012_estoque_movimentacoes_custo.sql` | 2732 | `cf47c661abcee43fd3c906d2ac2ddf023b7ea7a2803aebdae40a2038c0498a6e` |
| `0013_estoque_gerencial_independente.sql` | 4305 | `3559b59134bb9d095bbe40d03c5e38632d7ce72ba1a10abe23c22ec6c7108d71` |
| `0014_fiscal_csc_segredos.sql` | 1211 | `962628700a3b6776bc235c2b744d2d349be2aac12011cfbc5973b4ff829703ea` |
| `0015_fiscal_certificado_a1.sql` | 1388 | `1de7e2923ed32a5f523bb12c5ee6339445c2048b23e0991e1c898f92f7432161` |
| `0016_fiscal_comunicacao_ambientes.sql` | 1876 | `81d2d8fb07946a898e2809e7105dcd8d82be4fe9d430a9a954f2e9a8f44edd89` |
| `0017_classificacao_fiscal_legada.sql` | 5074 | `8ac0a468169bcd15b339153907a97af1514ade009224db67e3cd342885d490ac` |
| `0018_pdv_fundacao.sql` | 6408 | `b46a03537a086837c69043b90bdf2185061a6dd8f205d9ff98b05f53364d2288` |
| `0019_f12_sessao_caixa.sql` | 486 | `238f34ad8c4eaf5428daf75edc8d4785699b47a9b6e0e223bf86815dc82dd587` |
| `0020_classificacao_ibs_cbs_itens.sql` | 330 | `91df48188c638080b152af7858cb25d369efcbcb7fa7d4c68bfd6e9502ea242e` |
| `0021_parametros_tributarios_rtc.sql` | 6734 | `dd050d26a5ad363776dd40083f2daa754a2084ea4a19d343982f3e5c07ad1001` |
| `0022_snapshot_tributario_venda_itens.sql` | 764 | `1a6b331c113253c318d14d40537618390d10bee83c60e21d0bbab1f4b72cd012` |
| `0023_snapshot_emitente_venda.sql` | 1235 | `9b2e618978b5db87b24606aab8c61adb1cf17f896fb407a065c1edaef2e70d83` |
| `0024_pagamento_recebido_troco_ordem.sql` | 471 | `846603a4f1bc329612125aa4ceffb41df5d1619353279b1f73f5ee5e04660a8e` |

Os checksums de `0023` e `0024` coincidem com os registrados, respectivamente, nos relatórios CG-NFCE-65-12A e CG-NFCE-65-12C. A presença do arquivo no repositório não foi usada como prova de aplicação.

Dependências:

| Migration | Depende de | Motivo |
|-----------|------------|--------|
| `0023` | tabela `vendas` | adiciona colunas em `vendas` |
| `0024` | tabela `pagamentos_recebimentos` | adiciona colunas em `pagamentos_recebimentos` |
| `0024` | ordem numérica após `0023` | o bootstrap exige sequência `0000..N` e aplica pendentes nessa ordem |

A `0024` não altera `vendas` e não depende estruturalmente das colunas da `0023`. A aplicação futura, porém, deve respeitar a ordem `0023` e depois `0024`.

---

## 2. Estado do journal

Consulta somente leitura em `cds_Grafica`.

| Item | Valor |
|------|-------|
| Tabela | `cds_schema_migrations` |
| Registros | 23 |
| Primeira | `0000_initial_schema.sql` |
| Última aplicada | `0022_snapshot_tributario_venda_itens.sql` |
| `applied_at` da última | `2026-12-19T18:57:08.139Z` |
| Pendentes no repositório | `0023_snapshot_emitente_venda.sql`, `0024_pagamento_recebido_troco_ordem.sql` |
| Checksums divergentes | nenhum |
| Registro sem arquivo | nenhum |
| Arquivo `0000`–`0022` sem journal | nenhum |

Os 23 checksums do journal coincidem com os arquivos atuais de `0000` a `0022`.

A `0020` permanece com `applied_at` `2026-12-19T15:04:46.086Z`, anterior ao lote da CG-NFCE-65-06 (`0019`, `0021` e `0022` em `2026-12-19T18:57:08.139Z`). Isso é compatível com o histórico já documentado: a `0020` não foi reaplicada.

`0023` e `0024` não constam do journal.

---

## 3. Estado real do banco oficial

Identificação da conexão somente leitura:

| Item | Valor |
|------|-------|
| Banco configurado | `cds_Grafica` |
| Banco conectado | `cds_Grafica` |
| Host configurado | `127.0.0.1` |
| Endereço do servidor | `127.0.0.1/32` |
| Porta | `5432` |
| Usuário | `cds_grafica_app` |
| PostgreSQL | `19.0` |
| `transaction_read_only` | `on` |

Tabelas envolvidas, presentes:

- `vendas`
- `venda_itens`
- `pagamentos_recebimentos`
- `cds_schema_migrations`

Correspondência entre journal e estrutura:

- journal até `0022`;
- as nove colunas de snapshot tributário da `0022` existem em `venda_itens`, todas anuláveis e sem default;
- nenhuma das 13 colunas da `0023` existe em `vendas`;
- nenhuma das três colunas da `0024` existe em `pagamentos_recebimentos`;
- não há aplicação parcial de `0023` nem de `0024`.

`vendas` possui 32 colunas. `pagamentos_recebimentos` possui 12 colunas: `id`, `empresa_id`, `pedido_id`, `valor`, `forma_pagamento`, `status`, `chave_idempotencia`, `usuario_id`, `origem`, `criado_em`, `confirmado_em`, `venda_id`.

Colunas de origem do snapshot, em `empresas` do banco oficial:

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `razao_social` | `text` | não | nenhum |
| `nome_fantasia` | `text` | sim | nenhum |
| `cnpj` | `text` | sim | nenhum |
| `inscricao_estadual` | `text` | sim | nenhum |
| `inscricao_municipal` | `text` | sim | nenhum |
| `regime_tributario` | `text` | sim | `'simples_nacional'::text` |
| `cep` | `text` | sim | nenhum |
| `endereco` | `text` | sim | nenhum |
| `numero` | `text` | sim | nenhum |
| `bairro` | `text` | sim | nenhum |
| `cidade` | `text` | sim | nenhum |
| `uf` | `text` | sim | nenhum |
| `codigo_municipio_ibge` | `text` | sim | nenhum |

`empresas.complemento` continua ausente. O default cadastral de `regime_tributario` permanece no cadastro e não foi copiado para `vendas`.

Contagens históricas, sem alteração de dados:

| Tabela | Registros |
|--------|----------:|
| `empresas` | 1 |
| `vendas` | 0 |
| `venda_itens` | 0 |
| `pagamentos_recebimentos` | 0 |
| `movimentos_caixa` | 0 |
| `documentos_fiscais` | 0 |

Essas contagens devem ser relidas imediatamente antes de qualquer aplicação futura. O estado atual não autoriza presumir que permanecerão iguais.

`contas_receber.valor_recebido` existe no banco oficial como `numeric(14,2) NOT NULL DEFAULT 0`. Essa coluna pertence a outra tabela e não é a coluna prevista pela `0024`.

---

## 4. Auditoria individual das migrations

### 4.1 Migration 0023

Arquivo: `src/db/migrations/0023_snapshot_emitente_venda.sql`  
SHA-256: `9b2e618978b5db87b24606aab8c61adb1cf17f896fb407a065c1edaef2e70d83`

Conteúdo integral conferido. A migration é um único `ALTER TABLE vendas` com `ADD COLUMN IF NOT EXISTS` para 13 colunas `text`:

1. `emitente_razao_social_snapshot`
2. `emitente_nome_fantasia_snapshot`
3. `emitente_cnpj_snapshot`
4. `emitente_inscricao_estadual_snapshot`
5. `emitente_inscricao_municipal_snapshot`
6. `emitente_cep_snapshot`
7. `emitente_endereco_snapshot`
8. `emitente_numero_snapshot`
9. `emitente_bairro_snapshot`
10. `emitente_cidade_snapshot`
11. `emitente_uf_snapshot`
12. `emitente_codigo_municipio_ibge_snapshot`
13. `regime_tributario_snapshot`

Confirmações:

- as 13 colunas estão presentes no arquivo;
- `regime_tributario_snapshot` está incluída;
- todas são anuláveis, porque o `ALTER TABLE` não declara `NOT NULL`;
- não há `DEFAULT`;
- não há índice;
- não há `UPDATE`, `INSERT` nem backfill;
- não há cópia do cadastro atual para vendas já gravadas;
- o regime histórico não recebe o default `simples_nacional`.

Compatibilidade com a finalização do PDV:

- `src/lib/pdv-venda-finalizar-db.ts` lê `empresas` pelo identificador da venda, sem `FOR UPDATE`;
- `capturarSnapshotEmitente` copia os 12 campos cadastrais e preserva o regime somente se for `simples_nacional`, `mei`, `lucro_presumido` ou `lucro_real`;
- regime ausente ou inválido permanece nulo;
- o insert da venda espalha `snapshotEmitente` na mesma transação;
- a leitura NFC-e em `src/lib/nfce-venda-snapshot.ts` seleciona as 13 colunas da venda e não consulta `empresas`.

No banco oficial, essas colunas ainda não existem. O código atual da finalização e da leitura NFC-e já as referencia. Enquanto a `0023` não for aplicada, a finalização do PDV e a leitura do snapshot contra `cds_Grafica` falharão por coluna inexistente. Isso é condição operacional do código já implementado, não falha da migration.

### 4.2 Migration 0024

Arquivo: `src/db/migrations/0024_pagamento_recebido_troco_ordem.sql`  
SHA-256: `846603a4f1bc329612125aa4ceffb41df5d1619353279b1f73f5ee5e04660a8e`

Conteúdo integral conferido. A migration é um único `ALTER TABLE pagamentos_recebimentos` com `ADD COLUMN IF NOT EXISTS`:

| Coluna | Tipo no SQL | Nulo | Default |
|--------|-------------|------|---------|
| `valor_recebido` | `numeric(14,2)` | sim | nenhum |
| `troco` | `numeric(14,2)` | sim | nenhum |
| `ordem` | `integer` | sim | nenhum |

Confirmações:

- os três tipos e a nulabilidade coincidem com o pedido da sprint;
- não há `DEFAULT`;
- não há índice;
- não há `UPDATE`, `INSERT` nem backfill;
- recebimentos já gravados não seriam preenchidos.

Compatibilidade com `pagamentos_recebimentos`:

- a tabela existe no banco oficial;
- `valor` já é `numeric(14,2) NOT NULL`, no mesmo padrão monetário das novas colunas anuláveis;
- a finalização do PDV grava `valorRecebido`, `troco` e `ordem` em cada recebimento;
- `movimentos_caixa` continua registrando o valor aplicado;
- a importação de pedidos pode deixar os três campos nulos.

No banco oficial, as três colunas ainda não existem. O insert atual do PDV já as referencia. Enquanto a `0024` não for aplicada, a finalização do PDV contra `cds_Grafica` falhará por coluna inexistente.

---

## 5. Verificação de compatibilidade com o schema

`src/db/schema.ts` declara as mesmas colunas das migrations.

Em `vendas`, linhas 710 a 722:

- 12 campos `emitente_*_snapshot` como `text` anulável;
- `regimeTributarioSnapshot: text("regime_tributario_snapshot")` anulável;
- nenhum `.notNull()` e nenhum `.default()` nesses campos.

Em `pagamentosRecebimentos`, linhas 897 a 899:

- `valorRecebido: numeric("valor_recebido", { precision: 14, scale: 2, mode: "string" })` anulável;
- `troco: numeric("troco", { precision: 14, scale: 2, mode: "string" })` anulável;
- `ordem: integer("ordem")` anulável;
- nenhum `.notNull()` e nenhum `.default()` nesses campos.

Nomes SQL, tipos e nulabilidade coincidem entre migration, schema Drizzle e uso no PDV.

O schema também declara `contasReceber.valorRecebido` como `money("valor_recebido").notNull().default(0)`. Essa declaração não deve ser confundida com `pagamentosRecebimentos.valorRecebido`.

O bootstrap, em `schemaIssues`, ainda não exige as colunas de `0023` e `0024`. Uma aplicação futura não pode tratar o pós-check genérico do bootstrap como prova suficiente de que essas colunas foram criadas. A validação precisa consultar `information_schema`.

---

## 6. Divergências encontradas

Não há divergência de checksum entre os arquivos `0000`–`0022` e o journal oficial.  
Não há aplicação parcial das colunas de `0023` ou `0024`.  
Não há migration aplicada no banco e ausente do repositório.

Há, sim, defasagem esperada e ressalvas operacionais:

1. O repositório e o schema já estão em `0024`. O banco oficial está em `0022`. As duas migrations pendentes ainda não foram aplicadas, e as colunas correspondentes estão ausentes.
2. O código atual do PDV e da leitura NFC-e já referencia as colunas novas. O banco oficial ainda não as possui.
3. `drizzle/meta/_journal.json` está vazio e não descreve o estado real. Qualquer conferência futura deve usar `cds_schema_migrations`.
4. O backup existente `E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-06_2026-12-19T18-56-27-512Z.dump` foi criado antes da aplicação de `0019`, `0021` e `0022`. Ele não representa o estado atual e não serve como ponto de restauração para a aplicação futura de `0023` e `0024`.
5. `pg_dump` e `pg_restore` não estão no `PATH` desta sessão. Estão em `C:\Program Files\PostgreSQL\19\bin`.
6. O pós-check do bootstrap não verifica as colunas novas de `0023` e `0024`.

Nenhuma dessas ressalvas indica checksum inválido, journal inconsistente ou migration inadequada para aplicação controlada. Elas condicionam o procedimento futuro.

---

## 7. Plano de backup

Este plano não foi executado nesta sprint. O backup da CG-NFCE-65-06 foi apenas relido.

### 7.1 Backup existente, somente verificação

| Item | Valor |
|------|-------|
| Arquivo | `E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-06_2026-12-19T18-56-27-512Z.dump` |
| Tamanho atual | 253034 bytes |
| Data do arquivo | 2026-12-19 15:56:27 |
| Ferramentas | `pg_dump` 19.0 e `pg_restore` 19.0 |
| `pg_restore --list` | concluído com código 0 |
| Linhas da listagem | 582, incluindo cabeçalhos |

A listagem confirma que o arquivo ainda é legível. Não confirma que ele restaura o estado atual de `cds_Grafica`.

### 7.2 Backup obrigatório antes da aplicação futura

Antes de qualquer escrita em `cds_Grafica`:

1. Confirmar identidade do destino: banco `cds_Grafica`, host `127.0.0.1`, porta `5432`, usuário `cds_grafica_app`.
2. Criar o diretório `E:\PROJETOS CDS\backups`, se ainda não existir.
3. Gerar nome com carimbo UTC, no padrão:

```text
E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-12E_<yyyy-MM-ddTHH-mm-ss-fffZ>.dump
```

4. Executar, com a senha fornecida pelo ambiente e nunca gravada no relatório:

```powershell
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" `
  --format=custom `
  --no-owner `
  --file "E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-12E_<carimbo>.dump" `
  --host 127.0.0.1 `
  --port 5432 `
  --username cds_grafica_app `
  --dbname cds_Grafica
```

5. Verificar integridade, sem restaurar:

```powershell
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" --list "E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-12E_<carimbo>.dump"
```

6. Registrar data, tamanho em bytes, código de saída da listagem, quantidade de entradas e presença de `vendas`, `venda_itens`, `pagamentos_recebimentos`, `movimentos_caixa` e `cds_schema_migrations`.
7. Interromper a aplicação se o dump falhar, se `pg_restore --list` falhar, se o arquivo tiver tamanho zero ou se alguma tabela exigida estiver ausente da listagem.

### 7.3 Recuperação

A recuperação só deve ocorrer com autorização do PO e com o serviço da aplicação parado.

Procedimento documentado, não executado:

1. Confirmar que o arquivo de backup é o dump pré-aplicação recém-criado, e não o dump da CG-NFCE-65-06.
2. Confirmar de novo `pg_restore --list`.
3. Restaurar em banco de conferência, se o PO exigir prova prévia, e só então no destino autorizado.
4. Comando de restauração do dump custom, quando autorizado:

```powershell
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" `
  --clean `
  --if-exists `
  --no-owner `
  --host 127.0.0.1 `
  --port 5432 `
  --username cds_grafica_app `
  --dbname cds_Grafica `
  "E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-12E_<carimbo>.dump"
```

5. Depois da restauração, reler journal, colunas e contagens em modo somente leitura.

A restauração com `--clean` é destrutiva. Não deve ser improvisada nem executada sem autorização expressa.

---

## 8. Plano de aplicação futura

Este plano não foi implementado nem executado. Depende de autorização expressa do PO.

### 8.1 Ordem

1. `0023_snapshot_emitente_venda.sql`
2. `0024_pagamento_recebido_troco_ordem.sql`

A `0023` vem primeiro porque o mecanismo do projeto aplica pendentes na ordem numérica dos arquivos. A `0024` não deve ser aplicada isoladamente enquanto a `0023` estiver pendente.

### 8.2 Pré-condições

Antes de qualquer escrita:

- autorização do PO para aplicar `0023` e `0024` em `cds_Grafica`;
- identidade do banco confirmada;
- backup novo criado e conferido;
- `pnpm db:check` ou consulta equivalente, somente leitura, confirmando pendentes iguais a 2;
- journal com 23 registros, última `0022`, checksums iguais aos arquivos;
- ausência total das 13 colunas da `0023` e das 3 colunas da `0024`;
- presença das 9 colunas da `0022`;
- checksums atuais de `0023` e `0024` iguais aos desta auditoria, ou nova auditoria se os arquivos tiverem mudado;
- contagens relidas de `vendas`, `venda_itens`, `pagamentos_recebimentos` e `movimentos_caixa`;
- nenhuma outra sessão ativa escrevendo no banco, no mesmo critério usado na CG-NFCE-65-06.

Não usar o dump da CG-NFCE-65-06 como pré-condição de recuperação.

### 8.3 Como aplicar sem reaplicar o que já existe

O mecanismo do projeto, em `scripts/db/bootstrap.mjs --apply`, abre uma transação, toma advisory lock, valida checksums do journal, aplica somente migrations ausentes do journal, grava `migration_name` e `sha256`, e faz `COMMIT` ou reverte tudo.

`pnpm db:bootstrap` já aponta para `--apply`. Esse comando não deve ser usado sem a autorização desta aplicação futura.

Se o PO autorizar o bootstrap:

- confirmar de novo que o destino é `cds_Grafica`;
- confirmar que as únicas pendentes são `0023` e `0024`;
- executar uma única vez;
- não reaplicar `0000`–`0022`.

Se o PO autorizar aplicação controlada no padrão da CG-NFCE-65-06:

- uma transação;
- reler o journal dentro da transação;
- aplicar o SQL da `0023`;
- inserir no journal o nome e o SHA-256 `9b2e618978b5db87b24606aab8c61adb1cf17f896fb407a065c1edaef2e70d83`;
- validar as 13 colunas;
- aplicar o SQL da `0024`;
- inserir no journal o nome e o SHA-256 `846603a4f1bc329612125aa4ceffb41df5d1619353279b1f73f5ee5e04660a8e`;
- validar as 3 colunas;
- só então `COMMIT`.

Em ambos os caminhos, migration já registrada com checksum correto não é reexecutada. Checksum divergente interrompe o procedimento.

`ADD COLUMN IF NOT EXISTS` não substitui o journal. A prova de aplicação continua sendo o registro em `cds_schema_migrations` mais a estrutura real.

### 8.4 Validação depois de cada migration

Depois da `0023`, ainda dentro do controle da aplicação:

- journal contém `0023` e ainda não contém `0024`, se a aplicação for em duas etapas observáveis;
- as 13 colunas existem em `vendas`, tipo `text`, `is_nullable = YES`, `column_default` nulo;
- nenhuma coluna de snapshot do emitente recebeu valor por backfill;
- contagens de `vendas` e `venda_itens` iguais às do pré-check.

Depois da `0024`:

- journal contém `0023` e `0024`;
- última migration aplicada é `0024_pagamento_recebido_troco_ordem.sql`;
- `valor_recebido` e `troco` existem como `numeric(14,2)`, anuláveis, sem default;
- `ordem` existe como `integer`, anulável, sem default;
- contagens de `pagamentos_recebimentos` e `movimentos_caixa` iguais às do pré-check;
- `contas_receber.valor_recebido` permanece `NOT NULL DEFAULT 0`.

### 8.5 Interrupção

Interromper, sem `COMMIT`, se ocorrer qualquer um destes casos:

- destino diferente de `cds_Grafica`;
- backup ausente ou ilegível;
- checksum divergente;
- journal diferente de `0000`–`0022` no pré-check;
- coluna da `0023` ou da `0024` já presente de forma parcial ou com tipo, nulabilidade ou default diferentes;
- pendente diferente de exatamente `0023` e `0024`;
- erro de SQL;
- contagem histórica diferente da lida no pré-check;
- qualquer escrita fora das duas migrations e dos dois inserts de journal.

### 8.6 Prova de que o histórico não foi alterado

As migrations não contêm `UPDATE`. A prova operacional é:

1. registrar contagens imediatamente antes;
2. registrar contagens imediatamente depois, na mesma sessão de auditoria;
3. exigir igualdade de `vendas`, `venda_itens`, `pagamentos_recebimentos`, `movimentos_caixa` e `documentos_fiscais`;
4. se houver linhas, conferir que as colunas novas estão nulas nas linhas anteriores;
5. no estado atual, as quatro tabelas operacionais envolvidas estão vazias, o que simplifica a prova, mas não dispensa a releitura no momento da aplicação.

Nenhuma venda de teste deve ser criada no banco oficial para validar a migration.

---

## 9. Consultas READ ONLY utilizadas

Todas as consultas ao banco oficial foram executadas depois de `BEGIN READ ONLY` e `SET TRANSACTION READ ONLY`, e a sessão terminou com `ROLLBACK`.

Identificação:

```sql
SELECT current_database() AS database,
       current_user AS usuario,
       inet_server_addr()::text AS servidor,
       inet_server_port() AS porta,
       current_setting('server_version') AS versao,
       current_setting('transaction_read_only') AS somente_leitura;
```

Journal:

```sql
SELECT migration_name, sha256, applied_at
FROM cds_schema_migrations
ORDER BY migration_name;
```

Colunas da `0023`:

```sql
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'vendas'
  AND (
    column_name LIKE 'emitente_%_snapshot'
    OR column_name = 'regime_tributario_snapshot'
  )
ORDER BY column_name;
```

Colunas da `0024` e colunas comerciais já existentes:

```sql
SELECT column_name, data_type, numeric_precision, numeric_scale, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'pagamentos_recebimentos'
ORDER BY ordinal_position;
```

Colunas da `0022`, para cruzar journal e estrutura:

```sql
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'venda_itens'
  AND column_name IN (
    'cst_snapshot','csosn_snapshot','origem_mercadoria_snapshot','cest_snapshot',
    'aliquota_icms_snapshot','aliquota_pis_snapshot','aliquota_cofins_snapshot',
    'cst_ibs_cbs_snapshot','c_class_trib_snapshot'
  )
ORDER BY column_name;
```

Tabelas:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('vendas', 'pagamentos_recebimentos', 'cds_schema_migrations')
ORDER BY table_name;
```

Origem cadastral do snapshot:

```sql
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'empresas'
  AND column_name IN (
    'razao_social','nome_fantasia','cnpj','inscricao_estadual','inscricao_municipal',
    'regime_tributario','cep','endereco','numero','bairro','cidade','uf',
    'codigo_municipio_ibge','complemento'
  )
ORDER BY column_name;
```

Distinção da coluna homônima em contas a receber:

```sql
SELECT column_name, data_type, numeric_precision, numeric_scale, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'contas_receber'
  AND column_name = 'valor_recebido';
```

Contagens:

```sql
SELECT
  (SELECT count(*)::int FROM empresas) AS empresas,
  (SELECT count(*)::int FROM vendas) AS vendas,
  (SELECT count(*)::int FROM venda_itens) AS venda_itens,
  (SELECT count(*)::int FROM pagamentos_recebimentos) AS pagamentos,
  (SELECT count(*)::int FROM movimentos_caixa) AS movimentos_caixa,
  (SELECT count(*)::int FROM documentos_fiscais) AS documentos_fiscais;
```

Verificação de arquivo, sem restaurar e sem alterar o banco:

```powershell
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" --list "E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-06_2026-12-19T18-56-27-512Z.dump"
```

Checksums do repositório foram calculados sobre os bytes dos arquivos, com SHA-256, sem gravar no banco.

---

## 10. Veredito técnico

**APTO COM RESSALVAS**

As migrations `0023` e `0024` estão íntegras, aditivas, anuláveis, sem default e sem backfill. O schema Drizzle corresponde aos arquivos. O journal oficial está consistente até `0022`, com checksums iguais aos arquivos. As colunas novas estão ausentes, sem aplicação parcial. As tabelas de destino existem. O histórico atual das tabelas envolvidas está vazio.

A aplicação futura é tecnicamente possível, desde que o PO autorize e o procedimento respeite as ressalvas da seção 6: backup novo, destino confirmado, ordem `0023` depois `0024`, validação explícita das colunas e interrupção diante de qualquer divergência.

Nenhuma migration foi aplicada. A sprint para aqui e aguarda auditoria e autorização expressa do PO.
