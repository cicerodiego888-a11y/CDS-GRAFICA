/**
 * CG-DB-BOOTSTRAP-05 — validação do banco no start desktop.
 * PostgreSQL descartável apenas. Nunca escreve em cds_Grafica.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { test } from "node:test";
import { validarBancoParaStartDesktop } from "../scripts/db/validate-desktop-start.mjs";

const { Client } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
config({ path: path.resolve(root, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function assertNaoOficial(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) assert.notEqual(databaseName, nomeBanco(officialUrl));
}

function lerSenhaPgpass(user, database) {
  const caminho = process.env.APPDATA
    ? path.resolve(process.env.APPDATA, "postgresql", "pgpass.conf")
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
    [path.resolve(root, "scripts/db/bootstrap.mjs"), ...args],
    {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        CDS_DB_BACKUP_DIR: path.resolve(root, "backups", "db-test"),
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
    const vendas = await client.query("SELECT count(*)::int AS n FROM vendas");
    await client.query("ROLLBACK");
    return { journal: journal.rows, vendas: vendas.rows[0].n };
  } finally {
    await client.end();
  }
}

async function snapshotDescartavel(client) {
  const journalExiste = await client.query("SELECT to_regclass('public.cds_schema_migrations') AS journal");
  const tabelas = await client.query(`
    SELECT count(*)::int AS n
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `);
  let journal = [];
  if (journalExiste.rows[0].journal) {
    const rows = await client.query(
      "SELECT migration_name, sha256 FROM cds_schema_migrations ORDER BY migration_name",
    );
    journal = rows.rows;
  }
  const colunas = await client.query(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, column_name
  `);
  return {
    journal,
    tabelas: tabelas.rows[0].n,
    colunas: colunas.rows,
  };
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
    "SELECT current_database() AS db, rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
  );
  if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
    await admin.end();
    return { ok: false, reason: "role admin sem CREATEDB/superuser." };
  }
  assert.equal(priv.rows[0].db, "postgres");
  const databaseName = `cds_boot05_${randomBytes(6).toString("hex")}`;
  assertNaoOficial(databaseName);
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${databaseName}`;
  return { ok: true, url: testUrl.toString(), nome: databaseName, admin, user: decodeURIComponent(parsed.username) };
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

function escreverCenario(dir, databaseUrl, marker) {
  const envPath = path.join(dir, ".env.desktop");
  const runtimeDir = path.join(dir, "runtime");
  mkdirSync(runtimeDir, { recursive: true });
  writeFileSync(envPath, `DATABASE_URL="${databaseUrl}"\n`, "utf8");
  writeFileSync(path.join(runtimeDir, "install-ready.json"), `${JSON.stringify(marker, null, 2)}\n`, "utf8");
  return { envFile: envPath, runtimeDir, envPath };
}

function marcadorPara(criado) {
  return {
    status: "ready",
    schema: "public",
    database: criado.nome,
    host: "127.0.0.1",
    port: 5432,
    appRole: criado.user,
    migrationsPending: 0,
  };
}

function assertSemSegredo(resultado, databaseUrl) {
  const texto = JSON.stringify(resultado);
  assert.doesNotMatch(texto, /postgresql:\/\//i);
  const senha = decodeURIComponent(new URL(databaseUrl).password || "");
  if (senha) assert.equal(texto.includes(senha), false);
}

test("start desktop valida banco descartavel e bloqueia inconsistencias sem migration", async (t) => {
  const oficialAntes = await estadoOficial();
  const criado = await criarBancoDescartavel();
  if (!criado.ok) {
    t.diagnostic(`IMPEDIMENTO: ${criado.reason} O banco oficial não foi usado.`);
    assert.fail(criado.reason);
  }
  assertNaoOficial(criado.nome);
  if (officialUrl) assert.notEqual(criado.url, officialUrl);

  const workspace = mkdtempSync(path.join(tmpdir(), "cds-boot05-"));
  const client = new Client({ connectionString: criado.url });
  await client.connect();
  try {
    const identidade = await client.query("SELECT current_database() AS db");
    assert.equal(identidade.rows[0].db, criado.nome);
    assertNaoOficial(identidade.rows[0].db);
    t.diagnostic(`Descartável ${criado.nome}; oficial cds_Grafica preservado.`);

    const apply = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome]);
    assert.equal(apply.status, 0, apply.stderr || apply.stdout);

    const cenario = escreverCenario(workspace, criado.url, marcadorPara(criado));
    const integro = await validarBancoParaStartDesktop(cenario);
    assert.equal(integro.ok, true, integro.message);
    assert.equal(integro.code, "OK");
    assert.equal(integro.database, criado.nome);
    assertSemSegredo(integro, criado.url);

    const compile = spawnSync(process.execPath, [path.join(root, "scripts", "electron-compile.mjs")], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(compile.status, 0, compile.stderr || compile.stdout);
    const backend = await import(
      pathToFileURL(path.join(root, "dist-electron/local-backend.js")).href + `?t=${Date.now()}`
    );
    const probeOk = await backend.probeLocalPostgres(root, {
      CDS_SERVER_ENV_FILE: cenario.envPath,
      CDS_SERVER_RUNTIME_DIR: cenario.runtimeDir,
    });
    assert.equal(probeOk.ok, true, probeOk.message);
    assert.equal(probeOk.code, "OK");

    const inacessivelEnv = path.join(workspace, ".env.inacessivel");
    writeFileSync(
      inacessivelEnv,
      `DATABASE_URL="postgresql://${criado.user}:x@127.0.0.1:1/${criado.nome}"\n`,
      "utf8",
    );
    const antesInacessivel = await snapshotDescartavel(client);
    const inacessivel = await validarBancoParaStartDesktop({
      envFile: inacessivelEnv,
      runtimeDir: cenario.runtimeDir,
    });
    assert.equal(inacessivel.ok, false);
    assert.equal(inacessivel.code, "PG_INACESSIVEL");
    assert.deepEqual(await snapshotDescartavel(client), antesInacessivel);

    const readyDivergente = {
      ...marcadorPara(criado),
      database: "cds_outro_cliente",
    };
    writeFileSync(
      path.join(cenario.runtimeDir, "install-ready.json"),
      `${JSON.stringify(readyDivergente, null, 2)}\n`,
      "utf8",
    );
    const antesDivergente = await snapshotDescartavel(client);
    const divergente = await validarBancoParaStartDesktop(cenario);
    assert.equal(divergente.ok, false);
    assert.equal(divergente.code, "BANCO_DIVERGENTE");
    assert.match(divergente.message, /provisionado|difere/i);
    assert.deepEqual(await snapshotDescartavel(client), antesDivergente);
    writeFileSync(
      path.join(cenario.runtimeDir, "install-ready.json"),
      `${JSON.stringify(marcadorPara(criado), null, 2)}\n`,
      "utf8",
    );

    await client.query("ALTER TABLE cds_schema_migrations RENAME TO cds_schema_migrations_oculto");
    const antesJournal = await snapshotDescartavel(client);
    const semJournal = await validarBancoParaStartDesktop(cenario);
    assert.equal(semJournal.ok, false);
    assert.equal(semJournal.code, "JOURNAL_AUSENTE");
    assert.deepEqual(await snapshotDescartavel(client), antesJournal);
    const journalAindaAusente = await client.query(
      "SELECT to_regclass('public.cds_schema_migrations') AS journal",
    );
    assert.equal(journalAindaAusente.rows[0].journal, null);
    await client.query("ALTER TABLE cds_schema_migrations_oculto RENAME TO cds_schema_migrations");

    await client.query("DELETE FROM cds_schema_migrations WHERE migration_name = $1", [
      "0024_pagamento_recebido_troco_ordem.sql",
    ]);
    const antesPendente = await snapshotDescartavel(client);
    const pendente = await validarBancoParaStartDesktop(cenario);
    assert.equal(pendente.ok, false);
    assert.equal(pendente.code, "MIGRATIONS_PENDENTES");
    assert.match(pendente.message, /autorização do Product Owner/);
    assert.match(pendente.message, /não aplica migrations automaticamente/);
    assert.deepEqual(await snapshotDescartavel(client), antesPendente);
    const aindaPendente = await client.query(
      "SELECT count(*)::int AS n FROM cds_schema_migrations WHERE migration_name = $1",
      ["0024_pagamento_recebido_troco_ordem.sql"],
    );
    assert.equal(aindaPendente.rows[0].n, 0);
    const arquivo0024 = readFileSync(
      path.join(root, "src/db/migrations/0024_pagamento_recebido_troco_ordem.sql"),
    );
    const { createHash } = await import("node:crypto");
    await client.query(
      "INSERT INTO cds_schema_migrations (migration_name, sha256) VALUES ($1, $2)",
      ["0024_pagamento_recebido_troco_ordem.sql", createHash("sha256").update(arquivo0024).digest("hex")],
    );

    await client.query(
      "UPDATE cds_schema_migrations SET sha256 = $1 WHERE migration_name = $2",
      ["0".repeat(64), "0024_pagamento_recebido_troco_ordem.sql"],
    );
    const antesChecksum = await snapshotDescartavel(client);
    const checksum = await validarBancoParaStartDesktop(cenario);
    assert.equal(checksum.ok, false);
    assert.equal(checksum.code, "CHECKSUM_DIVERGENTE");
    assert.deepEqual(await snapshotDescartavel(client), antesChecksum);
    await client.query(
      "UPDATE cds_schema_migrations SET sha256 = $1 WHERE migration_name = $2",
      [createHash("sha256").update(arquivo0024).digest("hex"), "0024_pagamento_recebido_troco_ordem.sql"],
    );

    await client.query("ALTER TABLE vendas DROP COLUMN emitente_cnpj_snapshot");
    const antesEstrutura = await snapshotDescartavel(client);
    const estrutura = await validarBancoParaStartDesktop(cenario);
    assert.equal(estrutura.ok, false);
    assert.equal(estrutura.code, "ESTRUTURA_INCOMPATIVEL");
    assert.deepEqual(await snapshotDescartavel(client), antesEstrutura);
    const colunaAusente = await client.query(`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'vendas' AND column_name = 'emitente_cnpj_snapshot'
    `);
    assert.equal(colunaAusente.rows[0].n, 0);

    const probeBloqueado = await backend.probeLocalPostgres(root, {
      CDS_SERVER_ENV_FILE: cenario.envPath,
      CDS_SERVER_RUNTIME_DIR: cenario.runtimeDir,
    });
    assert.equal(probeBloqueado.ok, false);
    assert.equal(probeBloqueado.code, "ESTRUTURA_INCOMPATIVEL");
    assert.equal(existsSync(path.join(cenario.runtimeDir, "install-ready.json")), true);

    await client.query("ALTER TABLE vendas ADD COLUMN emitente_cnpj_snapshot text");
    const restaurado = await validarBancoParaStartDesktop(cenario);
    assert.equal(restaurado.ok, true, restaurado.message);
  } finally {
    await client.end();
    await encerrarBancoDescartavel(criado.admin, criado.nome);
    rmSync(workspace, { recursive: true, force: true });
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
