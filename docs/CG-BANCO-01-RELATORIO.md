# CG-BANCO-01 — Diagnóstico de inicialização do banco novo

**Data:** 2026-12-15  
**Escopo:** Somente diagnóstico. Sem criação de tabelas, sem alteração de dados, sem execução de migrations, sem mudança de autenticação ou de funcionalidades.

**Banco oficial declarado:** `cds_Grafica` (vazio de propósito)  
**Alvo configurado em `.env.local`:** `cds_grafica` em `192.168.0.13:5432`

---

## 1. Veredito

A aplicação falha ao consultar `empresas` porque o **schema ainda não foi preparado**. O banco novo está vazio; a app **não aplica migrations na subida**. O primeiro acesso a `/login` chama `quantidadeEmpresas()`, que faz `SELECT count(*)` em `empresas` via Drizzle. Sem a tabela, o PostgreSQL responde com erro do tipo `relation "empresas" does not exist`.

Não há bug na query em si: o fluxo assume schema já bootstrapado. O passo ausente é `npm run db:bootstrap` **antes** de iniciar a aplicação.

---

## 2. Configuração de conexão (`.env.local`)

| Item | Valor observado |
|------|-----------------|
| Arquivo | `.env.local` (único `.env*` no projeto) |
| Variável | `DATABASE_URL` |
| Protocolo | `postgresql://` |
| Host | `192.168.0.13` |
| Porta | `5432` |
| Database no path | `cds_grafica` |
| Usuário | `cds_grafica_app` |
| `CDS_MODO` | **ausente** → default `real` (`modoInstalacao`) |

**Consumidores da mesma URL:**

- Runtime: `src/db/index.ts` (`Pool` + Drizzle)
- Bootstrap: `scripts/db/bootstrap.mjs` (carrega `.env.local` via dotenv)
- Drizzle Kit: `drizzle.config.ts` (saída em `./drizzle`, **não** usada pelo bootstrap)

**Notas de diagnóstico:**

1. Nome informado (`cds_Grafica`) vs URL (`cds_grafica`): no PostgreSQL, identificadores sem aspas viram minúsculos. Se o database foi criado sem aspas, batem. Se foi criado como `"cds_Grafica"`, a URL apontaria para outro nome.
2. Tentativa somente-leitura `npm run db:check` nesta máquina: `connect ETIMEDOUT 192.168.0.13:5432`. A URL está parseável; a conectividade ao host não foi confirmada daqui. O diagnóstico de causa do erro de `empresas` permanece válido pelo código e pelo estado “banco vazio sem schema”.

---

## 3. Causa exata do erro

### Cadeia

1. Operador sobe a app (`next dev` / `next start`) com `DATABASE_URL` apontando para o banco vazio.
2. Não há gancho de startup que rode migrations ou `db:bootstrap`.
3. `/login` é `force-dynamic` e, em modo `real`, **não** chama seed — mas **sempre** chama `quantidadeEmpresas()`:

```13:21:src/app/login/page.tsx
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const modo = modoInstalacao();
  if (modo === "demonstracao") await garantirDadosIniciais();
  const s = await getSessao();
  if (s) redirect("/");
  const { erro } = await searchParams;
  const empresas = await quantidadeEmpresas();
  const demonstracao = modo === "demonstracao";
  const instalacaoVazia = !demonstracao && empresas === 0;
```

4. `quantidadeEmpresas()` consulta a tabela diretamente:

```27:30:src/lib/configuracoes-avancadas-servidor.ts
export async function quantidadeEmpresas() {
  const [{ c }] = await db.select({ c: count() }).from(empresas);
  return Number(c);
}
```

5. Com schema inexistente → falha PostgreSQL na relação `empresas`.
6. A UI de “instalação vazia” (`empresas === 0`) **nunca é alcançada**: zero empresas pressupõe tabela existente e vazia, não database sem DDL.

### O que *não* é a causa

- Não é troca de nome de banco na URL (o alvo está coerente com instalação nova, salvo case sensível citado acima).
- Não é seed automático em modo real (seed só roda com `CDS_MODO=demonstracao`).
- Não é ausência da migration de `empresas`/`usuarios` (existem em `0000`).

---

## 4. Histórico e ordem das migrations

Diretório oficial do bootstrap: `src/db/migrations/`  
Convenção: `NNNN_nome.sql`, sequência numérica contínua a partir de `0000`.

