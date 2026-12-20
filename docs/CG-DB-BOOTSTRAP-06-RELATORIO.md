# CG-DB-BOOTSTRAP-06 — INSTALAÇÃO INDIVIDUAL E BANCO EXCLUSIVO POR CLIENTE

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Sprint:** banco PostgreSQL exclusivo por instalação  
**Status:** implementação concluída. Aguardando auditoria do Tech Lead.

Não houve `pnpm db:bootstrap --apply` no banco oficial, `pnpm db:install` real, instalação de cliente, DROP/TRUNCATE/RESET no oficial, alteração de PDV/fiscal/NFC-e/TEF/pagamentos, operação SEFAZ, SQLite nem mudança de schema Drizzle ou migrations. Nenhuma sprint seguinte foi iniciada.

---

## 1. Diagnóstico do fluxo anterior

Arquivos inspecionados nesta etapa:

- `scripts/install/orchestrate.mjs`
- `scripts/install/ready-gate.mjs`
- `scripts/install/postgres-provision.mjs`
- `scripts/db/bootstrap.mjs`
- `scripts/cds-start.mjs`
- `scripts/db/validate-desktop-start.mjs`
- `electron/local-backend.ts`
- `tests/instalacao-02-postgres-provision.test.mjs`
- `tests/instalacao-02-postgres-provision-integration.test.mjs`
- `tests/instalacao-03-orchestrate.test.mjs`
- `tests/instalacao-03-orchestrate-integration.test.mjs`
- `tests/instalacao-04-ready-gate.test.mjs`
- `tests/db-desktop-start.test.mjs`
- `docs/CG-DB-BOOTSTRAP-01-DIAGNOSTICO.md`

Achados antes da alteração:

1. **Como o nome do banco era definido.** O provisionador usava `--database` quando informado. Sem esse argumento, o padrão era `cds_Grafica`. O prompt interativo também sugeria `cds_Grafica`.
2. **Nome padrão compartilhado.** Sim. `DEFAULT_DATABASE = "cds_Grafica"` fazia novas instalações no mesmo servidor apontarem para o mesmo banco se o operador não escolhesse outro nome.
3. **Como o instalador verificava existência.** Consultava `pg_database` pelo nome. Se o nome existisse, a ação planejada era `preservar_database`.
4. **Reutilização de banco existente.** Sim. Um banco já existente com o nome solicitado era preservado e seguido, inclusive se já estivesse povoado. Não havia recusa por dados, journal ou dono.
5. **Prova de pertencimento.** Não existia. O READY guardava `database`, `host`, `port` e `appRole`. Não havia identificador persistente da instalação no banco nem no runtime. A CG-DB-BOOTSTRAP-03 identificava o destino efetivo da conexão; não comprovava que aquele banco pertencia à instalação em curso.
6. **Vínculo de `DATABASE_URL` e READY.** O orquestrador lia o banco da `DATABASE_URL` após o provisionamento, confirmava a role da aplicação e gravava esse nome no READY. O vínculo era pelo nome. Se o provisionamento tivesse reutilizado `cds_Grafica`, URL e READY apontariam para esse banco compartilhado.
7. **Testes antigos.** `plano: database existente preservado` e `apply: database já existente é preservado` confirmavam a política de reuso pelo nome. A integração real de provisionamento e do orquestrador continuava dependente de `INSTALACAO02_ADMIN_URL`, ausente neste laboratório. O READY oficial atual aponta para `cds_Grafica` e não contém `installId`.

Consequência: duas empresas no mesmo PostgreSQL podiam terminar no mesmo banco apenas porque o instalador aceitava o nome padrão ou o nome já existente.

---

