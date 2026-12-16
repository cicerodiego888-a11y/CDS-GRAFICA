# CG-ELECTRON-06B-01 — Diagnóstico do PC servidor de testes

**Data:** 2026-12-15  
**Tipo:** somente diagnóstico — **nenhuma correção automática**  
**Contexto PO:** PC atual = servidor central de testes; notebook = estação Electron (depois).  
**IP definido:** `192.168.0.14`  
**Arquitetura:** Notebook Electron → Next.js (`192.168.0.14:3000`) → PostgreSQL **local** neste PC.

---

## 1. Confirmação do IP `192.168.0.14`

| Item | Resultado |
|------|-----------|
| Interface | Wi-Fi 2 |
| IPv4 | **`192.168.0.14`** |
| Confere com IP aprovado pelo PO | **Sim** |

IP e porta **não** foram alterados nesta sprint.

---

## 2. Estado do PostgreSQL local

| Item | Resultado |
|------|-----------|
| Instalação | PostgreSQL **19** em `C:\Program Files\PostgreSQL\19\` |
| Data directory | `C:\Program Files\PostgreSQL\19\data` |
| `PG_VERSION` | `19` |
| `listen_addresses` | `*` (aceita conexões em todas as interfaces) |
| Porta | **5432** |
| Processo ativo | `postgres` PID **17792** (coincide com `postmaster.pid`; estado `ready`) |
| Serviço Windows `postgresql-x64-19` | Reporta **Stopped** / StartType Automatic — **inconsistente** com o postmaster ativo (a esclarecer operacionalmente; processo está servindo TCP) |
| TCP `127.0.0.1:5432` | **OK** |
| TCP `192.168.0.14:5432` | **OK** (Postgres alcançável na LAN deste host) |
| TCP `192.168.0.13:5432` | **Falha** (timeout) — host antigo da URL |

`pg_hba.conf` (leitura): autenticação `scram-sha-256` para local e LAN; há regras explícitas para databases `cds_grafica` e `cds_sistemas` na subnet `192.168.0.0/24`.

---

## 3. Nome exato dos bancos

### 3.1 Listagem via SQL

**Não concluída.** Tentativa somente-leitura com as credenciais da `DATABASE_URL` apontando para `127.0.0.1` retornou **falha de autenticação** (`28P01`) — a senha da URL **não** autentica no Postgres local. Sem senha válida local, `psql`/`pg` não listam `pg_database`.

### 3.2 Evidências indiretas (somente leitura)

| Evidência | Indício |
|-----------|---------|
| Diretórios em `data\base` | 5 OIDs (`1`, `4`, `5`, `16389`, `40960`) → tipicamente 3 templates/sistema + **2 databases de usuário** |
| `pg_hba.conf` | Referencia databases **`cds_grafica`** e **`cds_sistemas`** |
| Path da `DATABASE_URL` | Database **`cds_grafica`** |

### 3.3 Banco oficial `cds_Grafica`

| Forma | Situação |
|-------|----------|
| `cds_grafica` (minúsculo) | Alvo da URL e das regras `pg_hba`; **provável** database de usuário no cluster local (não confirmado por `SELECT` nesta sprint) |
| `cds_Grafica` (misto) | Nome histórico declarado; sem aspas no `CREATE DATABASE` o PG usa minúsculas. **Existência case-sensitive `"cds_Grafica"` não verificada** |

**Nenhum banco foi criado, excluído ou renomeado.**

---

## 4. Destino atual da `DATABASE_URL` (credenciais ocultas)

Arquivo: `.env.local` (presente).  
Variáveis de máquina `DATABASE_URL` / `CDS_SERVER_*`: **ausentes**.

| Campo | Valor (sem segredos) |
|-------|----------------------|
| Presente | Sim |
| Host | **`192.168.0.13`** |
| Porta | `5432` |
| Database | **`cds_grafica`** |
| Usuário | presente (oculto) |
| Senha | presente (oculta) |

**Divergência crítica:** a URL ainda aponta para **`192.168.0.13`**, enquanto o servidor de testes aprovado e o Postgres local estão em **`192.168.0.14`**.  
Conexão “as-configured”: **timeout**.  
Probe local com mesmas credenciais: **auth falhou** (senha da URL ≠ role local, ou role inexistente no cluster 19).

`DATABASE_URL` **não** foi alterada nesta sprint.

---

## 5. Estado do schema / migrations

| Verificação | Resultado |
|-------------|-----------|
| Consultas a `cds_schema_migrations` / `empresas` / contagem de tabelas | **Não executáveis** — sem autenticação válida no Postgres local com a URL atual |
| Bootstrap / migrations | **Não executados** (proibido) |

Schema oficial: **indeterminado** até haver `DATABASE_URL` válida para o cluster local (autorização do PO).

---

## 6. Estado do Next.js

| Item | Resultado |
|------|-----------|
| Build `.next` | Presente (`BUILD_ID` existe); `standalone` presente |
| Processo na porta 3000 | **Node** (Next `start-server.js`) — PID observado ~12144 |
| Config de bind (código) | `production-runner`: default host `0.0.0.0`, port `3000` |
| `next dev` no Electron | continua preso a `127.0.0.1` (só shell de desenvolvimento) — não é o servidor central |
| WinSW | **Não** instalado; `tools/winsw` ausente |
| Env `CDS_SERVER_HOST` / `PORT` | Não definidos na máquina |

---

## 7. Disponibilidade da porta 3000

| Probe | Resultado |
|-------|-----------|
| Listen | `::3000` (processo Node) — IPv4 LAN respondeu TCP em `192.168.0.14:3000` |
| TCP `127.0.0.1:3000` | **OK** |
| TCP `192.168.0.14:3000` | **OK** |
| HTTP `GET /api/health` (127.0.0.1 e .14) | **Timeout** |

**Interpretação:** a porta está ocupada e aceita TCP na LAN, mas `/api/health` **não completa** a tempo — coerente com o health acoplado ao Postgres (`select 1`) enquanto a `DATABASE_URL` aponta para host inacessível (`.13`).

Conflito: **não** há segundo listener disputando 3000/5432 além dos processos acima.

---

## 8. Firewall (somente inspeção — não modificado)

| Perfil | Enabled |
|--------|---------|
| Domain | **False** |
| Private | **False** |
| Public | **False** |

Perfis do Windows Firewall estão **desabilitados** neste PC → não bloqueiam LAN no momento.  
Regras específicas para 3000/5432: nenhuma regra inbound óbvia encontrada.  
**Atenção:** com firewall off e Postgres em `listen_addresses='*'`, a porta **5432 está alcançável na LAN** (`192.168.0.14:5432` TCP OK). Arquitetura exige que **estações usem só :3000**; expor 5432 às estações **não** é desejável (pendência de hardenização futura — **não** alterado aqui).

---

## 9. Pendências para o notebook acessar o servidor

1. **Autorizar** mudança de `DATABASE_URL` para o Postgres **local** deste PC (`127.0.0.1` ou `192.168.0.14`, database `cds_grafica`), com credenciais que autentiquem no cluster 19.  
2. Confirmar por SQL o nome exato do database e o estado do schema (ou autorizar bootstrap/migrations em sprint própria).  
3. Garantir Next central saudável: após DB alcançável, `GET http://192.168.0.14:3000/api/health` → `{"ok":true}`.  
4. No notebook: `CDS_ELECTRON_URL=http://192.168.0.14:3000` (ou `cds-station.json`); instalar/usar pacote Electron **só com autorização**.  
5. (Ops) Alinhar serviço Windows `postgresql-x64-19` com o postmaster realmente em execução.  
6. (Ops futura) Restringir 5432 à máquina local / não à LAN das estações; manter apenas 3000 para o notebook.  
7. WinSW opcional — fora desta sprint.

