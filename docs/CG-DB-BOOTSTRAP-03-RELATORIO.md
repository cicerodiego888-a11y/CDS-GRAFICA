# CG-DB-BOOTSTRAP-03 — IDENTIFICAÇÃO E BLOQUEIO DO BANCO DE DESTINO

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** PO, limitada à identificação do destino e ao bloqueio de `--apply` sem confirmação  
**Status:** implementação concluída. Aguardando avaliação do PO.

Não houve `pnpm db:bootstrap --apply` no banco oficial, `pnpm db:install` real, migration no oficial, backup, alteração de Electron, READY, schema Drizzle, migrations existentes, SEFAZ, PDV comercial ou cadastro de identidade do cliente no PostgreSQL. A CG-DB-BOOTSTRAP-04 não foi iniciada.

---

## 1. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `scripts/db/bootstrap.mjs` | Identificação pela conexão PostgreSQL; `--apply` exige `--confirm-database` |
| `scripts/install/orchestrate.mjs` | Passa `--confirm-database` com o database planejado; recusa divergência entre provisionamento e `DATABASE_URL` |
| `tests/db-bootstrap.test.mjs` | Testes de identificação, confirmação, READ ONLY e bloqueio em PostgreSQL descartável |
| `tests/instalacao-03-orchestrate.test.mjs` | Orquestrador transmite o database planejado e recusa banco incompatível |
| `tests/nfce-composicao-postgres.test.mjs` | Chamada de `--apply` passa a confirmar o banco descartável |
| `tests/nfce-pdv-snapshot-postgres.test.mjs` | Idem |
| `tests/f12-02-postgres.test.mjs` | Idem |
| `tests/pdv-ui-finalizacao-http.test.mjs` | Idem |
| `tests/pdv-venda-finalizar-postgres.test.mjs` | Idem |
| `tests/implantacao-cliente.test.mjs` | Idem |
| `docs/CG-DB-BOOTSTRAP-03-RELATORIO.md` | Este relatório |

`package.json`, migrations, `src/db/schema.ts`, Electron, READY e o provisionador não foram alterados.

Os testes fiscais/PDV foram ajustados somente na chamada de bootstrap. Sem `--confirm-database`, essas suítes deixariam de preparar o banco descartável.

---

## 2. Identificação do banco implementada

Depois de conectar, e antes de qualquer escrita, o bootstrap consulta o PostgreSQL:

- `current_database()`
- `current_user`
- `current_schema()`
- `inet_server_addr()`
- `inet_server_port()`
- `current_setting('server_version')`

A identidade efetiva vem dessa consulta. O nome extraído de `DATABASE_URL` não é usado como prova.

A saída não inclui senha, URL completa nem credencial. Exemplo real do check oficial, somente leitura:

```
Destino efetivo: database=cds_Grafica; usuario=cds_grafica_app; schema=public; servidor=127.0.0.1/32; porta=5432; PostgreSQL=19.0.
```

Se a identificação falhar, a operação é interrompida. Um `DATABASE_URL` apontando para database inexistente foi recusado nos testes, sem escrita no banco descartável já preparado.

---

## 3. Mecanismo de confirmação

O mecanismo adotado é o da autorização:

```
node scripts/db/bootstrap.mjs --apply --confirm-database <nome>
```

A confirmação é comparada exatamente com `current_database()`. Não há comparação com um nome esperado só na configuração.

Esse mecanismo foi mantido porque é explícito, não interativo e compatível com o orquestrador. Um prompt oculto exigiria TTY e quebraria `db:install` sem fortalecer a comparação com o banco conectado.

Regras aplicadas:

1. Ausência de `--confirm-database` recusa o apply.
2. Confirmação vazia, só com espaços, ou sem valor, recusa o apply.
3. Nome diferente de `current_database()` recusa o apply.
4. A recusa ocorre ainda na transação `READ ONLY` de identificação, antes de advisory lock, `CREATE SCHEMA`, journal ou migrations.
5. A confirmação não imprime credenciais.

O script npm `pnpm db:bootstrap` continua chamando `--apply` sem confirmação. A partir desta sprint, esse atalho recusa a escrita até o operador informar o destino:

```
pnpm db:bootstrap -- --confirm-database <nome-do-banco>
```

O nome deve ser o do banco daquela instalação. `cds_Grafica` não é tratado como destino universal.

---

## 4. Comportamento de `--apply`

Fluxo:

1. Conectar.
2. Abrir transação somente leitura.
3. Identificar e exibir o destino efetivo.
4. Exigir confirmação coincidente com `current_database()`.
5. Encerrar a transação de leitura.
6. Abrir a transação de escrita, tomar o advisory lock e aplicar o bootstrap já existente: journal, checksums SHA-256, migrations pendentes e pós-check estrutural.

Apply sem confirmação, com confirmação vazia ou com nome incorreto não altera tabelas, journal nem estrutura.

Apply com confirmação correta em banco descartável concluiu as 25 migrations e manteve o pós-check estrutural.

---

## 5. Comportamento de `--check`

O `--check`:

- identifica o banco conectado e exibe database, usuário, schema, servidor, porta e versão;
- permanece em transação `READ ONLY`;
- continua validando journal, checksums, pendências e estrutura física;
- não pede confirmação de escrita;
- não altera banco, journal ou estrutura.

Nos testes, o snapshot do banco descartável permaneceu igual antes e depois de `--check`. No oficial, `pnpm db:check` aprovou `pendentes=0` e `estrutura=ok`.

---

## 6. Alterações no orquestrador

