# CG-BANCO-02 — Preparação do banco oficial

**Data:** 2026-12-15  
**Status:** **INTERROMPIDA na Etapa 1 (conexão)** — bootstrap e validação do banco oficial **não executados**.

---

## Veredito

A preparação do banco oficial **não foi concluída**. A `DATABASE_URL` aponta para `192.168.0.13:5432/cds_grafica`, mas o host **não responde na LAN**. O erro exato do cliente PostgreSQL foi:

```text
ERROR=timeout expired
```

Conforme a regra da sprint (“Se a conexão falhar, interromper antes do bootstrap”), **nenhum** `db:check` / `db:bootstrap` foi aplicado contra o alvo oficial. O IP **não** foi alterado por suposição.

---

## Etapa 1 — Conexão

### Inspeção de `.env.local` (sem credenciais)

| Campo | Valor |
|-------|--------|
| Protocolo | `postgresql` |
| Host | `192.168.0.13` |
| Porta | `5432` |
| Database (path) | `cds_grafica` |
| Usuário | `cds_grafica_app` |
| Senha | presente (não exibida) |
| `CDS_MODO` | ausente |

### Compatibilidade de nome: `cds_grafica` × `cds_Grafica`

- Configurado: `cds_grafica` (minúsculo).
- Nome declarado na sprint: `cds_Grafica`.
- No PostgreSQL, identificadores **sem aspas** são normalizados para minúsculas. Se o database foi criado como `CREATE DATABASE cds_Grafica` (sem aspas), o nome real é `cds_grafica` e **é compatível** com a URL.
- Incompatibilidade só ocorreria se o database tivesse sido criado com aspas (`"cds_Grafica"`), tornando o nome case-sensitive. Isso **não pôde ser confirmado** no servidor porque a conexão TCP não estabeleceu.

### Causa do timeout em `192.168.0.13`

Diagnóstico de rede a partir desta máquina (`192.168.0.14`, interface `Wi-Fi 2`, gateway `192.168.0.1`):

| Teste | Resultado |
|-------|-----------|
| TCP `192.168.0.13:5432` (3s) | **TIMEOUT** |
| `Test-NetConnection` porta 5432 | `TcpTestSucceeded: False`, `PingSucceeded: False` |
| Ping ICMP | timeout / “Host de destino inacessível” |
| Vizinho ARP/`Get-NetNeighbor` | `192.168.0.13` → `LinkLayerAddress 00-00-00-00-00-00`, **State: Unreachable** |
| ARP da subnet | hosts `.1`, `.2`, `.7`, `.8`, `.10` presentes; **`.13` ausente** |
| Cliente `pg` com a URL oficial | **`timeout expired`** (timeout de conexão 5s) |

**Conclusão:** o timeout **não** é falha de autenticação PostgreSQL nem de nome de database. O endereço `192.168.0.13` está **inacessível na camada de rede** (sem resolução ARP / host offline / fora desta rede / filtrado antes de TCP). Sem rota L2 até o host, a porta 5432 nunca é alcançada.

### Achado local (somente contexto — IP oficial **não** substituído)

- Há processo `postgres` (PID 17792) escutando em `0.0.0.0:5432` e `[::]:5432` **nesta máquina**.
- TCP para `127.0.0.1:5432` responde OK.
- Isso **não** autoriza redirecionar o bootstrap para localhost: a URL oficial permanece `192.168.0.13`, e a sprint proíbe trocar IP por suposição.

### Ação necessária antes de retomar

1. Garantir que o servidor PostgreSQL oficial esteja ligado em `192.168.0.13` **ou** corrigir a URL para o host real **com autorização explícita** (não feito nesta sprint).
2. Confirmar conectividade: ping/ARP e TCP 5432 a partir de `192.168.0.14`.
3. Só então repetir Etapas 2–4.

---

## Etapa 2 — Bootstrap

**Não executada.**

Comandos previstos (ainda pendentes):

```bash
pnpm db:check
pnpm db:bootstrap
pnpm db:check
```

Não houve confirmação de migrations `0000`–`0017` nem da tabela `cds_schema_migrations` no banco oficial.

---

## Etapa 3 — Testes

### Correção de código (feita)

Arquivo `tests/db-bootstrap.test.mjs`: a expectativa do journal, que parava em `0012_estoque_movimentacoes_custo.sql`, foi atualizada para o histórico real até `0017_classificacao_fiscal_legada.sql`:

- `0013_estoque_gerencial_independente.sql`
- `0014_fiscal_csc_segredos.sql`
- `0015_fiscal_certificado_a1.sql`
- `0016_fiscal_comunicacao_ambientes.sql`
- `0017_classificacao_fiscal_legada.sql`

### Execução dos testes específicos

**Não executada com sucesso neste ambiente oficial.**  
`test:db:bootstrap` exige `DATABASE_URL` em `127.0.0.1:5432/app_db` com usuário `postgres` (`assertOfficialDatabaseUrl`). A URL atual aponta para `192.168.0.13/cds_grafica` e falha na conexão; rodar o teste contra o alvo oficial quebraria a guarda do próprio teste e, de qualquer forma, não alcançaria o host.

### TypeScript

`pnpm typecheck` (`tsc --noEmit`): **aprovado** (exit 0).

---

## Etapa 4 — Validação de estrutura

**Não executada** (depende de conexão + bootstrap).

Pendências de aceite ainda abertas:

- existência de `empresas`, `usuarios` e demais tabelas das migrations;
- estrutura fiscal até `0017`;
- journal `cds_schema_migrations` com `0000`…`0017`.

---

## Aceite

| Critério | Estado |
|----------|--------|
| Banco preparado | **Não** |
| Migrations verificadas no oficial | **Não** |
| Testes aprovados (`test:db:bootstrap`) | **Não** (expectativa corrigida; execução bloqueada) |
| Relatório | Este arquivo |

**Aceite da sprint: NÃO ATINGIDO** — bloqueio de rede/host em `192.168.0.13`.

---

## Evidências de comando (resumo)

```text
# Probe oficial
host=192.168.0.13
port=5432
database=cds_grafica
user=cds_grafica_app
ERROR=timeout expired

# Rede
TCP_5432=TIMEOUT_3s
PingSucceeded=False / host inacessível
Neighbor 192.168.0.13 State=Unreachable

# Bootstrap oficial
(não iniciado — regra de interrupção)
```

---

## Próximo passo recomendado

Reabrir CG-BANCO-02 (ou CG-BANCO-02B) **somente após** `192.168.0.13:5432` responder (ou após autorização para atualizar `DATABASE_URL` para o host correto). Sequência então:

1. `pnpm db:check` → schema vazio  
2. `pnpm db:bootstrap` → `0000`…`0017` + `cds_schema_migrations`  
3. `pnpm db:check` → `pendentes=0`  
4. Validar tabelas `empresas` / `usuarios` / fiscal  
5. Executar `pnpm test:db:bootstrap` no ambiente de teste (`app_db`) e `pnpm typecheck`