---

## 10. Próxima ação recomendada

**Aguardar auditoria e autorização do PO** para a sprint seguinte, tipicamente:

1. Atualizar `DATABASE_URL` (somente com autorização) para o PostgreSQL local em `192.168.0.14`.  
2. Validar login SQL + (se autorizado) `db:check` / schema.  
3. Validar `/api/health` em `http://192.168.0.14:3000`.  
4. Só então preparar a estação notebook (CG-ELECTRON-06B-xx de homologação).

---

## Resumo executivo

| Tema | Status |
|------|--------|
| IP servidor testes | **Confirmado** `192.168.0.14` |
| Postgres local 19 | **Ativo** na 5432 (LAN e loopback) |
| Database oficial | Evidência forte de **`cds_grafica`**; listagem SQL **bloqueada** por auth |
| `DATABASE_URL` | Ainda → **`192.168.0.13/cds_grafica`** (inacessível) |
| Schema | **Indeterminado** |
| Next :3000 | TCP OK na LAN; **health timeout** (DB remoto) |
| Firewall | Desligado (não alterado); 5432 exposto na LAN |

**Nenhuma migration, alteração de banco, firewall, WinSW, NSIS ou mudança de URL/IP/porta foi aplicada.**

Aguardando auditoria do Tech Lead e autorização do PO.
