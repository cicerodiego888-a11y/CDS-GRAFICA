# CG-NFCE-65-05 — AUDITORIA DA SEQUÊNCIA DE MIGRATIONS

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Banco auditado:** `cds_Grafica` em `127.0.0.1`  
**Modo:** somente leitura  
**Status:** auditoria concluída; nenhuma migration foi executada

Esta auditoria não autoriza aplicação. Ela descreve o estado encontrado e a ordem segura para uma atualização futura, se o PO autorizar.

Nenhum código, schema, migration, F12, RTC ou PDV foi alterado. Não houve bootstrap, `DROP`, `TRUNCATE`, `RESET` nem recriação de banco.

---

## 1. Estado encontrado

Consulta somente leitura em `cds_Grafica`:

| Item | Estado |
|------|--------|
| Banco | `cds_Grafica` |
| PostgreSQL | `19.0` |
| Journal | 20 migrations registradas |
| Checksums do journal | Todos conferem com os arquivos atuais |
| `0019_f12_sessao_caixa.sql` | Ausente do journal |
| `0020_classificacao_ibs_cbs_itens.sql` | Presente; checksum confere |
| `0021_parametros_tributarios_rtc.sql` | Ausente do journal |
| `0022_snapshot_tributario_venda_itens.sql` | Ausente do journal |

Journal registrado, em ordem de nome:

`0000` a `0018`, depois `0020`.

Não há registro de `0019`, `0021` nem `0022`.

Contagens no momento da leitura:

| Tabela | Linhas |
|--------|--------|
| `vendas` | 0 |
| `venda_itens` | 0 |
| `pdv_caixa_sessoes` | 0 |
| `usuarios` | 1 |

Estruturas físicas conferidas:

- `pdv_caixa_sessoes` existe e não possui `f12_ativo`, `f12_alterado_em` nem `f12_alterado_por`.
- `vendas` existe e não possui `f12_ativo_snapshot`.
- `itens` já possui `cst_ibs_cbs` e `c_class_trib`, coerente com a `0020` aplicada.
- `venda_itens` existe e não possui as nove colunas da `0022`.
- `parametros_tributarios_rtc` não existe.
- O índice `usuarios_id_empresa_uidx` não existe.
- Não há trigger, função, constraint ou índice de `parametros_tributarios_rtc`.
- Não há pares duplicados de `usuarios (id, empresa_id)`.

O código atual já lê `pdv_caixa_sessoes.f12_ativo` e as nove colunas de snapshot tributário. O banco oficial ainda não tem essas colunas. A aplicação oficial está atrás do código nesses pontos.

---

## 2. Análise individual das migrations

### 2.1 `0019_f12_sessao_caixa.sql`

Arquivo lido por inteiro. Ele:

- adiciona em `pdv_caixa_sessoes`: `f12_ativo boolean NOT NULL DEFAULT false`, `f12_alterado_em timestamp`, `f12_alterado_por integer REFERENCES usuarios(id)`;
- adiciona em `vendas`: `f12_ativo_snapshot boolean NOT NULL DEFAULT false`;
- usa `ADD COLUMN IF NOT EXISTS`.

Dependências físicas: `pdv_caixa_sessoes`, `vendas` e `usuarios`. As três existem. `pdv_caixa_sessoes` veio da `0018`, que já está no journal.

Efeito sobre dados: ao criar coluna `NOT NULL DEFAULT false`, o PostgreSQL grava `false` nas linhas existentes. Hoje há 0 sessões e 0 vendas, então nenhuma linha seria preenchida. Se houver sessão ou venda no momento da aplicação futura, essas linhas receberão `false`. O próprio arquivo declara que vendas antigas permanecem gerenciais, com F12 desligado.

A migration não cria índice novo. A FK de `f12_alterado_por` aponta para `usuarios(id)`.

### 2.2 `0021_parametros_tributarios_rtc.sql`

Arquivo lido por inteiro. Ele:

- cria o índice único `usuarios_id_empresa_uidx` em `usuarios (id, empresa_id)`;
- cria a tabela `parametros_tributarios_rtc`;
- cria FKs para `empresas` e para `usuarios (id, empresa_id)`;
- cria checks de status, código, vigência e percentuais;
- cria índices por empresa e por código;
- cria a função e o trigger de imutabilidade.

Dependências físicas: `empresas` e `usuarios`. Ambas existem. A FK composta exige o índice único `(id, empresa_id)`, e a própria migration o cria antes da tabela.

