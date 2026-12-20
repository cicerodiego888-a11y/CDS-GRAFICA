# CG-DB-BOOTSTRAP-06-R1 — VALIDAÇÃO REAL DO PROVISIONAMENTO INDIVIDUAL

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Sprint de origem:** CG-DB-BOOTSTRAP-06  
**Status:** validação real concluída. Aguardando auditoria do Tech Lead.

Não houve instalação real de cliente, alteração do banco oficial, `pnpm db:bootstrap --apply` no oficial, rotação de senha de role existente, mudança de PDV/fiscal/NFC-e/TEF/pagamentos, operação SEFAZ, SQLite nem alteração de migrations ou schema Drizzle. A CG-NFCE-65-13 não foi iniciada.

---

## 1. Causa do impedimento anterior

Na CG-DB-BOOTSTRAP-06 o fluxo real parou por duas razões objetivas:

1. **Role de aplicação compartilhada no cluster oficial.** `scripts/install/postgres-provision.mjs` usa `APP_ROLE = "cds_grafica_app"`. No laboratório essa role já existia. Sem senha recuperável em um `.env.local` novo, o provisionador abortava com recusa de rotação automática. Isso ocorria depois da prova de propriedade, inclusive para banco vazio.
2. **`INSTALACAO02_ADMIN_URL` ausente.** Os testes de integração de provisionamento e do orquestrador recusavam seguir sem essa URL e não usavam `cds_Grafica` como descartável. A CG-DB-BOOTSTRAP-06 comprovou recusas e isolamento de start em bancos descartáveis do cluster oficial, mas não concluiu `CREATE DATABASE` + `CREATE ROLE` + bootstrap + READY pelo orquestrador.

Credenciais necessárias para o fluxo real:

- usuário administrativo com `CREATEDB`/`CREATEROLE`, senha só em memória;
- role de aplicação `cds_grafica_app` com senha gerada na primeira criação;
- `DATABASE_URL` da aplicação para bootstrap, check, READY, start desktop e READY-GATE.

Como testar sem reutilizar o oficial:

- subir cluster PostgreSQL descartável com `initdb`, em porta distinta de `5432`;
- criar administrador de teste próprio nesse cluster;
- deixar o provisionador criar `cds_grafica_app` nesse cluster vazio, sem tocar a role oficial.

A integração ponta a ponta usa `orquestrarInstalacao`: provision → bootstrap `--apply --confirm-database` → check → READY.

READY-GATE antes desta R1: comparava database, host, porta e role do READY com a `DATABASE_URL`, conectava e executava `db:check`. Não lia `installId` nem o comentário do banco. Um READY com nome coincidente ainda podia aceitar o serviço sem comprovar a instalação dona.

---

## 2. Ambiente PostgreSQL descartável

Foram usados os binários locais `C:\Program Files\PostgreSQL\19\bin` (`initdb`, `pg_ctl`, `pg_isready`). Não houve Docker.

| Instalação | Cluster | Porta | Administrador de teste | Database | Role app |
|------------|---------|-------|------------------------|----------|----------|
| A | `initdb` próprio, `listen_addresses=127.0.0.1` | 55432 | `cds_r1_admin` | `cds_r1_a_*` | `cds_grafica_app` criada no cluster A |
| B | `initdb` próprio, `listen_addresses=127.0.0.1` | 55433 | `cds_r1_admin` | `cds_r1_b_*` | `cds_grafica_app` criada no cluster B |

Dois clusters foram usados para que cada instalação vazia pudesse criar a role de aplicação sem reutilizar senha e sem rotacionar role existente. Senhas administrativas foram geradas no teste e não são as do ambiente oficial. Os clusters não continham `cds_Grafica`.

A limpeza parou cada cluster com `pg_ctl stop` e removeu o diretório temporário criado pelo próprio teste. Não houve `DROP DATABASE` no cluster oficial.

A `DATABASE_URL` oficial foi usada somente em transação `READ ONLY` para comprovar que `cds_Grafica` permaneceu inalterado. Ela não alimentou provisionamento, bootstrap nem READY do teste.

