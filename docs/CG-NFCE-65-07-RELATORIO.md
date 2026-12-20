# CG-NFCE-65-07 — VALIDAÇÃO PÓS-MIGRATIONS

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Banco:** `cds_Grafica` em `127.0.0.1`  
**Tipo:** auditoria somente leitura  
**Status:** validação concluída; critério de aceite não integralmente atendido por falha de teste

Nenhuma migration, bootstrap, escrita no banco oficial, backfill, venda de teste, emissão ou comunicação com a SEFAZ foi executada. Código, schema e migrations não foram alterados. O único arquivo criado nesta sprint é este relatório.

---

## 1. Leitura integral da CG-NFCE-65-06

O arquivo `docs/CG-NFCE-65-06-RELATORIO.md` foi lido por inteiro, 190 linhas.

Evidências documentadas nesse relatório, sem presumir o que ele não registra:

| Item | O que o relatório registra |
|------|----------------------------|
| Banco | configurado e conectado `cds_Grafica` |
| Host | `127.0.0.1`; servidor `127.0.0.1/32` |
| Porta | `5432` |
| Usuário | `cds_grafica_app` |
| PostgreSQL | `19.0` |
| Backup | `E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-06_2026-12-19T18-56-27-512Z.dump` |
| Verificação do backup | `pg_restore --list` concluído; 567 entradas; 52 tabelas |
| Transação | única; sem erro e sem rollback |
| Ordem | `0019`, depois `0021`, depois `0022` |
| `0020` | não reaplicada |
| Journal depois | 23 registros, de `0000` a `0022` |
| Contagens depois | vendas 0, itens de venda 0, sessões 0, pagamentos 0, movimentos 0, itens 0, usuários 1, documentos 0, RTC 0 |

O relatório anterior não documenta o comando literal completo do `pg_dump`. Documenta formato custom, ferramenta PostgreSQL 19.0 e verificação por `pg_restore --list`.

Nesta sprint, o arquivo de backup ainda existe. `pg_restore --list` foi executado de novo e terminou com código 0, produzindo 582 linhas de saída. Essa contagem inclui cabeçalhos e comentários; não substitui o número 567 documentado na 65-06.

---

## 2. Journal e checksums

Consulta somente leitura em `cds_Grafica`, usuário `cds_grafica_app`, PostgreSQL `19.0`.

- Journal: 23 migrations, de `0000_initial_schema.sql` a `0022_snapshot_tributario_venda_itens.sql`.
- Presentes: `0019`, `0020`, `0021` e `0022`.
- Nenhum arquivo de migration ficou sem journal.
- Nenhum checksum divergiu do arquivo atual.

| Migration | SHA-256 no journal | `applied_at` |
|-----------|--------------------|--------------|
| `0019_f12_sessao_caixa.sql` | `238f34ad8c4eaf5428daf75edc8d4785699b47a9b6e0e223bf86815dc82dd587` | `2026-12-19T18:57:08.139Z` |
| `0020_classificacao_ibs_cbs_itens.sql` | `91df48188c638080b152af7858cb25d369efcbcb7fa7d4c68bfd6e9502ea242e` | `2026-12-19T15:04:46.086Z` |
| `0021_parametros_tributarios_rtc.sql` | `dd050d26a5ad363776dd40083f2daa754a2084ea4a19d343982f3e5c07ad1001` | `2026-12-19T18:57:08.139Z` |
| `0022_snapshot_tributario_venda_itens.sql` | `1a6b331c113253c318d14d40537618390d10bee83c60e21d0bbab1f4b72cd012` | `2026-12-19T18:57:08.139Z` |

A `0020` tem `applied_at` anterior ao das três migrations da 65-06. Isso é compatível com a declaração de que ela não foi reaplicada. O journal guarda um único registro por migration; não há segunda linha da `0020`.

Os checksums de `0019`, `0021` e `0022` coincidem com os registrados na CG-NFCE-65-06.

---

## 3. Estrutura F12

| Tabela | Coluna | Tipo encontrado | Nulo | Default |
|--------|--------|-----------------|------|---------|
| `pdv_caixa_sessoes` | `f12_ativo` | `boolean` | não | `false` |
| `pdv_caixa_sessoes` | `f12_alterado_em` | `timestamp without time zone` | sim | nenhum |
| `pdv_caixa_sessoes` | `f12_alterado_por` | `integer` | sim | nenhum |
| `vendas` | `f12_ativo_snapshot` | `boolean` | não | `false` |