## 2. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `scripts/install/install-identity.mjs` | Novo. `installId`, comentário `cds-install:<id>` e `runtime/install-identity.json` |
| `scripts/install/postgres-provision.mjs` | Remove o padrão `cds_Grafica`; exige nome exclusivo; inspeciona o banco real antes de qualquer operação estrutural; recusa banco alheio, povoado, com journal ou estrutura sem prova de propriedade; grava identidade após aceite |
| `scripts/install/orchestrate.mjs` | Encaminha `runtimeDir`/`envPath` ao provisionador; recusa divergência entre banco provisionado e `DATABASE_URL`; grava `installId` no READY quando o provisionamento o devolve |
| `scripts/db/validate-desktop-start.mjs` | Se o READY tiver `installId`, exige comentário do banco e identidade local correspondentes |
| `tests/instalacao-02-postgres-provision.test.mjs` | Atualiza reuso indevido; cobre recusa de povoado, journal, estrutura e nome ausente; cobre banco vazio destinado |
| `tests/instalacao-03-orchestrate.test.mjs` | READY passa a exigir `installId`; bootstrap recebe o banco planejado; recusa URL divergente |
| `tests/db-install-isolation.test.mjs` | Novo. Isolamento real em PostgreSQL descartável |
| `docs/CG-DB-BOOTSTRAP-06-RELATORIO.md` | Este relatório |

Não foram alterados: `scripts/install/ready-gate.mjs`, `scripts/db/bootstrap.mjs`, `scripts/cds-start.mjs`, `electron/local-backend.ts`, schema Drizzle e migrations.

A identidade reutiliza mecanismos já existentes: comentário nativo do database no PostgreSQL e arquivo local no runtime. Não foi criada tabela nova.

---

## 3. Estratégia de identificação individual

Cada instalação recebe um `installId` de 32 caracteres hexadecimais, gerado com `crypto.randomBytes(16)`.

Esse identificador é persistido em dois lugares, sem credencial:

1. Comentário do database: `COMMENT ON DATABASE ... IS 'cds-install:<installId>'`.
2. Arquivo local `install-identity.json` no runtime da instalação, com `installId`, `database`, `host` e `port`.

O nome do banco deixou de ter padrão compartilhado. Sem `--database` e sem `DATABASE_URL` prévia, o provisionamento recusa. O prompt pede “Nome exclusivo do database desta instalação”.

A role da aplicação continua sendo `cds_grafica_app`. O isolamento exigido nesta sprint é o do database, não o da role.

---

## 4. Como a propriedade do banco é comprovada

O instalador conecta no PostgreSQL real e, se o database já existir, lê o comentário e o conteúdo antes de `CREATE ROLE`, grants, escrita de `DATABASE_URL` ou bootstrap.

A reexecução da mesma instalação só é aceita quando as três provas coincidem:

- `installId` local;
- nome do database;
- comentário `cds-install:<installId>` no banco.

O nome sozinho não comprova propriedade.

No start desktop, se o READY contém `installId`, o validador da CG-DB-BOOTSTRAP-05 continua exigindo banco, usuário, schema, journal, checksum e estrutura. Além disso, o comentário do banco conectado precisa ser o `installId` do READY. Se existir identidade local, ela também precisa coincidir.

READY legado sem `installId` permanece no critério da CG-DB-BOOTSTRAP-05. Isso preserva o start do laboratório oficial, cujo READY atual não tem `installId` e cujo banco oficial não foi carimbado nesta sprint.

---

## 5. Como o instalador trata bancos existentes

A inspeção ocorre antes de qualquer operação estrutural. Regras:

| Estado do banco existente | Tratamento |
|---------------------------|------------|
| Comentário de outra instalação | Recusa |
| Dados, journal ou estrutura, sem prova de que pertence a esta instalação | Recusa |
| Propriedade não comprovável | Recusa |
| Vazio, comprovadamente sem tabelas de usuário e sem journal, e nome informado explicitamente | Pode seguir; em seguida recebe o comentário desta instalação |
| Mesma instalação, com identidade local, nome e comentário coincidentes | Reexecução permitida, sem apagar dados |

