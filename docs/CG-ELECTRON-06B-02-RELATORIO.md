# CG-ELECTRON-06B-02 — Relatório: conexão com o banco oficial de testes

**Data:** 2026-12-15  
**Servidor:** `192.168.0.14`  
**PostgreSQL:** 19 / porta `5432`  
**Banco autorizado:** `cds_Grafica`  
**Destino da aplicação:** `127.0.0.1:5432`  
**Status:** **CONCLUÍDA** (sem bootstrap/migrations) — aguardar auditoria do Tech Lead e aprovação do PO

---

## Resumo da retomada autorizada

A autenticação administrativa local (`pgpass` + `psql -w -U postgres -d cds_Grafica`) funcionou nos processos do Cursor.

A role exclusiva `cds_grafica_app` já existia. A senha anterior da URL **não** autenticava neste cluster; a senha da role de aplicação foi **rotacionada** e gravada somente em `.env.local`. A senha de `postgres` **não** foi alterada.

`DATABASE_URL` aponta agora para `127.0.0.1:5432/cds_Grafica`. Autenticação da aplicação OK. `pnpm db:check` (somente leitura) confirmou schema vazio. `/api/health` retornou `{"ok":true}`.

---

## Etapa 1 — Diagnóstico SQL (admin)

Autenticação do Cursor: **OK** (`current_database=cds_Grafica`, `current_user=postgres`).  
Consultas ao catálogo `postgres` (database de manutenção) **não** estão cobertas pelo `pgpass` atual (entrada amarrada a `cds_Grafica`); as consultas foram feitas **a partir de** `cds_Grafica`.

### Bancos (não-template)

| datname | owner | datallowconn |
|---------|-------|--------------|
| `b7_solar` | `b7` | sim |
| **`cds_Grafica`** | `postgres` | sim |
| `postgres` | `postgres` | sim |

Nome exato confirmado: **`cds_Grafica`** (case-sensitive). Não existe `cds_grafica` em minúsculas neste cluster.

### Roles (flags; sem hashes)

| Role | SUPERUSER | CREATEDB | CREATEROLE | LOGIN |
|------|-----------|----------|------------|-------|
| `postgres` | t | t | t | t |
| **`cds_grafica_app`** | **f** | **f** | **f** | **t** |
| `b7` | f | f | f | t |
| demais | roles internas `pg_*` | — | — | — |

### Schema `public`

| Verificação | Resultado |
|-------------|-----------|
| Tabelas de usuário (`BASE TABLE`) | **0** |
| `cds_schema_migrations` | **não existe** |
| ACL `public` | `pg_database_owner=UC`; `PUBLIC=U`; `cds_grafica_app=UC` |

Nenhuma tabela foi criada nesta sprint. O schema permanece vazio.

---

## Etapa 2 — Credencial da aplicação

| Item | Resultado |
|------|-----------|
| Role | `cds_grafica_app` (**já existia**) |
| SUPERUSER / CREATEDB / CREATEROLE | **não** concedidos (permanecem false) |
| LOGIN | mantido |
| Senha de `postgres` | **não alterada** |
| Senha de `cds_grafica_app` | **rotacionada** (não impressa) |
| Privilégios | `CONNECT` no database `cds_Grafica`; `USAGE` em `public` (já possuía também `CREATE` em `public` — grant pré-existente, não ampliado) |
| Isolamento CONNECT | `cds_grafica_app` ainda herda CONNECT em `b7_solar`/`postgres` via privilégio padrão `PUBLIC` — **não** revogado (evitaria impacto em outros usos; restrição de superfície pode ser etapa própria) |

Credencial nova armazenada **somente** em `.env.local` (arquivo ignorado pelo git).

---

## Etapa 3 — `DATABASE_URL`

Arquivo: `.env.local`  
Parâmetros extras anteriores: nenhum (`search` vazio).

Forma redigida:

```text
postgresql://cds_grafica_app:***@127.0.0.1:5432/cds_Grafica
```

| Campo | Valor |
|-------|--------|
| Host | `127.0.0.1` |
| Porta | `5432` |
| Database | `cds_Grafica` |
| Usuário | `cds_grafica_app` (nome de role; senha oculta) |

---

## Etapa 4 — Testes

| Teste | Resultado |
|-------|-----------|
| Autenticação da aplicação | **OK** — `current_database=cds_Grafica`, `current_user=cds_grafica_app` |
| `pnpm db:check` | **Somente leitura** (`SET TRANSACTION READ ONLY` + `ROLLBACK` no código). Saída: `Schema public: vazio; pronto para bootstrap (sem alteracoes).` Exit 0 |
| `GET http://127.0.0.1:3000/api/health` | **200** `{"ok":true}` |
| `GET http://192.168.0.14:3000/api/health` | **200** `{"ok":true}` |

Para o health reler `.env.local`, o `next dev` que já estava na porta 3000 foi reiniciado (`pnpm dev`). WinSW **não** foi usado.

`db:bootstrap` / migrations: **não executados**.

---

## Arquivos alterados

| Arquivo | Alteração |
|---------|-----------|
| `.env.local` | `DATABASE_URL` local com credencial da aplicação (não versionado) |
| `docs/CG-ELECTRON-06B-02-RELATORIO.md` | Este relatório |

Nenhum código de aplicação, `pg_hba.conf` ou firewall foi alterado.

---

## Integridade

- Bancos existentes preservados (`b7_solar`, `cds_Grafica`, `postgres`)  
- Nenhuma migration / bootstrap  
- Nenhuma tabela criada  
- Nenhum dado de negócio alterado (schema continua vazio)  
- IP e porta oficiais inalterados  
- WinSW / Electron no notebook / fiscal: não executados  
- Porta 5432: sem liberação adicional para estações  
- Credenciais: não constam neste relatório  

---

## Pendências restantes

1. Schema `public` **vazio** — login/app completo exige bootstrap/migrations **em sprint autorizada**.  
2. Health `ok:true` confirma `select 1` no banco; **não** prova schema comercial.  
3. CONNECT residual via `PUBLIC` em outros databases — endurecer só com autorização.  
4. Restrição LAN da porta 5432 — etapa própria.  
5. Homologação do notebook Electron → `http://192.168.0.14:3000` — sprint seguinte, com autorização.  
6. Serviço Windows do Postgres ainda reportava `Stopped` em diagnósticos anteriores enquanto o postmaster atendia 5432 — acompanhar operacionalmente.

---

## Parecer

Conexão da aplicação ao banco oficial de testes **estabelecida** no PostgreSQL local, com health OK. Schema ainda vazio; bootstrap permanece bloqueado até autorização específica.

**Aguardando auditoria do Tech Lead e aprovação do PO.**
