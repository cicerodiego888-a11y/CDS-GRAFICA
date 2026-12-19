# CG-INSTALACAO-05B — Isolamento do ambiente de homologação

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Tipo:** somente diagnóstico (sem escrita PG, sem provision, sem alteração de `.env.local`, sem WinSW, sem mudança de código)  
**Homologação E2E:** **não executada / não aprovada** nesta sprint  
**Próxima sprint (06):** **não iniciada**

---

## 1. Estado atual do lab (sem segredos)

Inspeção somente leitura de `.env.local` via `scripts/install/homolog-05b-env-meta.mjs`:

| Item | Valor |
|------|--------|
| `.env.local` | presente |
| Chaves | apenas `DATABASE_URL` |
| Host | `127.0.0.1` |
| Porta | `5432` |
| Database | `cds_Grafica` |
| Role | `cds_grafica_app` |
| Senha / URL completa | **não exibidas** |

Conexão operacional atual do CDS Gráfica = banco oficial `cds_Grafica`.

---

## 2. Como `db:install` obtém e grava `DATABASE_URL`

Fluxo (`package.json` → `db:install` → `scripts/install/orchestrate.mjs`):

```text
pnpm db:install [args]
  │
  ├─ 1. (apply) invalida READY em --runtime-dir (default: runtime/install-ready.json)
  ├─ 2. postgres-provision.mjs
  │      • senha admin: prompt TTY (memória)
  │      • lê DATABASE_URL do --env-file (default: .env.local)
  │      • cria DB/role se necessário
  │      • grava/atualiza DATABASE_URL da role app no mesmo --env-file
  ├─ 3. lê DATABASE_URL do --env-file
  ├─ 4. spawn bootstrap.mjs --apply com env.DATABASE_URL = URL do env-file
  ├─ 5. spawn bootstrap.mjs --check (mesma URL)
  └─ 6. grava install-ready.json no --runtime-dir
```

### Obtenção

| Etapa | Fonte |
|-------|--------|
| Provision | Arquivo `--env-file` (padrão `.env.local`) + parâmetros CLI (`--host`, `--port`, `--database`, `--admin-user`) + senha admin TTY |
| Bootstrap / check (via orquestrador) | `DATABASE_URL` lida do mesmo `--env-file`, injetada no `process.env` do filho |
| `bootstrap.mjs` isolado (`pnpm db:bootstrap` / `db:check`) | `dotenv` carrega **sempre** `.env.local` na raiz; sobrescrito só se `DATABASE_URL` já existir no ambiente |

### Gravação

`postgres-provision.mjs` faz `upsert` de `DATABASE_URL` no `--env-file` quando a URL existente **não** é compatível com o alvo (mesmo host/porta/database/role) e não há conflito de “outra instalação”.

Compatibilidade exigida: host + port + **nome do database** + usuário `cds_grafica_app`.

---

## 3. `--database cds_inst05_lab` altera `.env.local`?

### Sem `--env-file` (usa `.env.local` atual → `cds_Grafica`)

| Resultado | Detalhe |
|-----------|---------|
| Escrita em `.env.local` | **Não** — o provisionador detecta URL conflitante e **aborta** com: *“DATABASE_URL existente aponta para outro host/banco/usuário. Não misturar instalações.”* |
| Efeito colateral grave | Em modo `apply`, o orquestrador **apaga primeiro** `runtime/install-ready.json` (default). Mesmo que o provision aborte em seguida, o **READY oficial some**. |

**Conclusão:** `pnpm db:install --database cds_inst05_lab` **sem isolamento de runtime** é inseguro para o lab atual: não sobrescreve a URL oficial, mas **pode invalidar o READY oficial**.

### Com `--env-file` apontando a outro arquivo

`.env.local` **não é lido nem escrito** pelo provision/orquestrador (desde que `--env-file` seja passado e propagado). A gravação de `DATABASE_URL` ocorre só no arquivo alternativo.

---