`scripts/install/orchestrate.mjs` deriva o database planejado de `DATABASE_URL` da role da aplicação, depois do provisionamento.

Antes do bootstrap:

- recusa `DATABASE_URL` sem nome de banco;
- se o provisionamento devolver `database`, recusa quando esse nome diverge do `DATABASE_URL`;
- chama o bootstrap com `--apply --schema <schema> --confirm-database <database planejado>`.

O bootstrap revalida esse nome contra `current_database()`. Se o `DATABASE_URL` apontar para outro banco, a escrita é recusada.

O dry-run continua sem provisionar, sem bootstrap, sem check e sem READY. O plano agora menciona `--confirm-database`.

A proteção não foi enfraquecida para manter o atalho antigo de `pnpm db:bootstrap`.

O cadastro definitivo de identidade do cliente no PostgreSQL não foi implementado.

---

## 7. Testes executados

PostgreSQL descartável local, criado pelo usuário `postgres` via `pgpass`. Antes de qualquer escrita, os testes comprovaram `current_database()` diferente de `cds_Grafica` e da `DATABASE_URL` oficial. SQLite não foi usado.

Bancos usados e removidos ao final: `cds_boot03_*`.

Comando:

```
node --test tests/db-bootstrap.test.mjs tests/instalacao-03-orchestrate.test.mjs tests/instalacao-03-orchestrate-integration.test.mjs
```

Resultado: 25 testes, 25 aprovados.

Cobertura pedida:

| # | Caso | Resultado |
|---|------|-----------|
| 1 | `--check` identifica o banco conectado | Aprovado. Saída com `database=<descartável>`, usuário, servidor, porta e PostgreSQL |
| 2 | `--check` continua READ ONLY | Aprovado. Snapshot igual antes e depois |
| 3 | `--apply` sem confirmação é recusado | Aprovado. Zero tabelas criadas |
| 4 | `--apply` com confirmação correta é aceito | Aprovado. 25 migrations |
| 5 | `--apply` com nome incorreto é recusado | Aprovado. Confirmação `cds_Grafica` recusada no descartável |
| 6 | Confirmação vazia é recusada | Aprovado. Valor vazio e flag sem valor |
| 7 | Banco de outro cliente não se confunde com o destino | Aprovado. Dois descartáveis; confirmar B conectado em A foi recusado |
| 8 | Orquestrador transmite a identidade esperada | Aprovado. Mock exige `database=cliente_A`; spawn com os mesmos argumentos do orquestrador aplicou no segundo descartável |
| 9 | `--dry-run` não realiza escrita | Aprovado. Sem READY novo; snapshot oficial inalterado |
| 10 | Falha de identificação interrompe a operação | Aprovado. Database inexistente interrompeu o bootstrap |
| 11 | Journal, checksums e pós-check estrutural continuam | Aprovado. Suíte estrutural da BOOTSTRAP-02 passou com confirmação |
| 12 | Nenhum teste escreve no banco oficial | Aprovado. Snapshot oficial idêntico antes e depois |

Também passaram:

- `tests/instalacao-04-ready-gate.test.mjs` — 10/10
- `pnpm typecheck`
- `pnpm db:check` no oficial

A integração end-to-end do orquestrador com `INSTALACAO02_ADMIN_URL` permaneceu com o impedimento já conhecido: a variável está ausente. O oficial não foi usado como descartável nessa integração.

---

## 8. Evidências de proteção do banco oficial

Snapshot READ ONLY antes dos testes, depois dos testes e depois de `pnpm db:check`:

| Momento | database | journal | última migration | vendas |
|---------|----------|---------|------------------|--------|
| Antes | `cds_Grafica` | 25 | `0024_pagamento_recebido_troco_ordem.sql` | 0 |
| Depois dos testes | `cds_Grafica` | 25 | `0024_pagamento_recebido_troco_ordem.sql` | 0 |
| Depois do check | `cds_Grafica` | 25 | `0024_pagamento_recebido_troco_ordem.sql` | 0 |

Identidade efetiva do oficial no check: `database=cds_Grafica`, `usuario=cds_grafica_app`, `127.0.0.1:5432`, PostgreSQL `19.0`.

Não foram executados no oficial: `pnpm db:bootstrap --apply`, `pnpm db:install` real, `DROP`, `TRUNCATE` ou `RESET`.

---

## 9. Limitações e pendências

- O cadastro persistente de identidade do cliente no PostgreSQL ficou fora desta sprint.
- `pnpm db:bootstrap` agora recusa até o operador passar `-- --confirm-database <nome>`.
- A instalação real ponta a ponta com senha administrativa e TTY continua dependente de homologação; `INSTALACAO02_ADMIN_URL` está ausente neste ambiente.
- O start desktop, o marcador READY e o backup pré-migration não foram alterados.
- `inet_server_addr()` pode ser nulo em socket Unix; neste laboratório Windows o valor efetivo foi `127.0.0.1/32`.

---

## 10. Veredito final

**APROVADO**

O bootstrap identifica o destino pela conexão PostgreSQL. `--apply` exige confirmação explícita coincidente com `current_database()`. Confirmação ausente, vazia ou incorreta bloqueia a escrita. `--check` continua somente leitura. O orquestrador passa o database planejado e o bootstrap revalida na conexão. Os bloqueios foram demonstrados em PostgreSQL descartável. O banco oficial permaneceu com journal 25, última `0024` e `vendas=0`.

Aguardo avaliação do Product Owner. A CG-DB-BOOTSTRAP-04 não foi iniciada.
