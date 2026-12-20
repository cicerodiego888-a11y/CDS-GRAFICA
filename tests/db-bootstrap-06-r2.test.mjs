/**
 * CG-DB-BOOTSTRAP-06-R2 — proteção contra perda ou rebaixamento da identidade.
 * PostgreSQL descartável. Não usa cds_Grafica nem credenciais oficiais no fluxo de teste.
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
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { test } from "node:test";
import { APP_ROLE, lerDatabaseUrlDoEnv } from "../scripts/install/postgres-provision.mjs";
import {
  comentarioDaInstalacao,
  gravarIdentidadeInstalacao,
  lerIdentidadeInstalacao,
} from "../scripts/install/install-identity.mjs";
import { orquestrarInstalacao } from "../scripts/install/orchestrate.mjs";
import { validarReadyParaServico } from "../scripts/install/ready-gate.mjs";
import { validarBancoParaStartDesktop } from "../scripts/db/validate-desktop-start.mjs";

const { Client } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
config({ path: path.resolve(root, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const PG_BIN = "C:\\Program Files\\PostgreSQL\\19\\bin";
const PORTA = 55434;

function exe(nome) {
  return path.join(PG_BIN, `${nome}.exe`);
}

function run(bin, args, opts = {}) {
  const result = spawnSync(bin, args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: opts.timeout || 60_000,
    stdio: opts.stdio || "pipe",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${path.basename(bin)} falhou: ${(result.stderr || result.stdout || "").slice(0, 400)}`);
  }
  return result;
}

async function esperarPorta(porta) {
  for (let i = 0; i < 40; i += 1) {
    const pronto = spawnSync(exe("pg_isready"), ["-h", "127.0.0.1", "-p", String(porta)], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 5_000,
    });
    if (pronto.status === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL descartável não aceitou conexões na porta ${porta}.`);
}

async function iniciarCluster(adminPassword) {
  const dir = mkdtempSync(path.join(tmpdir(), "cds-r2-pg-"));
  const data = path.join(dir, "data");
  const pwfile = path.join(dir, "pw.txt");
  writeFileSync(pwfile, adminPassword, "utf8");
  try {
    run(exe("initdb"), [
      "-D", data, "-U", "cds_r2_admin",
      "--auth-local=scram-sha-256", "--auth-host=scram-sha-256",
      `--pwfile=${pwfile}`, "--encoding=UTF8", "--no-locale",
    ]);
    run(exe("pg_ctl"), [
      "-D", data, "-o", `-p ${PORTA} -c listen_addresses=127.0.0.1`,
      "-l", path.join(dir, "pg.log"), "-w", "start",
    ], { stdio: "ignore", timeout: 30_000 });
    await esperarPorta(PORTA);
  } catch (error) {
    spawnSync(exe("pg_ctl"), ["-D", data, "stop", "-m", "fast"], {
      windowsHide: true, timeout: 15_000, stdio: "ignore",
    });
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  return {
    dir,
    data,
    adminPassword,
    stop() {
      spawnSync(exe("pg_ctl"), ["-D", data, "stop", "-m", "fast"], {
        windowsHide: true, timeout: 30_000, stdio: "ignore",
      });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function estadoOficialSomenteLeitura() {
  if (!officialUrl) return null;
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
      "SELECT count(*)::int AS n, max(migration_name) AS last FROM cds_schema_migrations",
    );
    const vendas = await client.query("SELECT count(*)::int AS n FROM vendas");
    const comment = await client.query(
      "SELECT COALESCE(shobj_description(d.oid, 'pg_database'), '') AS comment FROM pg_database d WHERE d.datname = current_database()",
    );
    await client.query("ROLLBACK");
    return { journal: journal.rows[0], vendas: vendas.rows[0].n, comment: comment.rows[0].comment };
  } finally {
    await client.end();
  }
}

function loggerSilencioso() {
  return { info() {}, warn() {}, error() {} };
}

async function instalar(ws, database, adminPassword) {
  return orquestrarInstalacao(
    {
      mode: "apply",
      envPath: ws.envPath,
      runtimeDir: ws.runtimeDir,
      provisionArgs: [
        "--host", "127.0.0.1",
        "--port", String(PORTA),
        "--database", database,
        "--admin-user", "cds_r2_admin",
        "--env-file", ws.envPath,
      ],
    },
    {
      logger: loggerSilencioso(),
      provisionDeps: {
        logger: loggerSilencioso(),
        readPassword: async () => adminPassword,
      },
    },
  );
}

async function validarAmbos(ws, url) {
  const start = await validarBancoParaStartDesktop({ envFile: ws.envPath, runtimeDir: ws.runtimeDir });
  const gate = await validarReadyParaServico({
    runtimeDir: ws.runtimeDir,
    envPath: ws.envPath,
    databaseUrl: url,
    env: { CDS_REQUIRE_DB_READY: "1" },
  });
  return { start, gate };
}

function lerReady(runtimeDir) {
  return JSON.parse(readFileSync(path.join(runtimeDir, "install-ready.json"), "utf8"));
}

function gravarReady(runtimeDir, marker) {
  writeFileSync(path.join(runtimeDir, "install-ready.json"), `${JSON.stringify(marker, null, 2)}\n`, "utf8");
}

test("R2 impede perda ou rebaixamento da identidade em PostgreSQL descartável", { timeout: 240_000 }, async (t) => {
  const oficialAntes = await estadoOficialSomenteLeitura();
  const adminPassword = `r2_${randomBytes(12).toString("base64url")}`;
  const cluster = await iniciarCluster(adminPassword);
  const dir = mkdtempSync(path.join(tmpdir(), "cds-r2-"));
  const ws = {
    dir,
    runtimeDir: path.join(dir, "runtime"),
    envPath: path.join(dir, ".env.local"),
  };
  mkdirSync(ws.runtimeDir, { recursive: true });
  const dbNova = `cds_r2_n_${randomBytes(3).toString("hex")}`;
  const dbLegado = `cds_r2_l_${randomBytes(3).toString("hex")}`;
  assert.notEqual(dbNova, "cds_Grafica");
  assert.notEqual(dbLegado, "cds_Grafica");

  try {
    const primeira = await instalar(ws, dbNova, adminPassword);
    assert.equal(primeira.ok, true);
    const url = lerDatabaseUrlDoEnv(readFileSync(ws.envPath, "utf8"));
    const readyOriginal = lerReady(ws.runtimeDir);
    const identidadeOriginal = lerIdentidadeInstalacao(ws.runtimeDir);
    assert.equal(readyOriginal.identityFormat, "cds-install-v1");
    assert.equal(readyOriginal.installId, primeira.provision.installId);
    assert.equal(identidadeOriginal.installId, primeira.provision.installId);

    const valido = await validarAmbos(ws, url);
    assert.equal(valido.start.ok, true, valido.start.message);
    assert.equal(valido.gate.ok, true, valido.gate.message);
    t.diagnostic(`Instalação nova ${dbNova} installId=${readyOriginal.installId}`);

    const semId = { ...readyOriginal };
    delete semId.installId;
    gravarReady(ws.runtimeDir, semId);
    const r2 = await validarAmbos(ws, url);
    assert.equal(r2.start.ok, false);
    assert.equal(r2.gate.ok, false);
    assert.match(r2.start.message, /não rebaixa|sem installId|identidade/i);
    gravarReady(ws.runtimeDir, readyOriginal);

    gravarReady(ws.runtimeDir, { ...readyOriginal, installId: "ffffffffffffffffffffffffffffffff" });
    const r3 = await validarAmbos(ws, url);
    assert.equal(r3.start.ok, false);
    assert.equal(r3.gate.ok, false);
    gravarReady(ws.runtimeDir, readyOriginal);

    unlinkSync(path.join(ws.runtimeDir, "install-identity.json"));
    const r4 = await validarAmbos(ws, url);
    assert.equal(r4.start.ok, false);
    assert.equal(r4.gate.ok, false);
    gravarIdentidadeInstalacao(ws.runtimeDir, identidadeOriginal);

    writeFileSync(path.join(ws.runtimeDir, "install-identity.json"), "{corrompido", "utf8");
    const r5 = await validarAmbos(ws, url);
    assert.equal(r5.start.ok, false);
    assert.equal(r5.gate.ok, false);
    gravarIdentidadeInstalacao(ws.runtimeDir, identidadeOriginal);

    const admin = new Client({
      connectionString: `postgresql://cds_r2_admin:${encodeURIComponent(adminPassword)}@127.0.0.1:${PORTA}/postgres`,
    });
    await admin.connect();
    await admin.query(`COMMENT ON DATABASE "${dbNova}" IS '${comentarioDaInstalacao("eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee")}'`);
    const r6 = await validarAmbos(ws, url);
    assert.equal(r6.start.ok, false);
    assert.equal(r6.gate.ok, false);
    await admin.query(`COMMENT ON DATABASE "${dbNova}" IS '${comentarioDaInstalacao(readyOriginal.installId)}'`);

    const downgrade = { ...readyOriginal };
    delete downgrade.installId;
    delete downgrade.identityFormat;
    gravarReady(ws.runtimeDir, downgrade);
    const r7 = await validarAmbos(ws, url);
    assert.equal(r7.start.ok, false);
    assert.equal(r7.gate.ok, false);
    assert.match(r7.start.message, /não rebaixa|sem installId|identidade/i);
    gravarReady(ws.runtimeDir, readyOriginal);
    const restaurado = await validarAmbos(ws, url);
    assert.equal(restaurado.start.ok, true, restaurado.start.message);
    assert.equal(restaurado.gate.ok, true, restaurado.gate.message);

    const reexec = await instalar(ws, dbNova, adminPassword);
    assert.equal(reexec.ok, true);
    assert.equal(reexec.provision.installId, readyOriginal.installId);
    const readyReexec = lerReady(ws.runtimeDir);
    assert.equal(readyReexec.installId, readyOriginal.installId);
    assert.equal(lerIdentidadeInstalacao(ws.runtimeDir).installId, readyOriginal.installId);

    await admin.query(`CREATE DATABASE "${dbLegado}"`);
    await admin.query(`GRANT CONNECT ON DATABASE "${dbLegado}" TO "${APP_ROLE}"`);
    const adminLegado = new Client({
      connectionString: `postgresql://cds_r2_admin:${encodeURIComponent(adminPassword)}@127.0.0.1:${PORTA}/${dbLegado}`,
    });
    await adminLegado.connect();
    await adminLegado.query(`GRANT USAGE, CREATE ON SCHEMA public TO "${APP_ROLE}"`);
    await adminLegado.end();
    const senhaApp = decodeURIComponent(new URL(url).password);
    const urlLegado = `postgresql://${APP_ROLE}:${encodeURIComponent(senhaApp)}@127.0.0.1:${PORTA}/${dbLegado}`;
    const bootLegado = spawnSync(
      process.execPath,
      [path.resolve(root, "scripts/db/bootstrap.mjs"), "--apply", "--confirm-database", dbLegado],
      {
        cwd: root,
        env: { ...process.env, DATABASE_URL: urlLegado, CDS_DB_BACKUP_DIR: path.join(dir, "backups") },
        encoding: "utf8",
        timeout: 180_000,
      },
    );
    assert.equal(bootLegado.status, 0, bootLegado.stderr || bootLegado.stdout);
    const wsLegado = {
      dir: mkdtempSync(path.join(tmpdir(), "cds-r2-leg-")),
      runtimeDir: null,
      envPath: null,
    };
    wsLegado.runtimeDir = path.join(wsLegado.dir, "runtime");
    wsLegado.envPath = path.join(wsLegado.dir, ".env.local");
    mkdirSync(wsLegado.runtimeDir, { recursive: true });
    writeFileSync(wsLegado.envPath, `DATABASE_URL="${urlLegado}"\n`, "utf8");
    gravarReady(wsLegado.runtimeDir, {
      status: "ready",
      schema: "public",
      database: dbLegado,
      host: "127.0.0.1",
      port: PORTA,
      appRole: APP_ROLE,
      migrationsPending: 0,
    });
    assert.equal(existsSync(path.join(wsLegado.runtimeDir, "install-identity.json")), false);
    const legadoComment = await admin.query(
      `SELECT COALESCE(shobj_description(d.oid, 'pg_database'), '') AS comment FROM pg_database d WHERE d.datname = $1`,
      [dbLegado],
    );
    assert.equal(legadoComment.rows[0].comment, "");
    const legado = await validarAmbos(wsLegado, urlLegado);
    assert.equal(legado.start.ok, true, legado.start.message);
    assert.equal(legado.gate.ok, true, legado.gate.message);

    await admin.end();
    rmSync(wsLegado.dir, { recursive: true, force: true });
  } finally {
    cluster.stop();
    rmSync(dir, { recursive: true, force: true });
    const oficialDepois = await estadoOficialSomenteLeitura();
    assert.deepEqual(oficialDepois, oficialAntes);
    assert.equal(oficialDepois?.comment || "", "");
  }
});