---

## 3. Arquivos inspecionados e modificados

Inspecionados:

- `scripts/install/postgres-provision.mjs`
- `scripts/install/orchestrate.mjs`
- `scripts/install/install-identity.mjs`
- `scripts/install/ready-gate.mjs`
- `scripts/db/validate-desktop-start.mjs`
- `scripts/db/bootstrap.mjs`
- `scripts/server/production-runner.mjs`
- `tests/instalacao-02-postgres-provision.test.mjs`
- `tests/instalacao-02-postgres-provision-integration.test.mjs`
- `tests/instalacao-03-orchestrate.test.mjs`
- `tests/instalacao-03-orchestrate-integration.test.mjs`
- `tests/instalacao-04-ready-gate.test.mjs`

Modificados nesta R1:

| Arquivo | Alteração |
|---------|-----------|
| `scripts/install/ready-gate.mjs` | Se o READY tiver `installId`, confere comentário do banco e identidade local, em leitura |
| `tests/instalacao-04-ready-gate.test.mjs` | Recusa serviço quando o `installId` não pertence à instalação |
| `tests/db-bootstrap-06-r1.test.mjs` | Fluxo real A/B em clusters descartáveis |
| `docs/CG-DB-BOOTSTRAP-06-R1-RELATORIO.md` | Este relatório |

O provisionador, o orquestrador e o start desktop da CG-DB-BOOTSTRAP-06 foram reutilizados. Journal, checksum e estrutura continuam a cargo de `db:check`, já chamado pelo READY-GATE. Não houve duplicação dessas validações.

---

## 4. Fluxo completo executado

Para cada instalação, o teste chamou o orquestrador real:

1. Provisionar banco vazio com nome exclusivo.
2. Confirmar `COMMENT ON DATABASE` = `cds-install:<installId>`.
3. Confirmar `install-identity.json` no runtime isolado.
4. Confirmar `DATABASE_URL` com role `cds_grafica_app`, porta do cluster e database da instalação.
5. Bootstrap no banco descartável com `--confirm-database`.
6. Check de journal, checksums e estrutura pelo orquestrador.
7. READY com `database` e `installId`.
8. Start desktop e READY-GATE com `CDS_REQUIRE_DB_READY=1`.
9. Repetir em B com outro cluster, outro banco e outro `installId`.
10. Cruzar URL, READY, runtime, `installId` e tentativa de reprovisionar o banco de A.

O teste real não foi substituído por dublê. A execução `node --test tests/db-bootstrap-06-r1.test.mjs` aprovou o fluxo.

Evidência da última reexecução conjunta:

```
Cluster A 127.0.0.1:55432 db=cds_r1_a_dc9c8c
Cluster B 127.0.0.1:55433 db=cds_r1_b_985678
```

---

## 5. Evidências de A e B

Instalação A:

- `databaseCriado=true` e `roleCriada=true`;
- `installId` com 32 hexadecimais;
- comentário do banco igual a `cds-install:<installId A>`;
- `install-identity.json` com o mesmo `installId` e database `cds_r1_a_*`;
- `DATABASE_URL` apontando para esse database na porta 55432;
- journal presente após bootstrap;
- linha `Cliente R1 A` gravada em `empresas`;
- start desktop e READY-GATE aceitaram A.

Instalação B:

- database `cds_r1_b_*` na porta 55433;
- `installId` diferente do de A;
- READY e identidade local coerentes com B;
- `empresas` de B permaneceu vazia;
- start desktop e READY-GATE aceitaram B.

---

## 6. Resultados de cruzamento

| Tentativa | Resultado |
|-----------|-----------|
| Start com `.env` de A e runtime/READY de B | Bloqueado |
| Start com `.env` de B e runtime/READY de A | Bloqueado |
| Start com READY de A e `DATABASE_URL` de B | Bloqueado |
| Start no banco A com READY/`installId` de B | Bloqueado: banco não pertence a esta instalação |
| READY-GATE com URL de B e READY de A | `IDENTIDADE_INCOMPATIVEL` |
| READY-GATE no banco A com `installId` de B | `IDENTIDADE_INCOMPATIVEL` |
| Novo provisionamento sobre o banco já instalado de A | Recusado |
| Dados de A após a recusa | `Cliente R1 A` preservado |