A migration original pede `boolean NOT NULL DEFAULT false`, `timestamp` e `integer REFERENCES usuarios(id)`. O estado encontrado corresponde a isso. A FK `pdv_caixa_sessoes_f12_alterado_por_fkey` existe: `FOREIGN KEY (f12_alterado_por) REFERENCES usuarios(id)`.

---

## 4. Estrutura RTC

- Tabela `parametros_tributarios_rtc` existe.
- Índices: `parametros_tributarios_rtc_pkey`, `parametros_tributarios_rtc_id_empresa_uidx`, `parametros_tributarios_rtc_empresa_codigo_uidx`, `parametros_tributarios_rtc_empresa_idx`.
- Índice `usuarios_id_empresa_uidx` existe em `usuarios (id, empresa_id)`.
- Constraints encontradas: 23, incluindo chave primária, checks, `NOT NULL` e as FKs `empresa_id`, `informado_por`, `substitui_id`, `ativado_por` e `encerrado_por`.
- Função `parametros_tributarios_rtc_proteger_imutabilidade` existe.
- Trigger `parametros_tributarios_rtc_imutabilidade_trg` existe e está habilitado (`tgenabled = O`).
- Registros na tabela RTC: 0.

Nenhum parâmetro foi inserido nesta sprint.

---

## 5. Snapshot tributário

As nove colunas existem em `venda_itens`, todas anuláveis e sem default:

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `cst_snapshot` | `text` | sim | nenhum |
| `csosn_snapshot` | `text` | sim | nenhum |
| `origem_mercadoria_snapshot` | `text` | sim | nenhum |
| `cest_snapshot` | `text` | sim | nenhum |
| `aliquota_icms_snapshot` | `numeric(5,2)` | sim | nenhum |
| `aliquota_pis_snapshot` | `numeric(5,2)` | sim | nenhum |
| `aliquota_cofins_snapshot` | `numeric(5,2)` | sim | nenhum |
| `cst_ibs_cbs_snapshot` | `text` | sim | nenhum |
| `c_class_trib_snapshot` | `text` | sim | nenhum |

Linhas de `venda_itens` com qualquer um desses campos preenchido: 0. Como a tabela tem 0 linhas, não há snapshot histórico preenchido nem backfill observável.

Nenhum campo foi completado a partir do cadastro atual.

---

## 6. Contagens e comparação

Consultas feitas antes e depois dos testes de regressão. Os dois momentos tiveram o mesmo resultado.

| Consulta | CG-NFCE-65-06 depois | CG-NFCE-65-07 |
|----------|----------------------|---------------|
| Vendas | 0 | 0 |
| Itens de venda | 0 | 0 |
| Sessões de caixa | 0 | 0 |
| Movimentos de caixa | 0 | 0 |
| Itens de cadastro | 0 | 0 |
| Parâmetros RTC | 0 | 0 |
| Snapshots tributários preenchidos | 0 | 0 |
| Pagamentos | 0 | 0 |
| Documentos fiscais | 0 | 0 |

A conferência posterior também registrou `usuarios` = 1, o mesmo valor documentado na CG-NFCE-65-06.

Uma reconferência somente leitura, já depois da redação inicial deste relatório, repetiu journal, estruturas e contagens. O resultado permaneceu igual: vendas 0, itens de venda 0, sessões 0, movimentos 0, itens 0, RTC 0, snapshots preenchidos 0 e usuários 1.

Não houve divergência em relação ao relatório anterior. Nada foi corrigido.

---

## 7. Testes executados

O banco oficial não foi usado para gravar ou remover dados de teste. Os testes PostgreSQL criaram bancos descartáveis próprios.

| Comando | Testes | Aprovados | Falhas | Código de saída |
|---------|--------|-----------|--------|-----------------|
| `node --experimental-strip-types --test tests/nfce-pdv-snapshot.test.mjs tests/nfce-venda-snapshot.test.mjs` | 29 | 29 | 0 | 0 |
| `node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | 1 | 0 | 1 | 1 |
| `node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/pdv-venda-finalizar.test.mjs tests/pdv-venda-finalizar-postgres.test.mjs tests/nfce-pdv-snapshot-postgres.test.mjs` | 20 | 20 | 0 | 0 |
| `pnpm exec tsc --noEmit` | typecheck | — | 0 | 0 |

Falha registrada, sem correção nesta sprint:

```text
tests/nfce-pdv-snapshot-tributario-postgres.test.mjs
AssertionError: 9 !== 0
```

O teste ainda exige que o banco oficial tenha zero das nove colunas e que `0022` não esteja no journal:

```text
assert.equal(oficialDepois.colunasNovas.length, 0);
assert.equal(oficialDepois.migrations.includes("0022_snapshot_tributario_venda_itens.sql"), false);
```

Essa exigência descrevia o estado anterior à aplicação oficial da `0022`. Depois da CG-NFCE-65-06, o oficial tem as nove colunas e a `0022` no journal. A falha vem dessa expectativa antiga do teste. A consulta somente leitura posterior confirmou journal e contagens oficiais inalterados.

O critério de aceite exige que testes e typecheck passem. Esse critério não foi atendido enquanto o teste da 65-04 continuar falhando.

---

## 8. Git

`git status --short` antes da criação deste relatório:

```text
 M src/db/schema.ts
 M src/lib/nfce-venda-snapshot-core.ts
 M src/lib/nfce-venda-snapshot.ts
 M src/lib/pdv-venda-finalizar-db.ts
