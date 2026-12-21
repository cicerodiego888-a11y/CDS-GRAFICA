# CG-DB-BOOTSTRAP-04 — BACKUP OBRIGATÓRIO E VALIDADO ANTES DE MIGRATIONS

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** PO, limitada ao backup prévio às alterações estruturais  
**Status:** implementação concluída. Aguardando avaliação do PO.

Não houve `pnpm db:bootstrap --apply` no banco oficial, `pnpm db:install` real, migration no oficial, dump experimental do oficial, restauração, retenção automática, alteração de Electron, READY, schema Drizzle, migrations existentes, SEFAZ, PDV ou pagamentos. A CG-DB-BOOTSTRAP-05 não foi iniciada.

---

## 1. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `scripts/db/backup-pre-migration.mjs` | Helper exclusivo: localiza `pg_dump`/`pg_restore`, gera dump custom, valida e impede sobrescrita |
| `scripts/db/bootstrap.mjs` | Inspeciona o estado, exige backup validado antes de migration pendente ou carimbo legado |
| `tests/db-backup-pre-migration.test.mjs` | Testes reais em PostgreSQL descartável |
| `tests/helpers/fake-pg-dump-fail.mjs` | Simula falha de `pg_dump` |
| `tests/helpers/fake-pg-dump-empty.mjs` | Simula dump vazio |
| `tests/helpers/fake-pg-restore-fail.mjs` | Simula falha de `pg_restore --list` |
| `tests/db-bootstrap.test.mjs` | Isola o diretório de backup dos testes já existentes |
| `docs/CG-DB-BOOTSTRAP-04-RELATORIO.md` | Este relatório |

O orquestrador não precisou mudar: ele já chama `bootstrap.mjs --apply --confirm-database`, e o backup passou a ocorrer dentro desse apply. `package.json`, migrations e schema Drizzle não foram alterados.

---

## 2. Arquitetura do backup

Diagnóstico:

- não havia rotina de backup no bootstrap, no provisionador nem no orquestrador;
- `pg_dump` e `pg_restore` não estão no `PATH` desta sessão;
- ambos existem em `C:\Program Files\PostgreSQL\19\bin`;
- cliente `pg_dump`/`pg_restore` 19.0 e servidor PostgreSQL 19.0 são compatíveis.

O helper procura, nesta ordem: `CDS_PG_DUMP`/`CDS_PG_RESTORE`, `CDS_PG_BIN`, instalações `C:\Program Files\PostgreSQL\<versão>\bin` e, por último, o `PATH`.

Fluxo do `--apply`:

1. Identificar o banco pela conexão e exigir `--confirm-database`.
2. Inspecionar schema, journal e tabelas em transação somente leitura.
3. Decidir se o backup é obrigatório.
4. Se for, gerar e validar o dump **antes** de abrir a transação de escrita.
5. Relê o estado com advisory lock. Se ainda houver alteração estrutural sem backup validado, abortar.
6. Só então executar migrations, journal e pós-check.

Regras por estado:

| Estado | Como é comprovado | Backup |
|--------|-------------------|--------|
| Banco vazio | schema alvo sem journal e zero `BASE TABLE` | Não exigido |
| Journal completo, pendentes=0 | checksums válidos e nenhuma migration ausente | Não gerado |
| Journal com migration pendente | journal consistente e `pending.length > 0` | Obrigatório |
| Legado completo sem journal | estrutura física completa comprovada | Obrigatório antes de criar o journal |
| Legado incompleto | estrutura não comprova instalação completa | Recusa preservada; nenhuma escrita |

O banco vazio é comprovado na conexão efetiva: ausência de `cds_schema_migrations` e ausência de tabelas base no schema. Schema `public` inexistente continua recusado.

---

## 3. Local de armazenamento

Diretório padrão: `backups/db` na raiz do projeto.  
Configurável por `CDS_DB_BACKUP_DIR`.