| # | Arquivo | Papel resumido |
|---|---------|----------------|
| 0000 | `0000_initial_schema.sql` | Schema base (inclui `empresas` e `usuarios`) |
| 0001 | `0001_endereco_empresa.sql` | `empresas.numero` / `empresas.bairro` (`IF NOT EXISTS`) |
| 0002 | `0002_exigir_limite_credito.sql` | Limite de crédito em clientes |
| 0003 | `0003_venda_importacao.sql` | Vendas / itens de venda |
| 0004 | `0004_recebimentos_transacionais.sql` | Recebimentos |
| 0005 | `0005_recebimentos_integridade.sql` | FKs/integridade de recebimentos |
| 0006 | `0006_catalogo_produtos_papelaria.sql` | Catálogo papelaria |
| 0007 | `0007_estoque_produtos_papelaria.sql` | Estoque papelaria |
| 0008 | `0008_central_entradas_nfe.sql` | Central entradas NF-e |
| 0009 | `0009_nfe_itens_revisao.sql` | Itens/revisão NF-e + `empresa_id` |
| 0010 | `0010_nfe_associacao_empresa_segura.sql` | Associação segura empresa |
| 0011 | `0011_estoque_contrato_operacional.sql` | Contrato estoque operacional |
| 0012 | `0012_estoque_movimentacoes_custo.sql` | Custo em movimentações |
| 0013 | `0013_estoque_gerencial_independente.sql` | Estoque gerencial |
| 0014 | `0014_fiscal_csc_segredos.sql` | Tabela `fiscal_csc` |
| 0015 | `0015_fiscal_certificado_a1.sql` | Tabela `fiscal_certificado` |
| 0016 | `0016_fiscal_comunicacao_ambientes.sql` | Comunicação fiscal |
| 0017 | `0017_classificacao_fiscal_legada.sql` | CST/CSOSN/CEST/alíquotas em itens/materiais |

Sequência no filesystem: **contínua 0000–0017** (bootstrap rejeitaria gap).

Journal de aplicação: tabela `cds_schema_migrations` (não o `drizzle/meta/_journal.json`, que está **vazio** e não é o runner oficial).

---

## 5. Migration que cria `empresas`

**Arquivo:** `src/db/migrations/0000_initial_schema.sql`  
**Trecho:** `CREATE TABLE "empresas" (...);` (por volta da linha 201)

Colunas alinhadas ao `schema.ts`: razão social, fantasia, CNPJ, IEs, regime, contatos, endereço (`numero`, `bairro` já na base), `config` jsonb, `criado_em`.

`0001_endereco_empresa.sql` é idempotente sobre colunas já presentes em `0000` (seguro em banco novo).

Nenhuma migration posterior recria `empresas`; 0014/0015 apenas referenciam `empresas(id)`.

---

## 6. Migration que cria `usuarios`

**Arquivo:** `src/db/migrations/0000_initial_schema.sql`  
**Trecho:** `CREATE TABLE "usuarios" (...);` (por volta da linha 516)

Inclui `empresa_id`, credenciais, perfil, permissões, índice único `usuarios_email_idx`, FK `usuarios_empresa_id_empresas_id_fk`.

Também criada na base: `sessoes` (depende de `usuarios`).

---

## 7. Dependências de `quantidadeEmpresas()`

| Camada | Detalhe |
|--------|---------|
| Definição | `src/lib/configuracoes-avancadas-servidor.ts` |
| ORM | `db` de `@/db` + tabela `empresas` de `@/db/schema` |
| Pré-requisito | Tabela `empresas` já existente |
| Call sites relevantes | `/login` (sempre); `carregarAcessoAvancado`; actions de configurações avançadas / implantação |
| Semântica esperada | `0` = instalação real sem empresa cadastrada (schema OK, dados vazios) |
| Falha em banco vazio | Exceção de relação inexistente — **não** retorna `0` |

Relacionado (mesmo padrão de consulta precoce):

- `garantirDadosIniciais()` / `seed()` começa com `count` em `empresas` (login só chama em `demonstracao`; layout autenticado chama sempre, mas falha no login primeiro).
- Decisões de implantação (`decidirAcessoAvancado`, `cadastrarEmpresaInicial`) consomem o número, não criam DDL.

---

## 8. Fluxo de bootstrap e inicialização

### Bootstrap oficial

- Script: `scripts/db/bootstrap.mjs`
- Comandos:
  - `npm run db:check` → `--check` (somente leitura)
  - `npm run db:bootstrap` → `--apply` (aplica DDL)

**Banco/schema `public` vazio (`--apply`):**

1. Carrega `0000`…`0017` em ordem; valida sequência.
2. Aplica **todas** as migrations numa transação.
3. Valida tabelas esperadas da baseline + colunas/constraints exigidas.
4. Cria `cds_schema_migrations` e registra checksum SHA-256 de cada arquivo.
5. Commit. Log esperado: `Schema public: bootstrap concluido com N migrations.`

**`--check` em vazio:** `Schema public: vazio; pronto para bootstrap (sem alteracoes).` (sem DDL)

O bootstrap **não** cria o database PostgreSQL; só prepara schema dentro de um database já existente. **Não** insere empresa/usuário.

### Fluxo da aplicação (após schema)

1. Modo default `real` (sem `CDS_MODO` ou valor ≠ `demonstracao`).
2. `/login` → `quantidadeEmpresas()` → `0` → link “Cadastrar a empresa”.
3. Cadastro inicial via configurações avançadas (fora deste diagnóstico).
4. Seed de demonstração **não** roda em modo real.

### Conclusão sobre capacidade do bootstrap

**Sim:** o bootstrap existente consegue preparar o banco vazio em `public`, incluindo `empresas` e `usuarios`, desde que:

- `DATABASE_URL` alcance o PostgreSQL 14+;
- o database já exista;
- `public` esteja vazio (sem objetos parciais sem journal);
- se execute `--apply` **antes** do primeiro request da app.

---

## 9. Compatibilidade `schema.ts` × migrations

| Aspecto | Situação |
|---------|----------|
| Runner oficial | Custom (`bootstrap.mjs` + `src/db/migrations`), não `drizzle-kit migrate` |
| `drizzle.config.ts` `out: "./drizzle"` | Pasta paralela; journal Drizzle vazio — **não** conflita com o runner, mas pode confundir |
| Tabelas em `schema.ts` criadas só após `0000` | `fiscal_csc`, `fiscal_certificado`, `fiscal_ambiente_comunicacao`, `fiscal_comunicacao_eventos`, estoque gerencial/operacional, revisão NF-e — cobertas por `0009`–`0016` |
| Campos fiscais legados (`cst`, `csosn`, etc.) | `0017` + checklist `requiredColumns` no bootstrap |
| `empresas` / `usuarios` | Presentes em `0000` e em `schema.ts` de forma coerente |
| Teste `tests/db-bootstrap.test.mjs` | Ainda espera journal só até `0012` — **desatualizado** frente a `0013`–`0017` (risco de falsa falha de teste, não do apply em vazio) |

Para instalação nova, a fonte de verdade operacional é a sequência em `src/db/migrations` aplicada pelo bootstrap, com `schema.ts` como contrato TypeScript da app.

---

## 10. Comando correto para inicialização

Ordem recomendada (sem executar nesta etapa):

```bash
# 1) Confirmar alvo (DATABASE_URL → cds_grafica / cds_Grafica conforme criação real)
npm run db:check
# Esperado: Schema public: vazio; pronto para bootstrap (sem alteracoes).

# 2) Aplicar estrutura
npm run db:bootstrap
# Esperado: Schema public: bootstrap concluido com 18 migrations.

# 3) Revalidar
npm run db:check
# Esperado: Schema public: inicializado; pendentes=0; ...

# 4) Só então subir a aplicação
npm run dev
# ou: npm run start
```

Pré-condições:

- Database PostgreSQL já criado (este script não faz `CREATE DATABASE`).
- Preferir `CDS_MODO=real` explícito no processo da instalação oficial.
- Não usar seed; não criar usuários automaticamente nesta fase.
- Não apontar para `app_db` de testes/legado.

Equivalente direto:

```bash
node scripts/db/bootstrap.mjs --check
node scripts/db/bootstrap.mjs --apply
```

---

## 11. Riscos e pendências

| Risco / pendência | Impacto |
|-------------------|---------|
| Subir a app antes do bootstrap | Erro imediato em `/login` ao consultar `empresas` |
| Case `cds_Grafica` vs `cds_grafica` | Conexão no database errado ou falha se o nome for case-sensitive |
| Host `192.168.0.13` inacessível | Timeout de conexão (observado neste diagnóstico); validar rede/firewall/VPN |
| Schema parcial sem journal | Bootstrap `--apply` **recusa** e não “conserta” automaticamente |
| `CDS_MODO=demonstracao` por engano | Seed tenta popular dados (também exige schema); polui instalação oficial |
| Teste `test:db:bootstrap` desatualizado (lista até 0012) | Não usar como gate de provisionamento até alinhar expectativas a `0017` |
| Caminho legado do bootstrap | Em installs antigas sem journal, lógica especial; **não** é o caminho do banco novo vazio |
| Migration `0009` com `SET NOT NULL` em `empresa_id` | Em banco vazio (0 linhas) é seguro; em legado com órfãos pode falhar — irrelevante para vazio |
| Ausência de guia README de instalação | Procedimento depende de docs internos / este relatório |

---

## 12. Respostas objetivas ao checklist

| # | Pergunta | Resposta |
|---|----------|----------|
| 1 | Configuração `.env.local` | `DATABASE_URL` → `192.168.0.13:5432/cds_grafica` (user `cds_grafica_app`); sem `CDS_MODO` |
| 2 | Ordem das migrations | `0000` … `0017` contínua em `src/db/migrations` |
| 3 | Migration de `empresas` | `0000_initial_schema.sql` |
| 4 | Migration de `usuarios` | `0000_initial_schema.sql` |
| 5 | Dependências de `quantidadeEmpresas()` | Drizzle + tabela `empresas`; chamada no login antes de qualquer cadastro |
| 6 | Bootstrap prepara banco vazio? | **Sim**, via `npm run db:bootstrap` (`--apply`) |
| 7 | Compatibilidade schema × migrations | Coerente para instalação nova via bootstrap; Drizzle Kit/`./drizzle` não é o runner; teste de bootstrap defasado |

---

## 13. Escopo cumprido / não feito

**Feito:** leitura de configuração, código, migrations, bootstrap, schema e tentativa de `db:check` somente leitura.  
**Não feito (conforme regras):** criar tabelas, alterar dados, aplicar migrations, modificar autenticação, criar usuários, trocar nome do banco, alterar funcionalidades.