?? docs/CG-NFCE-65-01-DIAGNOSTICO.md
?? docs/CG-NFCE-65-02-RELATORIO.md
?? docs/CG-NFCE-65-03-PROPOSTA-SNAPSHOT-TRIBUTARIO.md
?? docs/CG-NFCE-65-04-RELATORIO.md
?? docs/CG-NFCE-65-05-AUDITORIA-MIGRATIONS.md
?? docs/CG-NFCE-65-06-RELATORIO.md
?? src/db/migrations/0022_snapshot_tributario_venda_itens.sql
?? tests/nfce-pdv-snapshot-postgres.test.mjs
?? tests/nfce-pdv-snapshot-tributario-postgres.test.mjs
?? tests/nfce-pdv-snapshot.test.mjs
```

Os arquivos não rastreados pertencem às entregas anteriores:

| Arquivo | Entrega |
|---------|---------|
| `docs/CG-NFCE-65-01-DIAGNOSTICO.md` | CG-NFCE-65-01 |
| `docs/CG-NFCE-65-02-RELATORIO.md` | CG-NFCE-65-02 |
| `docs/CG-NFCE-65-03-PROPOSTA-SNAPSHOT-TRIBUTARIO.md` | CG-NFCE-65-03 |
| `docs/CG-NFCE-65-04-RELATORIO.md` | CG-NFCE-65-04 |
| `docs/CG-NFCE-65-05-AUDITORIA-MIGRATIONS.md` | CG-NFCE-65-05 |
| `docs/CG-NFCE-65-06-RELATORIO.md` | CG-NFCE-65-06 |
| `src/db/migrations/0022_snapshot_tributario_venda_itens.sql` | CG-NFCE-65-04 |
| `tests/nfce-pdv-snapshot.test.mjs` | CG-NFCE-65-02, ampliado na 65-04 |
| `tests/nfce-pdv-snapshot-postgres.test.mjs` | CG-NFCE-65-02 |
| `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | CG-NFCE-65-04 |

Arquivos modificados e ainda não commitados:

- `src/db/schema.ts`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`
- `src/lib/pdv-venda-finalizar-db.ts`

Eles vêm das sprints 65-02 e 65-04. Nada foi apagado, adicionado ao stage ou commitado.

Depois da criação deste relatório, `git status --short` passou a incluir também:

```text
?? docs/CG-NFCE-65-07-RELATORIO.md
```

Esse arquivo é a entrega desta sprint e permanece sem stage e sem commit.

---

## 9. Pendências e riscos

1. O teste `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` falha porque ainda espera que o banco oficial não tenha a `0022`. A correção desse teste não foi feita, porque esta sprint proíbe alterar arquivos além do relatório.
2. As entregas 65-01 a 65-06 continuam sem commit.
3. O banco oficial está estruturalmente alinhado às migrations, mas continua sem venda, item de cadastro ou sessão. Esta validação não prova o fluxo comercial em `cds_Grafica`.
4. A existência das estruturas não autoriza NFC-e, XML, assinatura ou SEFAZ.

---

## 10. Critério de aceite

| Critério | Resultado |
|----------|-----------|
| Journal e checksums corretos | Atendido |
| Estruturas F12, RTC e snapshot presentes | Atendido |
| Nove colunas anuláveis e sem default | Atendido |
| Sem backfill e sem alteração indevida de dados | Atendido |
| Testes e typecheck aprovados | Não atendido. O teste PostgreSQL da 65-04 falhou com código 1 |
| Nenhuma operação proibida | Atendido nesta sprint |

**Aguardando auditoria e aprovação expressa do PO. A próxima implementação não foi iniciada.**