Nenhum cruzamento apagou journal, identidade ou dados da outra instalação.

---

## 7. READY-GATE do serviço

A avaliação concluiu que a verificação de `installId` era necessária. Sem ela, o gate aceitava READY e URL com o mesmo nome de banco sem ler o comentário `cds-install:`.

Implementação: `verificarInstallIdDoServico`. Quando o READY tem `installId`, o gate:

1. conecta em `READ ONLY`;
2. lê `current_database()`, `current_user` e o comentário do database;
3. exige comentário igual ao `installId` do READY;
4. se existir `install-identity.json`, exige o mesmo `installId` e database.

READY legado sem `installId` continua no critério anterior. Isso preserva o serviço/laboratório oficial, cujo READY atual não tem `installId`.

O runner de serviço com gate ativo não aceita mais silenciosamente um banco de outra instalação quando o READY já registra `installId`.

---

## 8. Testes e regressões

- `node --test tests/db-bootstrap-06-r1.test.mjs` — aprovado, inclusive na reexecução conjunta
- `tests/instalacao-04-ready-gate.test.mjs` — aprovado, com o novo caso de `installId`
- `tests/instalacao-03-orchestrate.test.mjs` — aprovado
- `tests/instalacao-02-postgres-provision.test.mjs` — aprovado
- `tests/db-desktop-start.test.mjs` — aprovado
- `tests/db-install-isolation.test.mjs` — aprovado
- `tests/instalacao-05f-desktop.test.mjs` — aprovado
- `pnpm typecheck` — aprovado
- `pnpm electron:typecheck` — aprovado
- `pnpm db:check` no oficial — `database=cds_Grafica`, `pendentes=0`, `estrutura=ok`

Bateria conjunta final: 55/55.

---

## 9. Banco oficial

O oficial não foi ambiente de teste.

`pnpm db:check`:

```
Destino efetivo: database=cds_Grafica; usuario=cds_grafica_app; schema=public; servidor=127.0.0.1/32; porta=5432; PostgreSQL=19.0.
Schema public: inicializado; pendentes=0; estrutura=ok; PostgreSQL 19.0.
```

O teste R1 comparou snapshot `READ ONLY` do oficial antes e depois: journal, contagem de `vendas` e comentário do database. O READY oficial permanece apontando para `cds_Grafica`, sem `installId`. Não foi criado `runtime/install-identity.json` no runtime do projeto.

A role oficial `cds_grafica_app` não foi rotacionada.

---

## 10. Limitações restantes

- No cluster oficial do laboratório, a role `cds_grafica_app` continua compartilhada. Uma segunda instalação nesse mesmo cluster ainda depende de senha recuperável e não rotaciona a role. A R1 comprovou o fluxo completo em clusters descartáveis independentes, equivalentes a instalações com PostgreSQL próprio.
- O READY oficial deste laboratório ainda não tem `installId`. Gate e start oficiais seguem o critério legado até uma instalação controlada futura.
- `INSTALACAO02_ADMIN_URL` continua ausente. A integração R1 não dependeu dessa variável.
- Dois clientes no mesmo cluster oficial continuam compartilhando a role de aplicação; o isolamento comprovado é o do database e do `installId`.

---

## 11. Veredito técnico

**APROVADO**

O provisionamento real de banco vazio foi concluído em PostgreSQL descartável. A e B receberam databases e `installId` distintos. `DATABASE_URL`, identidade local, comentário do banco e READY ficaram coerentes. Bootstrap, start desktop e READY-GATE aceitaram somente a instalação correta. Cruzamentos e reuso indevido foram bloqueados. Dados de A foram preservados. O banco oficial permaneceu inalterado.

Aguardo auditoria do Tech Lead. A CG-NFCE-65-13 não foi iniciada.