A recusa informa o motivo e orienta a escolher um banco exclusivo. O instalador não assume propriedade pelo nome, não reutiliza banco compartilhado e não executa `DROP DATABASE`, `TRUNCATE`, `RESET` nem limpeza de dados.

Banco vazio só avança depois da prova de vacuidade: zero `BASE TABLE` fora de `pg_catalog`/`information_schema` e ausência de `public.cds_schema_migrations`.

---

## 6. Como `DATABASE_URL` e READY são vinculados

1. O provisionador só grava `DATABASE_URL` depois de validar a conexão da aplicação em `current_database()` igual ao banco aceito.
2. O orquestrador relê a `DATABASE_URL` e aborta se o banco provisionado diferir do banco da URL. Nesse caso o bootstrap não começa e o READY não é gravado.
3. O bootstrap recebe `--confirm-database` com o banco planejado.
4. O READY só é escrito após check com `pendentes=0` e passa a incluir `installId` quando o provisionamento o devolveu.
5. O start desktop compara `DATABASE_URL`, READY, banco conectado e, quando houver `installId`, o comentário do banco.

O READY continua sem senha e sem `DATABASE_URL`.

---

## 7. Testes executados e resultados

PostgreSQL descartável com prefixos `cds_boot06*`, comprovado diferente de `cds_Grafica`. SQLite não foi usado. `DROP DATABASE` ocorreu somente na limpeza dos bancos descartáveis do teste, nunca no instalador e nunca no oficial.

```
node --test tests/db-install-isolation.test.mjs
node --test tests/instalacao-02-postgres-provision.test.mjs
```

Resultado do isolamento real: 1 teste, 1 aprovado. Resultado unitário do provisionador: 18/18.

| # | Caso | Resultado |
|---|------|-----------|
| 1 | Duas instalações recebem bancos distintos | Aprovado. `cds_boot06a_*` e `cds_boot06b_*` |
| 2 | Instalação A não utiliza o banco da instalação B | Aprovado. empresa gravada só em A; start cruzado bloqueado |
| 3 | Banco povoado de outra instalação é recusado | Aprovado. journal e `empresas` permaneceram iguais |
| 4 | Banco com journal de outra instalação é recusado | Aprovado. journal do descartável `cds_boot06j_*` inalterado |
| 5 | Banco com estrutura incompatível é recusado | Aprovado. tabela `estrutura_alheia` permaneceu |
| 6 | Banco vazio e destinado explicitamente pode seguir | Aprovado no provisionador com dublê PostgreSQL. No PostgreSQL real, o dry-run não recusou o vazio por propriedade; o apply completo neste laboratório esbarra na role compartilhada sem senha recuperável |
| 7 | Nome igual não comprova propriedade | Aprovado. instalação B pediu o nome do banco A e foi recusada; dados de A intactos. Start com o mesmo banco e `installId` alheio também bloqueou |
| 8 | `DATABASE_URL` final aponta para o banco correto | Aprovado. URLs de A e B têm nomes distintos; orquestrador recusa URL divergente do banco provisionado; dublê grava a URL do banco criado |
| 9 | READY registra a identidade do banco correto | Aprovado. READY de A/B com `database` e `installId` próprios; orquestrador grava o `installId` devolvido pelo provisionamento |
| 10 | Start desktop aceita o banco da própria instalação | Aprovado. start A e start B retornaram ok |
| 11 | Start desktop bloqueia banco de outra instalação | Aprovado. `BANCO_DIVERGENTE` no cruzamento de URL/READY e no `installId` alheio |
| 12 | Nenhum cenário apaga ou altera dados de outra instalação | Aprovado. após as recusas, dados, journal e estrutura alheios permaneceram |
| 13 | Nenhum cenário altera o banco oficial | Aprovado. snapshot `READ ONLY` idêntico; `cds_Grafica` sem comentário `cds-install:` |

Regressões:

- `pnpm typecheck` — aprovado
- `pnpm electron:typecheck` — aprovado
- `tests/instalacao-03-orchestrate.test.mjs` — aprovado
- `tests/instalacao-04-ready-gate.test.mjs` — 10/10
- `tests/db-desktop-start.test.mjs` — aprovado
- `tests/instalacao-05f-desktop.test.mjs` — aprovado
- `tests/instalacao-05g-e2e-desktop.test.mjs` — aprovado
- `pnpm db:check` no oficial — `database=cds_Grafica`, `pendentes=0`, `estrutura=ok`

A integração `INSTALACAO02_ADMIN_URL` continua ausente. Esses dois testes registraram o impedimento e não usaram o oficial como descartável.

---

## 8. Evidências de isolamento entre instalações

No teste real:

- A recebeu uma linha em `empresas` (`Cliente A`); B permaneceu com zero empresas.
- O start de A validou `database` de A; o start de B validou `database` de B.
- Start com URL de A e READY de B, e start com URL de B e READY de A, retornaram `BANCO_DIVERGENTE`.
- Start no banco A com READY cujo `installId` era o de B retornou que o banco conectado não pertence a esta instalação.
- Tentativa de provisionar o banco povoado, o banco com journal e o banco com estrutura alheia foi recusada antes de alterar esses bancos.
- Tentativa de B usar o nome do banco A foi recusada porque o comentário já pertencia a A.

Ao final, `SELECT datname FROM pg_database WHERE datname LIKE 'cds_boot06%'` retornou lista vazia.

---

## 9. Banco oficial

O oficial `cds_Grafica` foi apenas lido.

`pnpm db:check`:

```
Destino efetivo: database=cds_Grafica; usuario=cds_grafica_app; schema=public; servidor=127.0.0.1/32; porta=5432; PostgreSQL=19.0.
Schema public: inicializado; pendentes=0; estrutura=ok; PostgreSQL 19.0.
```

Leitura administrativa `READ ONLY` após os testes: comentário de `cds_Grafica` vazio. O READY oficial permanece sem `installId`. Não foi criado `runtime/install-identity.json` no runtime do projeto.

Não houve apply, install real, DROP, TRUNCATE ou RESET no oficial.

---

## 10. Limitações e ressalvas

- Neste laboratório a role `cds_grafica_app` já existe e a senha da aplicação não está disponível para um `.env` novo. Por isso o apply completo de um provisionamento novo, inclusive em banco vazio descartável, aborta depois da prova de propriedade, com recusa de rotação automática de senha. A recusa de banco alheio ocorre antes desse aborto. O apply de banco vazio destinado foi comprovado com dublê PostgreSQL.
- A integração ponta a ponta do orquestrador continua impedida pela ausência de `INSTALACAO02_ADMIN_URL`.
- O READY e o banco oficiais deste laboratório não foram carimbados com `installId`. O start oficial segue a validação da CG-DB-BOOTSTRAP-05 até uma instalação controlada futura.
- O READY-GATE do serviço continua comparando nome do banco e role. A prova adicional por `installId` foi aplicada no provisionador, no orquestrador e no start desktop.
- A role da aplicação permanece compartilhada no servidor. O isolamento desta sprint é por database.
- Bancos já existentes de clientes reais não foram inspecionados nem alterados.

---

## 11. Veredito técnico

**APROVADO**

Cada instalação passa a exigir nome de banco próprio. Banco existente só é aceito com prova de propriedade ou com vacuidade comprovada e destino explícito. Banco povoado, com journal, com estrutura alheia ou pertencente a outra instalação é recusado, sem operação destrutiva. `DATABASE_URL`, READY e start desktop ficam vinculados ao banco da instalação. Os testes em PostgreSQL descartável passaram. O banco oficial permaneceu inalterado.

Aguardo auditoria do Tech Lead. Nenhuma sprint seguinte foi iniciada.