Não depende da `0019` nem da `0022`. Não altera `itens`, `venda_itens`, `vendas` nem `pdv_caixa_sessoes`. Não insere parâmetro e não preenche alíquota.

Diferença relevante: a `0021` não é totalmente idempotente. `CREATE TABLE`, os dois índices da tabela nova e `CREATE TRIGGER` não usam `IF NOT EXISTS`. No estado atual isso não conflita, porque esses objetos não existem. Uma segunda execução falharia.

O trigger usa `EXECUTE FUNCTION`, aceito no PostgreSQL 19 encontrado.

### 2.3 `0022_snapshot_tributario_venda_itens.sql`

Arquivo lido por inteiro. Ele adiciona em `venda_itens`, com `ADD COLUMN IF NOT EXISTS`:

| Coluna | Tipo |
|--------|------|
| `cst_snapshot` | `text` |
| `csosn_snapshot` | `text` |
| `origem_mercadoria_snapshot` | `text` |
| `cest_snapshot` | `text` |
| `aliquota_icms_snapshot` | `numeric(5,2)` |
| `aliquota_pis_snapshot` | `numeric(5,2)` |
| `aliquota_cofins_snapshot` | `numeric(5,2)` |
| `cst_ibs_cbs_snapshot` | `text` |
| `c_class_trib_snapshot` | `text` |

Todas anuláveis, sem default, sem índice e sem `UPDATE`.

Dependência física: apenas `venda_itens`, que existe. Não depende de coluna criada pela `0019` nem de objeto criado pela `0021`.

A `0020` já aplicada é contexto da aplicação, porque o PDV copia `itens.cst_ibs_cbs` e `itens.c_class_trib`. A `0022` em si não lê `itens` e não exige a `0020` para o `ALTER TABLE`. No banco auditado, essas colunas de `itens` já existem.

Hoje há 0 linhas em `venda_itens`. A migration não preenche histórico.

---

## 3. Dependências identificadas

```text
0018 pdv_fundacao          já aplicada
        |
        v
0019 f12_sessao_caixa      pendente
        depende de pdv_caixa_sessoes, vendas e usuarios

0020 classificacao IBS     já aplicada
        já criou itens.cst_ibs_cbs e itens.c_class_trib

0021 parametros RTC        pendente
        depende de empresas e usuarios
        cria usuarios_id_empresa_uidx antes das FKs compostas
        não depende de 0019 nem de 0022

0022 snapshot tributário   pendente
        depende somente de venda_itens
        não depende de 0019
        não depende de 0021
```

A `0022` pode ser aplicada sem a `0019` e sem a `0021` do ponto de vista estrutural. Isso não torna essa ordem a recomendada. O bootstrap aplica migrations ausentes do journal em ordem de nome. Deixar `0019` e `0021` pendentes e registrar só a `0022` manteria o journal fora da sequência dos arquivos.

A `0019` também não depende da `0020`. O journal já contém `0020` sem `0019`. Essa lacuna é histórica. A aplicação futura deve fechar a lacuna aplicando a `0019`, não reaplicando a `0020`.

---

## 4. Riscos

| Risco | Avaliação no estado atual |
|-------|---------------------------|
| Aplicar `0022` antes de `0019` e `0021` | Estruturalmente possível; deixa journal e código F12 desalinhados |
| Reaplicar `0020` | Desnecessário; já está no journal e o checksum confere |
| `0019` gravar `false` em linhas existentes | Hoje não há sessão nem venda; o risco volta se houver dados na hora da aplicação |
| `0021` falhar por objeto já existente | Hoje os objetos não existem |
| `0021` falhar por usuário duplicado em `(id, empresa_id)` | Não há duplicidade; `id` já é chave primária |
| `0021` falhar no trigger | PostgreSQL 19 aceita `EXECUTE FUNCTION` |
| `0022` preencher venda antiga | A SQL não faz `UPDATE` nem backfill |
| Checksum divergente bloquear bootstrap | Não há divergência nos 20 registros atuais |
| Bootstrap aplicar pendências sem autorização | `bootstrap --apply` aplicaria `0019`, `0021` e `0022` em uma transação; isso continua proibido até o PO autorizar |
| Código atual contra banco sem `0019` e `0022` | PDV e preparação fiscal podem falhar ao ler colunas ausentes |
| Aplicar só parte da sequência | O código atual já espera F12 e as nove colunas; a `0021` é esperada pelo schema RTC, ainda sem uso na venda |