O diretório `backups/` já estava no `.gitignore`. O helper recusa caminho dentro de `public/`.

Nome do arquivo:

```
<current_database>_pre_migration_<UTC>.dump
```

O dump é escrito primeiro como `.dump.partial`. Só depois da validação o arquivo é renomeado para `.dump`. Arquivo temporário não é aceito como backup válido. Nome já existente não é sobrescrito. Backups antigos não são removidos.

---

## 4. Segurança das credenciais

- A senha não entra em argumentos de `pg_dump`.
- A conexão usa `--host`, `--port`, `--username` e `--dbname` com o `current_database()` confirmado.
- A senha, quando existe em `DATABASE_URL`, vai só para `PGPASSWORD` do processo filho.
- Logs e relatório não imprimem senha, URL completa nem `PGPASSWORD`.
- O backup permanece local. Não há envio para nuvem.
- Não há restauração automática.

---

## 5. Processo de validação

Depois do `pg_dump`:

1. arquivo parcial existe;
2. tamanho maior que zero;
3. cabeçalho `PGDMP` do formato customizado;
4. `pg_restore --list` com código de saída 0 e saída legível;
5. rename para `.dump` sem sobrescrever;
6. nova validação do arquivo final;
7. registro de caminho, tamanho e `pg_restore_list=ok`.

Exemplo de saída:

```
Backup validado: arquivo=<caminho>; tamanho=<bytes>; pg_restore_list=ok.
```

---

## 6. Ordem backup → migration

A validação ocorre depois da inspeção somente leitura e antes de `BEGIN` da transação de escrita.

O teste registrou eventos em arquivo e comprovou:

```
BACKUP_VALIDATED
...
MIGRATION_SQL 0024_pagamento_recebido_troco_ordem.sql
```

A primeira instrução SQL de migration só ocorreu depois de `BACKUP_VALIDATED`.

---

## 7. Tratamento de falhas

O apply é interrompido, sem migration, quando ocorre:

- `pg_dump` ausente;
- falha de `pg_dump`;
- arquivo não criado;
- arquivo vazio;
- formato que não é custom;
- `pg_restore --list` com falha;
- destino diferente do banco confirmado;
- diretório de backup sem permissão ou caminho que não é diretório;
- cliente `pg_dump`/`pg_restore` mais antigo que o servidor.

A confirmação `--confirm-database` continua obrigatória e é verificada antes do backup.

---

## 8. Testes e evidências

PostgreSQL descartável `cds_boot04_*`, comprovado diferente de `cds_Grafica` antes de qualquer escrita. SQLite não foi usado. Dumps de teste ficaram em diretório temporário e foram removidos com o banco descartável.

```
node --test tests/db-backup-pre-migration.test.mjs tests/db-bootstrap.test.mjs
```

Resultado: 6 testes, 6 aprovados.

| # | Caso | Resultado |
|---|------|-----------|
| 1 | Backup gerado antes de migration pendente | Aprovado. `0024` pendente gerou dump e só então aplicou |
| 2 | Backup customizado criado corretamente | Aprovado. Arquivo `.dump` com cabeçalho `PGDMP` |
| 3 | `pg_restore --list` aprovado | Aprovado. Código 0 e listagem legível |
| 4 | Arquivo vazio recusado | Aprovado. Dump vazio simulado bloqueou a migration |
| 5 | Falha de `pg_dump` bloqueia migration | Aprovado. Journal `0024` e coluna `troco` permaneceram ausentes |
| 6 | Falha de `pg_restore --list` bloqueia migration | Aprovado |
| 7 | Diretório sem permissão bloqueia migration | Aprovado. Caminho que era arquivo, não diretório |
| 8 | Backup existente nunca é sobrescrito | Aprovado. Arquivo `*_preexistente.dump` manteve o conteúdo `KEEP-BACKUP-ANTERIOR` |
| 9 | Sem pendências não gera backup | Aprovado |
| 10 | Banco vazio não exige backup | Aprovado. Saída `Banco vazio comprovado` e zero dumps |
| 11 | Confirmação de destino continua obrigatória | Aprovado. `--apply` sem confirmação recusado, sem dump |
| 12 | Banco oficial não recebe escrita | Aprovado. Snapshot oficial idêntico nos testes |
| 13 | Journal, checksums e pós-check | Aprovado. Suíte estrutural da BOOTSTRAP-02/03 passou |

