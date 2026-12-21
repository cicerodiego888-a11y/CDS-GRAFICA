/**
 * CG-DB-BOOTSTRAP-02/03 — pós-check estrutural e bloqueio do destino
 * em PostgreSQL descartável. Nunca escreve no banco oficial cds_Grafica.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { test } from "node:test";

const { Client } = pg;
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
config({ path: resolve(root, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;
const migrationNames = readdirSync(resolve(root, "src/db/migrations"))
  .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
  .sort();

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function assertNaoOficial(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) assert.notEqual(databaseName, nomeBanco(officialUrl));
}

function lerSenhaPgpass(user, database) {
  const caminho = process.env.APPDATA
    ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf")
    : null;
  if (!caminho || !existsSync(caminho)) return null;
  for (const linha of readFileSync(caminho, "utf8").split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const hostOk = partes[0] === "*" || partes[0] === "127.0.0.1" || partes[0] === "localhost";
    const portaOk = partes[1] === "*" || partes[1] === "5432";
    const dbOk = partes[2] === "*" || partes[2] === database || partes[2] === "cds_Grafica";
    const userOk = partes[3] === "*" || partes[3] === user;
    if (hostOk && portaOk && dbOk && userOk) return partes.slice(4).join(":");
  }
  return null;
}

function urlAdminLocal() {
  if (process.env.INSTALACAO02_ADMIN_URL) return process.env.INSTALACAO02_ADMIN_URL;
  if (process.env.PDV10_ADMIN_URL) return process.env.PDV10_ADMIN_URL;
  const senha = lerSenhaPgpass("postgres", "postgres");
  if (!senha) return null;
  return `postgresql://postgres:${encodeURIComponent(senha)}@127.0.0.1:5432/postgres`;
}

function runBootstrap(databaseUrl, args) {
  const result = spawnSync(
    process.execPath,
    [resolve(root, "scripts/db/bootstrap.mjs"), ...args],
    {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        CDS_DB_BACKUP_DIR: process.env.CDS_DB_BACKUP_DIR || resolve(root, "backups", "db-test"),
      },
      encoding: "utf8",
      timeout: 180_000,
    },
  );
  assert.ifError(result.error);
  return result;
}

async function estadoOficial() {
  if (!officialUrl) return null;
  assert.equal(nomeBanco(officialUrl), "cds_Grafica");
  const client = new Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const db = await client.query(
      "SELECT current_database() AS db, current_setting('transaction_read_only') AS ro",
    );
    assert.equal(db.rows[0].db, "cds_Grafica");
    assert.equal(db.rows[0].ro, "on");
    const journal = await client.query(
      "SELECT migration_name, sha256 FROM cds_schema_migrations ORDER BY migration_name",
    );
    const colunas = await client.query(`
      SELECT count(*)::int AS n
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (
          (table_name = 'vendas' AND (column_name LIKE 'emitente_%_snapshot' OR column_name = 'regime_tributario_snapshot'))
          OR (table_name = 'pagamentos_recebimentos' AND column_name IN ('valor_recebido', 'troco', 'ordem'))
        )
    `);
    const vendas = await client.query("SELECT count(*)::int AS n FROM vendas");
    await client.query("ROLLBACK");
    return {
      journal: journal.rows,
      colunas: colunas.rows[0].n,
      vendas: vendas.rows[0].n,
    };
  } finally {
    await client.end();
  }
}

async function snapshotDescartavel(client) {
  const result = await client.query(`
    SELECT
      (SELECT count(*)::int FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tables,
      (SELECT count(*)::int FROM information_schema.columns
        WHERE table_schema = 'public') AS columns,
      (SELECT count(*)::int FROM cds_schema_migrations) AS journal,
      (SELECT count(*)::int FROM empresas) AS empresas,
      (SELECT count(*)::int FROM vendas) AS vendas
  `);
  return result.rows[0];
}

async function criarBancoDescartavel() {
  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return { ok: false, reason: "Sem credencial local CREATEDB para banco descartável." };
  }
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado." };
  }
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const priv = await admin.query(
    "SELECT current_database() AS db, current_user AS usr, rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
  );
  if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
    await admin.end();
    return { ok: false, reason: "role admin sem CREATEDB/superuser." };
  }
  assert.equal(priv.rows[0].db, "postgres");
  const databaseName = `cds_boot03_${randomBytes(6).toString("hex")}`;
  assertNaoOficial(databaseName);
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${databaseName}`;
  return { ok: true, url: testUrl.toString(), nome: databaseName, admin };
}

async function encerrarBancoDescartavel(admin, databaseName) {
  if (!admin || !databaseName) return;
  assertNaoOficial(databaseName);
  await admin.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
    [databaseName],
  );
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
  await admin.end();
}

test("bootstrap estrutural valida journal completo e recusa divergencias em banco descartavel", async (t) => {
  const oficialAntes = await estadoOficial();
  const criado = await criarBancoDescartavel();
  if (!criado.ok) {
    t.diagnostic(`IMPEDIMENTO: ${criado.reason} O banco oficial não foi usado.`);
    assert.fail(criado.reason);
  }

  assertNaoOficial(criado.nome);
  t.diagnostic(`Banco descartável: ${criado.nome}; oficial preservado: cds_Grafica`);

  const client = new Client({ connectionString: criado.url });
  await client.connect();
  const identidade = await client.query("SELECT current_database() AS db");
  assert.equal(identidade.rows[0].db, criado.nome);
  assertNaoOficial(identidade.rows[0].db);

  try {
    const apply = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome]);
    assert.equal(apply.status, 0, apply.stderr || apply.stdout);
    assert.match(apply.stdout, new RegExp(`bootstrap concluido com ${migrationNames.length} migrations`));

    const checkOk = runBootstrap(criado.url, ["--check"]);
    assert.equal(checkOk.status, 0, checkOk.stderr || checkOk.stdout);
    assert.match(checkOk.stdout, /pendentes=0/);
    assert.match(checkOk.stdout, /estrutura=ok/);

    const journal = await client.query(
      "SELECT migration_name FROM cds_schema_migrations ORDER BY migration_name",
    );
    assert.deepEqual(journal.rows.map((row) => row.migration_name), migrationNames);

    const antesCheck = await snapshotDescartavel(client);
    const checkNovamente = runBootstrap(criado.url, ["--check"]);
    assert.equal(checkNovamente.status, 0, checkNovamente.stderr || checkNovamente.stdout);
    const depoisCheck = await snapshotDescartavel(client);
    assert.deepEqual(depoisCheck, antesCheck);

    await client.query("ALTER TABLE vendas DROP COLUMN emitente_cnpj_snapshot");
    const missing0023 = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(missing0023.status, 0);
    assert.match(missing0023.stderr, /emitente_cnpj_snapshot ausente/);
    const aindaAusente = await client.query(`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'vendas' AND column_name = 'emitente_cnpj_snapshot'
    `);
    assert.equal(aindaAusente.rows[0].n, 0);
    await client.query("ALTER TABLE vendas ADD COLUMN emitente_cnpj_snapshot text");

    await client.query("ALTER TABLE pagamentos_recebimentos DROP COLUMN troco");
    const missing0024 = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(missing0024.status, 0);
    assert.match(missing0024.stderr, /pagamentos_recebimentos\.troco ausente/);
    await client.query("ALTER TABLE pagamentos_recebimentos ADD COLUMN troco numeric(14,2)");

    await client.query("ALTER TABLE vendas ALTER COLUMN emitente_cnpj_snapshot TYPE integer USING NULL");
    const tipoErrado = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(tipoErrado.status, 0);
    assert.match(tipoErrado.stderr, /emitente_cnpj_snapshot tipo=integer esperado=text/);
    await client.query("ALTER TABLE vendas ALTER COLUMN emitente_cnpj_snapshot TYPE text USING NULL");

    await client.query("ALTER TABLE vendas ALTER COLUMN regime_tributario_snapshot SET NOT NULL");
    const nuloErrado = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(nuloErrado.status, 0);
    assert.match(nuloErrado.stderr, /regime_tributario_snapshot nulabilidade=NO esperado=YES/);
    await client.query("ALTER TABLE vendas ALTER COLUMN regime_tributario_snapshot DROP NOT NULL");

    await client.query("ALTER TABLE pagamentos_recebimentos ALTER COLUMN ordem SET DEFAULT 1");
    const defaultIndevido = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(defaultIndevido.status, 0);
    assert.match(defaultIndevido.stderr, /pagamentos_recebimentos\.ordem default=1 esperado=NULL/);
    await client.query("ALTER TABLE pagamentos_recebimentos ALTER COLUMN ordem DROP DEFAULT");

    const journalCompleto = runBootstrap(criado.url, ["--check"]);
    assert.equal(journalCompleto.status, 0, journalCompleto.stderr || journalCompleto.stdout);

    await client.query("ALTER TABLE vendas DROP COLUMN emitente_uf_snapshot");
    const journalSemEstrutura = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(journalSemEstrutura.status, 0);
    assert.match(journalSemEstrutura.stderr, /pendentes=0|emitente_uf_snapshot ausente/);
    assert.match(journalSemEstrutura.stderr, /emitente_uf_snapshot ausente/);
    await client.query("ALTER TABLE vendas ADD COLUMN emitente_uf_snapshot text");

    await client.query(
      "UPDATE cds_schema_migrations SET sha256 = $1 WHERE migration_name = $2",
      ["0".repeat(64), "0024_pagamento_recebido_troco_ordem.sql"],
    );
    const checksum = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(checksum.status, 0);
    assert.match(checksum.stderr, /Journal de migrations inconsistente em 0024_pagamento_recebido_troco_ordem\.sql/);
    const checksumOriginal = await client.query(
      "SELECT sha256 FROM cds_schema_migrations WHERE migration_name = $1",
      ["0023_snapshot_emitente_venda.sql"],
    );
    assert.equal(checksumOriginal.rows[0].sha256.length, 64);
    const arquivo0024 = readFileSync(resolve(root, "src/db/migrations/0024_pagamento_recebido_troco_ordem.sql"));
    const { createHash } = await import("node:crypto");
    await client.query(
      "UPDATE cds_schema_migrations SET sha256 = $1 WHERE migration_name = $2",
      [createHash("sha256").update(arquivo0024).digest("hex"), "0024_pagamento_recebido_troco_ordem.sql"],
    );

    await client.query(
      "INSERT INTO cds_schema_migrations (migration_name, sha256) VALUES ($1, $2)",
      ["0099_migration_inexistente.sql", "1".repeat(64)],
    );
    const semArquivo = runBootstrap(criado.url, ["--check"]);
    assert.notEqual(semArquivo.status, 0);
    assert.match(semArquivo.stderr, /Journal de migrations inconsistente em 0099_migration_inexistente\.sql/);
    await client.query(
      "DELETE FROM cds_schema_migrations WHERE migration_name = $1",
      ["0099_migration_inexistente.sql"],
    );

    const checkFinal = runBootstrap(criado.url, ["--check"]);
    assert.equal(checkFinal.status, 0, checkFinal.stderr || checkFinal.stdout);
  } finally {
    await client.end();
    await encerrarBancoDescartavel(criado.admin, criado.nome);
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});

test("estrutura legada incompleta sem journal nao recebe carimbo de instalacao completa", async (t) => {
  const oficialAntes = await estadoOficial();
  const criado = await criarBancoDescartavel();
  if (!criado.ok) {
    t.diagnostic(`IMPEDIMENTO: ${criado.reason} O banco oficial não foi usado.`);
    assert.fail(criado.reason);
  }
  assertNaoOficial(criado.nome);

  const client = new Client({ connectionString: criado.url });
  await client.connect();
  try {
    await client.query("CREATE TABLE preserved_marker (value text NOT NULL)");
    await client.query("INSERT INTO preserved_marker VALUES ('keep')");
    const refuse = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome]);
    assert.notEqual(refuse.status, 0);
    assert.match(refuse.stderr, /bootstrap recusado/);
    assert.match(refuse.stderr, /Intervencao manual necessaria/);
    const journal = await client.query("SELECT to_regclass('public.cds_schema_migrations') AS journal");
    assert.equal(journal.rows[0].journal, null);
    const marker = await client.query("SELECT value FROM preserved_marker");
    assert.deepEqual(marker.rows, [{ value: "keep" }]);
  } finally {
    await client.end();
    await encerrarBancoDescartavel(criado.admin, criado.nome);
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});

function saidaCombinada(result) {
  return `${result.stdout || ""}\n${result.stderr || ""}`;
}

function assertSemCredencial(result, databaseUrl) {
  const texto = saidaCombinada(result);
  assert.doesNotMatch(texto, /postgresql:\/\//i);
  assert.doesNotMatch(texto, /password/i);
  if (databaseUrl) {
    const senha = decodeURIComponent(new URL(databaseUrl).password || "");
    if (senha) assert.equal(texto.includes(senha), false);
  }
}

async function contarTabelasPublicas(client) {
  const result = await client.query(`
    SELECT count(*)::int AS n
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `);
  return result.rows[0].n;
}

test("identificacao e bloqueio do destino exigem confirmacao no banco descartavel", async (t) => {
  const oficialAntes = await estadoOficial();
  const clienteA = await criarBancoDescartavel();
  if (!clienteA.ok) {
    t.diagnostic(`IMPEDIMENTO: ${clienteA.reason} O banco oficial não foi usado.`);
    assert.fail(clienteA.reason);
  }
  const clienteB = await criarBancoDescartavel();
  if (!clienteB.ok) {
    await encerrarBancoDescartavel(clienteA.admin, clienteA.nome);
    t.diagnostic(`IMPEDIMENTO: ${clienteB.reason} O banco oficial não foi usado.`);
    assert.fail(clienteB.reason);
  }

  assertNaoOficial(clienteA.nome);
  assertNaoOficial(clienteB.nome);
  assert.notEqual(clienteA.nome, clienteB.nome);
  if (officialUrl) assert.notEqual(clienteA.url, officialUrl);

  const conexaoA = new Client({ connectionString: clienteA.url });
  const conexaoB = new Client({ connectionString: clienteB.url });
  await conexaoA.connect();
  await conexaoB.connect();
  try {
    const identidadeA = await conexaoA.query(
      "SELECT current_database() AS db, current_user AS usr, inet_server_port() AS porta",
    );
    assert.equal(identidadeA.rows[0].db, clienteA.nome);
    assertNaoOficial(identidadeA.rows[0].db);
    const identidadeB = await conexaoB.query("SELECT current_database() AS db");
    assert.equal(identidadeB.rows[0].db, clienteB.nome);
    assertNaoOficial(identidadeB.rows[0].db);
    t.diagnostic(`Descartáveis comprovados: ${clienteA.nome} e ${clienteB.nome}; oficial cds_Grafica preservado.`);

    const checkVazio = runBootstrap(clienteA.url, ["--check"]);
    assert.equal(checkVazio.status, 0, checkVazio.stderr || checkVazio.stdout);
    assert.match(checkVazio.stdout, new RegExp(`Destino efetivo: database=${clienteA.nome};`));
    assert.match(checkVazio.stdout, /usuario=/);
    assert.match(checkVazio.stdout, /servidor=/);
    assert.match(checkVazio.stdout, /porta=/);
    assert.match(checkVazio.stdout, /PostgreSQL=/);
    assert.match(checkVazio.stdout, /pronto para bootstrap \(sem alteracoes\)/);
    assert.doesNotMatch(saidaCombinada(checkVazio), /confirm-database|Confirmacao do banco/i);
    assertSemCredencial(checkVazio, clienteA.url);
    assert.equal(await contarTabelasPublicas(conexaoA), 0);

    const semConfirmacao = runBootstrap(clienteA.url, ["--apply"]);
    assert.notEqual(semConfirmacao.status, 0);
    assert.match(semConfirmacao.stderr, /Confirmacao do banco de destino obrigatoria/);
    assert.match(semConfirmacao.stdout, new RegExp(`database=${clienteA.nome}`));
    assertSemCredencial(semConfirmacao, clienteA.url);
    assert.equal(await contarTabelasPublicas(conexaoA), 0);

    const vazia = runBootstrap(clienteA.url, ["--apply", "--confirm-database", ""]);
    assert.notEqual(vazia.status, 0);
    assert.match(vazia.stderr, /Confirmacao do banco de destino vazia/);
    assert.equal(await contarTabelasPublicas(conexaoA), 0);

    const semValor = runBootstrap(clienteA.url, ["--apply", "--confirm-database"]);
    assert.notEqual(semValor.status, 0);
    assert.match(semValor.stderr, /Confirmacao do banco de destino vazia/);
    assert.equal(await contarTabelasPublicas(conexaoA), 0);

    const nomeErrado = runBootstrap(clienteA.url, ["--apply", "--confirm-database", "cds_Grafica"]);
    assert.notEqual(nomeErrado.status, 0);
    assert.match(nomeErrado.stderr, /nao corresponde ao banco conectado/);
    assert.equal(await contarTabelasPublicas(conexaoA), 0);

    const outroCliente = runBootstrap(clienteA.url, ["--apply", "--confirm-database", clienteB.nome]);
    assert.notEqual(outroCliente.status, 0);
    assert.match(outroCliente.stderr, /nao corresponde ao banco conectado/);
    assert.equal(await contarTabelasPublicas(conexaoA), 0);
    assert.equal(await contarTabelasPublicas(conexaoB), 0);

    const applyOk = runBootstrap(clienteA.url, [
      "--apply",
      "--schema",
      "public",
      "--confirm-database",
      clienteA.nome,
    ]);
    assert.equal(applyOk.status, 0, applyOk.stderr || applyOk.stdout);
    assert.match(applyOk.stdout, new RegExp(`Destino efetivo: database=${clienteA.nome};`));
    assert.match(applyOk.stdout, new RegExp(`bootstrap concluido com ${migrationNames.length} migrations`));
    assertSemCredencial(applyOk, clienteA.url);

    const checkOk = runBootstrap(clienteA.url, ["--check"]);
    assert.equal(checkOk.status, 0, checkOk.stderr || checkOk.stdout);
    assert.match(checkOk.stdout, new RegExp(`database=${clienteA.nome}`));
    assert.match(checkOk.stdout, /pendentes=0/);
    assert.match(checkOk.stdout, /estrutura=ok/);
    assert.doesNotMatch(saidaCombinada(checkOk), /Confirmacao do banco de destino obrigatoria/);

    const journal = await conexaoA.query(
      "SELECT migration_name, sha256 FROM cds_schema_migrations ORDER BY migration_name",
    );
    assert.deepEqual(journal.rows.map((row) => row.migration_name), migrationNames);
    assert.equal(journal.rows.every((row) => row.sha256.length === 64), true);

    const antesCheck = await snapshotDescartavel(conexaoA);
    const checkReadOnly = runBootstrap(clienteA.url, ["--check"]);
    assert.equal(checkReadOnly.status, 0, checkReadOnly.stderr || checkReadOnly.stdout);
    const depoisCheck = await snapshotDescartavel(conexaoA);
    assert.deepEqual(depoisCheck, antesCheck);

    const applyOutroNoA = runBootstrap(clienteA.url, ["--apply", "--confirm-database", clienteB.nome]);
    assert.notEqual(applyOutroNoA.status, 0);
    const depoisRecusa = await snapshotDescartavel(conexaoA);
    assert.deepEqual(depoisRecusa, antesCheck);

    const urlInexistente = new URL(clienteA.url);
    urlInexistente.pathname = `/${clienteA.nome}_inexistente`;
    const falhaConexao = runBootstrap(urlInexistente.toString(), [
      "--apply",
      "--confirm-database",
      clienteA.nome,
    ]);
    assert.notEqual(falhaConexao.status, 0);
    assert.match(falhaConexao.stderr, /Bootstrap interrompido/);
    assert.doesNotMatch(falhaConexao.stdout, /bootstrap concluido/);
    const intactoAposFalha = await snapshotDescartavel(conexaoA);
    assert.deepEqual(intactoAposFalha, antesCheck);

    const orquestradorApply = runBootstrap(clienteB.url, [
      "--apply",
      "--schema",
      "public",
      "--confirm-database",
      clienteB.nome,
    ]);
    assert.equal(orquestradorApply.status, 0, orquestradorApply.stderr || orquestradorApply.stdout);
    assert.match(orquestradorApply.stdout, new RegExp(`database=${clienteB.nome}`));
    const checkB = runBootstrap(clienteB.url, ["--check", "--schema", "public"]);
    assert.equal(checkB.status, 0, checkB.stderr || checkB.stdout);
    assert.match(checkB.stdout, /pendentes=0/);
    assert.match(checkB.stdout, /estrutura=ok/);
  } finally {
    await conexaoA.end();
    await conexaoB.end();
    await encerrarBancoDescartavel(clienteA.admin, clienteA.nome);
    await encerrarBancoDescartavel(clienteB.admin, clienteB.nome);
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});

test("dry-run de instalacao nao escreve no PostgreSQL oficial nem cria READY", async () => {
  const oficialAntes = await estadoOficial();
  const { mkdtempSync, mkdirSync, rmSync, existsSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "cds-boot03-dry-"));
  const runtimeDir = join(dir, "runtime");
  mkdirSync(runtimeDir, { recursive: true });
  try {
    const dryRun = spawnSync(
      process.execPath,
      [resolve(root, "scripts/install/orchestrate.mjs"), "--dry-run", "--runtime-dir", runtimeDir],
      { cwd: root, encoding: "utf8", timeout: 30_000, windowsHide: true },
    );
    assert.equal(dryRun.status, 0, dryRun.stderr || dryRun.stdout);
    assert.match(dryRun.stdout, /Dry-run/i);
    assert.match(dryRun.stdout, /--confirm-database/);
    assert.equal(existsSync(join(runtimeDir, "install-ready.json")), false);
    assertSemCredencial(dryRun, officialUrl);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