Não foi encontrado conflito entre as três migrations. Elas alteram objetos diferentes.

---

## 5. Ordem recomendada

Ordem única recomendada:

1. `0019_f12_sessao_caixa.sql`
2. `0021_parametros_tributarios_rtc.sql`
3. `0022_snapshot_tributario_venda_itens.sql`

Não reaplicar `0020`.

Motivos:

- respeita a ordem dos nomes, que é a ordem do bootstrap;
- fecha a lacuna do journal antes das migrations posteriores;
- cria primeiro as colunas de F12 que o PDV atual já lê;
- cria a tabela RTC antes de qualquer uso futuro, sem depender da `0022`;
- aplica por último o snapshot tributário, que não depende das duas anteriores.

Não recomendar aplicar somente a `0022`, mesmo ela sendo independente. O banco oficial também está sem as colunas da `0019`, e o código do PDV já as consulta.

---

## 6. Plano de aplicação futura

Este plano só vale depois de autorização específica do PO. Esta auditoria não o executa.

### Pré-condições

1. Autorização explícita do PO para alterar `cds_Grafica`.
2. Confirmar que o destino é `cds_Grafica` em `127.0.0.1`, e não outro banco.
3. Backup restaurável do banco antes de qualquer `ALTER` ou `CREATE`.
4. Confirmar journal atual: `0000`–`0018` e `0020`; ausentes `0019`, `0021` e `0022`.
5. Confirmar que os checksums registrados continuam iguais aos arquivos.
6. Confirmar que as colunas F12 e as nove colunas de `venda_itens` ainda não existem, ou decidir o tratamento se existirem sem journal.
7. Confirmar que `parametros_tributarios_rtc` ainda não existe.
8. Confirmar que não há migration sendo editada.
9. Interromper se o journal tiver checksum divergente ou se `0020` tiver desaparecido do registro.
10. Não usar SQLite. Não recriar o banco.

### Execução futura sugerida

1. Abrir transação no banco autorizado.
2. Aplicar `0019`, `0021` e `0022` nessa ordem.
3. Registrar cada uma em `cds_schema_migrations` com o SHA-256 do arquivo, no mesmo padrão do bootstrap.
4. Executar as verificações posteriores ainda dentro da conferência.
5. Confirmar a transação somente se todas as verificações passarem.
6. Se qualquer passo falhar, reverter a transação e não registrar journal parcial.

`bootstrap --apply` faria a ordem pendente correta, mas só deve ser considerado se o PO autorizar esse comando especificamente para `cds_Grafica`. Esta auditoria não o executou.

### Verificações posteriores

- Journal passa a conter `0019`, `0020`, `0021` e `0022`.
- Checksums novos conferem com os arquivos.
- Colunas F12 existem, com `f12_ativo` e `f12_ativo_snapshot` `NOT NULL DEFAULT false`.
- Tabela RTC, índices, checks, função e trigger existem.
- As nove colunas de `venda_itens` existem, anuláveis e sem default.
- Contagem de `venda_itens` permanece a mesma.
- Linhas antigas de `venda_itens`, se existirem, permanecem com `NULL` nas nove colunas.
- Nenhum parâmetro RTC foi inserido pela migration.

---

## 7. Consultas de verificação

Todas as consultas abaixo são de leitura. Devem ser usadas antes e depois de uma aplicação futura. Não foram usadas para alterar o banco.

### 7.1 Antes

```sql
SELECT current_database(), current_setting('server_version');

SELECT migration_name, sha256
FROM cds_schema_migrations
ORDER BY migration_name;

SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'pdv_caixa_sessoes'
  AND column_name LIKE 'f12%'
ORDER BY column_name;

SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'vendas'
  AND column_name = 'f12_ativo_snapshot';

SELECT to_regclass('public.parametros_tributarios_rtc') AS tabela_rtc;

SELECT indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname = 'usuarios_id_empresa_uidx';

SELECT column_name, data_type, is_nullable, column_default,
       numeric_precision, numeric_scale
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'venda_itens'
  AND column_name IN (
    'cst_snapshot', 'csosn_snapshot', 'origem_mercadoria_snapshot', 'cest_snapshot',
    'aliquota_icms_snapshot', 'aliquota_pis_snapshot', 'aliquota_cofins_snapshot',
    'cst_ibs_cbs_snapshot', 'c_class_trib_snapshot'
  )
ORDER BY column_name;

SELECT count(*) AS vendas FROM vendas;
SELECT count(*) AS venda_itens FROM venda_itens;
SELECT count(*) AS sessoes FROM pdv_caixa_sessoes;
```