## 4. Como preservar integralmente a `DATABASE_URL` atual

1. **Não** executar `db:install` / `db:provision` apply sem `--env-file` distinto.  
2. **Não** apontar `--env-file` para `.env.local` na homologação.  
3. Usar **`--runtime-dir` distinto** de `runtime` para não apagar `runtime/install-ready.json`.  
4. Não editar `.env.local` manualmente durante a homologação.  
5. Não rodar `pnpm db:bootstrap` / `db:check` “soltos” se a intenção for o banco lab — eles leem `.env.local` por padrão.

Preservação comprovada pelo desenho atual: conflito de URL → abort **antes** de `escreverEnvLocalAtomico` no arquivo alvo; o risco residual é o READY default, não a URL — daí o `--runtime-dir` isolado ser obrigatório.

---

## 5. Suporte a arquivo de ambiente alternativo

| Comando | Flag | Comportamento |
|---------|------|----------------|
| `pnpm db:provision` | `--env-file <caminho>` | Lê/grava `DATABASE_URL` nesse arquivo |
| `pnpm db:install` | `--env-file <caminho>` | Propaga ao provision; bootstrap/check usam a URL desse arquivo; READY em `--runtime-dir` |
| `pnpm db:install` | `--runtime-dir <dir>` | READY + lock de instalação nesse diretório |
| `pnpm db:bootstrap` / `db:check` | *(sem flag de env-file)* | Sempre `.env.local`, salvo `DATABASE_URL` já exportada no ambiente |

**Sim:** há suporte oficial a env alternativo via `--env-file` no fluxo de instalação.  
**Não:** `bootstrap.mjs` CLI sozinho não tem `--env-file`; o isolamento correto é pelo orquestrador.

---

## 6. Forma mais segura de homologar (isolamento)

### Estratégia recomendada

| Camada | Oficial (intacto) | Homologação |
|--------|-------------------|-------------|
| Env | `.env.local` → `cds_Grafica` | `.env.homolog.inst05` (fora do uso diário do app) |
| READY | `runtime/install-ready.json` | `runtime/homolog-inst05/install-ready.json` |
| Database | `cds_Grafica` | `cds_inst05_lab` (nome ≠ oficial) |
| Role | `cds_grafica_app` | mesma role no cluster **ou** cluster PG descartável |

### Atenção: role compartilhada no mesmo cluster

No lab atual a role `cds_grafica_app` **já existe**. Se `.env.homolog.inst05` nascer **vazio**:

- provision tenta criar/usar a role;
- role existe sem senha recuperável no env homolog → **abort** (`abortar_senha_irrecuperavel`);
- **não** rotaciona senha (correto).

Opções seguras (operador local; **sem** colar senha no chat):

1. **Preferível — cluster/instância PG descartável** sem a role: env homolog vazio; provision cria role + senha só no `.env.homolog.inst05`.  
2. **Mesmo cluster:** pré-popular `.env.homolog.inst05` com `DATABASE_URL` da role app apontando para **`cds_inst05_lab`**, reutilizando a senha app que o operador já tem em `.env.local` (cópia local privada). Assim a URL é “compatível” com `--database cds_inst05_lab`, a senha é recuperável e o provisionador **não** sobrescreve `.env.local`.  
3. Nunca usar senha **administrativa** em arquivo/env/chat.

### O que não fazer

```text
# PERIGOSO no lab atual (apaga READY oficial; depois aborta no conflito de URL)
pnpm db:install --database cds_inst05_lab

# PERIGOSO (grava/altera .env.local se não houver conflito — ou mistura instalações)
pnpm db:install --database cds_inst05_lab --env-file .env.local
```

---

## 7. Comandos exatos para a homologação posterior (CG-INSTALACAO-05)

Pré-requisitos (da 05A): admin PG via TTY; WinSW só se for provar serviço; banco ≠ `cds_Grafica`.

### 7.1 Preparar artefatos isolados (operador)