Também passaram:

- `node --test tests/instalacao-03-orchestrate.test.mjs tests/instalacao-04-ready-gate.test.mjs` — 29/29
- `pnpm typecheck`
- `pnpm db:check` no oficial: `database=cds_Grafica`, `pendentes=0`, `estrutura=ok`

`pg_dump` ausente também foi simulado e bloqueou a migration pendente.

---

## 9. Banco oficial

O oficial `cds_Grafica` foi apenas lido por `--check` e pelos snapshots `READ ONLY` dos testes.

Estado observado:

- database `cds_Grafica`;
- usuário `cds_grafica_app`;
- journal com 25 migrations, última `0024_pagamento_recebido_troco_ordem.sql`;
- `pendentes=0`;
- `estrutura=ok`.

Não houve dump do oficial, apply, install real, `DROP`, `TRUNCATE` ou `RESET`. O arquivo antigo `backups/app_db-before-0012-20261130-003135.dump` não foi substituído.

---

## 10. Limitações e pendências

- Restauração automática não foi implementada.
- Política de retenção não foi implementada.
- `pg_dump` e `pg_restore` continuam fora do `PATH`; o bootstrap localiza a instalação padrão do PostgreSQL 19.
- O papel `cds_grafica_app` precisa conseguir executar `pg_dump` no banco da instalação; isso não foi ensaiado no oficial nesta sprint.
- A integração ponta a ponta do orquestrador com senha administrativa continua dependente de `INSTALACAO02_ADMIN_URL`.
- A tela de configurações ainda menciona backup diário antigo; essa tela ficou fora do escopo.

---

## 11. Veredito

**APROVADO**

Nenhuma migration pendente começa em banco já inicializado sem backup customizado validado. A validação ocorre antes da primeira SQL de migration. Falha de dump, arquivo vazio, `pg_restore --list` ou diretório inválido bloqueiam a escrita. Backup anterior não é sobrescrito. Banco vazio e banco sem pendências não geram dump. A confirmação do database continua obrigatória. Os testes em PostgreSQL descartável comprovaram os bloqueios. O banco oficial permaneceu inalterado.

Aguardo avaliação do Product Owner. A CG-DB-BOOTSTRAP-05 não foi iniciada.

---

## 12. Reutilização explícita de backup pré-validado

O bootstrap aceita reutilizar um backup existente somente quando todas as opções abaixo são informadas:

```
--reuse-backup <arquivo>
--reuse-backup-sha256 <sha256>
--confirm-reuse-backup
--confirm-database <database>
--authorized-migration <arquivo.sql>
--authorized-migration-sha256 <sha256>
```

Essa modalidade exige exatamente uma migration pendente e compara seu nome e checksum com a autorização explícita. Ela valida o SHA-256 do arquivo, o formato customizado e `pg_restore --list`; o nome do banco de origem é extraído do cabeçalho listado do arquivo e comparado ao database confirmado. O hash esperado vincula essa evidência ao arquivo aprovado. O arquivo original não é renomeado nem alterado.

Na modalidade de reutilização, o bootstrap não chama `pg_dump` e registra `BACKUP_REUSED`. Sem essas opções, o fluxo automático existente permanece inalterado e cria um novo dump quando necessário. Em ambos os casos, a validação do backup precede a transação de escrita; o advisory lock e a nova verificação do estado antecedem a execução. SQL da migration e journal continuam na mesma transação, com validação estrutural antes do commit e rollback em caso de falha.