Resultado esperado antes da aplicação, conforme esta auditoria:

- journal sem `0019`, `0021` e `0022`;
- nenhuma coluna `f12%`;
- `tabela_rtc` nula;
- índice `usuarios_id_empresa_uidx` ausente;
- nenhuma das nove colunas de snapshot tributário.

### 7.2 Depois

```sql
SELECT migration_name
FROM cds_schema_migrations
WHERE migration_name IN (
  '0019_f12_sessao_caixa.sql',
  '0020_classificacao_ibs_cbs_itens.sql',
  '0021_parametros_tributarios_rtc.sql',
  '0022_snapshot_tributario_venda_itens.sql'
)
ORDER BY migration_name;

SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'pdv_caixa_sessoes' AND column_name LIKE 'f12%')
    OR (table_name = 'vendas' AND column_name = 'f12_ativo_snapshot')
  )
ORDER BY table_name, column_name;

SELECT to_regclass('public.parametros_tributarios_rtc') AS tabela_rtc;

SELECT tgname
FROM pg_trigger
WHERE tgname = 'parametros_tributarios_rtc_imutabilidade_trg';

SELECT column_name, data_type, is_nullable, column_default,
       numeric_precision, numeric_scale
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'venda_itens'
  AND column_name IN (
    'cst_snapshot', 'csosn_snapshot', 'origem_mercadoria_snapshot', 'cest_snapshot',
    'aliquota_icms_snapshot', 'aliquota_pis_snapshot', 'aliquota_cofins_snapshot',
    'cst_ibs_cbs_snapshot', 'c_class_trib_snapshot'
  )
ORDER BY column_name;

SELECT count(*) AS rtc FROM parametros_tributarios_rtc;

SELECT count(*) AS snapshots_preenchidos
FROM venda_itens
WHERE cst_snapshot IS NOT NULL
   OR csosn_snapshot IS NOT NULL
   OR origem_mercadoria_snapshot IS NOT NULL
   OR cest_snapshot IS NOT NULL
   OR aliquota_icms_snapshot IS NOT NULL
   OR aliquota_pis_snapshot IS NOT NULL
   OR aliquota_cofins_snapshot IS NOT NULL
   OR cst_ibs_cbs_snapshot IS NOT NULL
   OR c_class_trib_snapshot IS NOT NULL;
```

Resultado esperado depois:

- as quatro migrations presentes no journal;
- colunas F12 presentes;
- tabela e trigger RTC presentes;
- `rtc = 0`, porque a `0021` não faz seed;
- nove colunas presentes, `is_nullable = YES` e `column_default` nulo;
- `snapshots_preenchidos = 0` imediatamente após a migration, se não houver venda nova gravada pelo código depois dela.

---

## 8. Veredito de segurança

**Aplicação ainda não autorizada.** Esta auditoria não executou migrations.

**Veredito técnico:** a sequência é aplicável com segurança condicional, desde que o PO autorize e a aplicação siga a ordem `0019`, `0021`, `0022`, em transação, com journal e checksum, depois das pré-condições.

Fundamentos:

- o journal atual é consistente com os arquivos já registrados;
- a `0020` está aplicada e não precisa ser repetida;
- a `0019` depende de estruturas já existentes e hoje não encontra linhas para preencher;
- a `0021` depende de `empresas` e `usuarios`, e seus objetos ainda não existem;
- a `0022` depende somente de `venda_itens` e não depende da `0019` nem da `0021`;
- não há conflito de objeto entre as três migrations;
- o banco oficial tem 0 vendas, 0 itens de venda e 0 sessões de caixa, o que reduz o efeito de dados da `0019` e da `0022` neste momento.

Condições que impedem considerar a aplicação segura:

- ausência de autorização do PO;
- ausência de backup;
- checksum divergente;
- mudança do estado encontrado, especialmente surgimento de sessões, vendas ou objetos parciais da `0021`;
- aplicação fora de ordem sem decisão explícita;
- execução de bootstrap ou migration sem identificar o banco de destino.

**Aguardando aprovação do PO. A CG-NFCE-65-06 não foi iniciada.**