```powershell
# Na raiz do repo — não sobrescreve .env.local
New-Item -ItemType Directory -Force -Path runtime\homolog-inst05 | Out-Null

# Criar env homolog VAZIO se for cluster descartável sem a role app:
#   New-Item -ItemType File -Force -Path .env.homolog.inst05
#
# OU, no mesmo cluster (role já existe): copiar localmente DATABASE_URL de .env.local
# para .env.homolog.inst05 e ajustar SOMENTE o path do database para /cds_inst05_lab
# (feito pelo operador; não versionar; não colar senha em chat).
```

Garantir que `.env.homolog.inst05` esteja no ignore local / não commitado.

### 7.2 Instalação isolada (TTY)

```powershell
pnpm db:install `
  --host 127.0.0.1 `
  --port 5432 `
  --database cds_inst05_lab `
  --admin-user postgres `
  --env-file .env.homolog.inst05 `
  --runtime-dir runtime/homolog-inst05
```

Senha administrativa: somente prompt oculto.

### 7.3 Check isolado

```powershell
pnpm db:install --check `
  --env-file .env.homolog.inst05 `
  --runtime-dir runtime/homolog-inst05
```

### 7.4 Gate READY (homolog)

Usar `DATABASE_URL` do env homolog e marcador em `runtime/homolog-inst05/install-ready.json` (conforme API do `ready-gate.mjs` / runner na reexecução da 05). **Não** apontar o gate ao READY oficial se o banco sob teste for o lab.

### 7.5 Pós-homologação

- Remover apenas recursos criados (`cds_inst05_lab`, arquivos em `runtime/homolog-inst05`, `.env.homolog.inst05` se desejado).  
- Confirmar `.env.local` ainda aponta a `cds_Grafica`.  
- Confirmar `runtime/install-ready.json` intacto (se existia antes).  
- **Não** iniciar WinSW de produção nesta preparação.

### 7.6 Dry-run seguro (já disponível)

```powershell
pnpm db:install --dry-run --database cds_inst05_lab --env-file .env.homolog.inst05 --runtime-dir runtime/homolog-inst05
```

Não pede senha; não altera READY/env/PG.

---

## 8. Respostas diretas aos itens da sprint

| # | Pergunta | Resposta |
|---|----------|----------|
| 1 | Como `db:install` obtém/grava `DATABASE_URL`? | Lê/grava no `--env-file` (default `.env.local`); bootstrap filho recebe a URL do orquestrador |
| 2 | `--database cds_inst05_lab` altera `.env.local`? | **Não** se `.env.local` já aponta a outro DB — **aborta**. Mas **pode apagar** o READY em `runtime/` |
| 3 | Preservar URL atual? | Sempre `--env-file` ≠ `.env.local` + `--runtime-dir` ≠ `runtime` |
| 4 | Env alternativo? | **Sim** — `--env-file` (e `--runtime-dir`) |
| 5 | Forma mais segura? | Env + runtime isolados; DB `cds_inst05_lab`; TTY admin; nunca apply no default sem isolamento |

---

## 9. Proibições respeitadas

- Sem conexão de escrita ao PostgreSQL  
- Sem provisionamento / migrations / criação de banco  
- Sem alteração de `.env.local`  
- Sem install/start WinSW  
- Sem exibir senhas ou connection strings  
- Sem alteração de código de produção  
- CG-INSTALACAO-06 não iniciada  

Artefato auxiliar de diagnóstico (somente leitura): `scripts/install/homolog-05b-env-meta.mjs`.

---

## 10. Veredito

**DIAGNÓSTICO CONCLUÍDO — ESTRATÉGIA DE ISOLAMENTO DEFINIDA**

Homologação da CG-INSTALACAO-05 **ainda não aprovada**.  
Bloqueio operacional anterior permanece até execução isolada com `--env-file` + `--runtime-dir` + banco descartável.

**Não declarar E2E aprovado com base nesta sprint.**
