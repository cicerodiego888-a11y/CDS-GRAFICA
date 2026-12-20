/**
 * CG-DB-BOOTSTRAP-06-R1 — provisionamento real em PostgreSQL descartável.
 * Não usa cds_Grafica, bancos de clientes nem credenciais oficiais no fluxo de teste.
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
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { test } from "node:test";
import { APP_ROLE, lerDatabaseUrlDoEnv, provisionarPostgres } from "../scripts/install/postgres-provision.mjs";
import { comentarioDaInstalacao, lerIdentidadeInstalacao } from "../scripts/install/install-identity.mjs";
import { orquestrarInstalacao } from "../scripts/install/orchestrate.mjs";
import { validarReadyParaServico } from "../scripts/install/ready-gate.mjs";
import { validarBancoParaStartDesktop } from "../scripts/db/validate-desktop-start.mjs";

const { Client } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
config({ path: path.resolve(root, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const PG_BIN = "C:\\Program Files\\PostgreSQL\\19\\bin";

function exe(nome) {
  return path.join(PG_BIN, `${nome}.exe`);
}

function senhaTeste(prefixo) {
  return `${prefixo}_${randomBytes(12).toString("base64url")}`;
}

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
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
    return {
      journal: journal.rows[0],
      vendas: vendas.rows[0].n,
      comment: comment.rows[0].comment,
    };
  } finally {
    await client.end();
  }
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

async function iniciarCluster({ porta, adminUser, adminPassword }) {
  const dir = mkdtempSync(path.join(tmpdir(), `cds-r1-pg-${porta}-`));
  const data = path.join(dir, "data");
  const pwfile = path.join(dir, "pw.txt");
  writeFileSync(pwfile, adminPassword, "utf8");
  try {
    run(exe("initdb"), [
      "-D", data,
      "-U", adminUser,
      "--auth-local=scram-sha-256",
      "--auth-host=scram-sha-256",
      `--pwfile=${pwfile}`,
      "--encoding=UTF8",
      "--no-locale",
    ]);
    // No Windows, pg_ctl start com stdout em pipe pode não encerrar mesmo com o servidor pronto.
    run(exe("pg_ctl"), [
      "-D", data,
      "-o", `-p ${porta} -c listen_addresses=127.0.0.1`,
      "-l", path.join(dir, "pg.log"),
      "-w",
      "start",
    ], { stdio: "ignore", timeout: 30_000 });
    await esperarPorta(porta);
  } catch (error) {
    spawnSync(exe("pg_ctl"), ["-D", data, "stop", "-m", "fast"], {
      windowsHide: true,
      timeout: 15_000,
      stdio: "ignore",
    });
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  const adminUrl = `postgresql://${adminUser}:${encodeURIComponent(adminPassword)}@127.0.0.1:${porta}/postgres`;
  const probe = new Client({ connectionString: adminUrl });
  await probe.connect();
  const id = await probe.query("SELECT current_database() AS db, inet_server_port() AS porta");
  assert.equal(id.rows[0].db, "postgres");
  assert.equal(Number(id.rows[0].porta), porta);
  const oficial = await probe.query("SELECT 1 FROM pg_database WHERE datname = 'cds_Grafica'");
  assert.equal(oficial.rowCount, 0);
  await probe.end();
  return {
    dir,
    data,
    porta,
    adminUser,
    adminPassword,
    adminUrl,
    stop() {
      spawnSync(exe("pg_ctl"), ["-D", data, "stop", "-m", "fast"], {
        encoding: "utf8",
        windowsHide: true,
        timeout: 30_000,
        stdio: "ignore",
      });
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function workspaceInstalacao(rotulo) {
  const dir = mkdtempSync(path.join(tmpdir(), `cds-r1-${rotulo}-`));
  const runtimeDir = path.join(dir, "runtime");
  mkdirSync(runtimeDir, { recursive: true });
  return { dir, runtimeDir, envPath: path.join(dir, ".env.local") };
}

function loggerSilencioso() {
  return { info() {}, warn() {}, error() {} };
}

async function instalar({ cluster, database, ws }) {
  const result = await orquestrarInstalacao(
    {
      mode: "apply",
      envPath: ws.envPath,
      runtimeDir: ws.runtimeDir,
      provisionArgs: [
        "--host", "127.0.0.1",
        "--port", String(cluster.porta),
        "--database", database,
        "--admin-user", cluster.adminUser,
        "--env-file", ws.envPath,
      ],
    },
    {
      logger: loggerSilencioso(),
      provisionDeps: {
        logger: loggerSilencioso(),
        readPassword: async () => cluster.adminPassword,
      },
    },
  );
  assert.equal(result.ok, true);
  return result;
}

test("R1 provisiona A e B em PostgreSQL descartável e bloqueia cruzamentos", { timeout: 240_000 }, async (t) => {
  const oficialAntes = await estadoOficialSomenteLeitura();
  const adminUser = "cds_r1_admin";
  const clusterA = await iniciarCluster({
    porta: 55432,
    adminUser,
    adminPassword: senhaTeste("r1a"),
  });
  const clusterB = await iniciarCluster({
    porta: 55433,
    adminUser,
    adminPassword: senhaTeste("r1b"),
  });
  const wsA = workspaceInstalacao("a");
  const wsB = workspaceInstalacao("b");
  const dbA = `cds_r1_a_${randomBytes(3).toString("hex")}`;
  const dbB = `cds_r1_b_${randomBytes(3).toString("hex")}`;
  assert.notEqual(dbA, "cds_Grafica");
  assert.notEqual(dbB, "cds_Grafica");
  assert.notEqual(dbA, dbB);

  try {
    t.diagnostic(`Cluster A 127.0.0.1:${clusterA.porta} db=${dbA}; cluster B 127.0.0.1:${clusterB.porta} db=${dbB}`);

    const instA = await instalar({ cluster: clusterA, database: dbA, ws: wsA });
    const urlA = lerDatabaseUrlDoEnv(readFileSync(wsA.envPath, "utf8"));
    assert.ok(urlA);
    assert.equal(nomeBanco(urlA), dbA);
    assert.equal(decodeURIComponent(new URL(urlA).username), APP_ROLE);
    assert.equal(Number(new URL(urlA).port), clusterA.porta);
    assert.equal(instA.provision.databaseCriado, true);
    assert.equal(instA.provision.roleCriada, true);
    assert.match(instA.provision.installId, /^[a-f0-9]{32}$/);

    const identidadeA = lerIdentidadeInstalacao(wsA.runtimeDir);
    assert.equal(identidadeA.installId, instA.provision.installId);
    assert.equal(identidadeA.database, dbA);
    const readyA = JSON.parse(readFileSync(path.join(wsA.runtimeDir, "install-ready.json"), "utf8"));
    assert.equal(readyA.database, dbA);
    assert.equal(readyA.installId, instA.provision.installId);
    assert.equal(readyA.appRole, APP_ROLE);

    const clientA = new Client({ connectionString: urlA });
    await clientA.connect();
    const provaA = await clientA.query(`
      SELECT current_database() AS db,
             current_user AS u,
             COALESCE(shobj_description(d.oid, 'pg_database'), '') AS comment
      FROM pg_database d WHERE d.datname = current_database()
    `);
    assert.equal(provaA.rows[0].db, dbA);
    assert.equal(provaA.rows[0].u, APP_ROLE);
    assert.equal(provaA.rows[0].comment, comentarioDaInstalacao(instA.provision.installId));
    const journalA = await clientA.query("SELECT count(*)::int AS n FROM cds_schema_migrations");
    assert.ok(journalA.rows[0].n > 0);
    await clientA.query("INSERT INTO empresas (razao_social) VALUES ('Cliente R1 A')");
    await clientA.end();

    const startA = await validarBancoParaStartDesktop({ envFile: wsA.envPath, runtimeDir: wsA.runtimeDir });
    assert.equal(startA.ok, true, startA.message);
    const gateA = await validarReadyParaServico({
      runtimeDir: wsA.runtimeDir,
      envPath: wsA.envPath,
      databaseUrl: urlA,
      env: { CDS_REQUIRE_DB_READY: "1" },
    });
    assert.equal(gateA.ok, true, gateA.message);

    const instB = await instalar({ cluster: clusterB, database: dbB, ws: wsB });
    const urlB = lerDatabaseUrlDoEnv(readFileSync(wsB.envPath, "utf8"));
    assert.equal(nomeBanco(urlB), dbB);
    assert.equal(Number(new URL(urlB).port), clusterB.porta);
    assert.notEqual(instB.provision.installId, instA.provision.installId);
    const identidadeB = lerIdentidadeInstalacao(wsB.runtimeDir);
    assert.equal(identidadeB.installId, instB.provision.installId);
    assert.equal(identidadeB.database, dbB);
    const readyB = JSON.parse(readFileSync(path.join(wsB.runtimeDir, "install-ready.json"), "utf8"));
    assert.equal(readyB.database, dbB);
    assert.equal(readyB.installId, instB.provision.installId);

    const clientB = new Client({ connectionString: urlB });
    await clientB.connect();
    const provaB = await clientB.query(`
      SELECT current_database() AS db,
             COALESCE(shobj_description(d.oid, 'pg_database'), '') AS comment
      FROM pg_database d WHERE d.datname = current_database()
    `);
    assert.equal(provaB.rows[0].db, dbB);
    assert.equal(provaB.rows[0].comment, comentarioDaInstalacao(instB.provision.installId));
    const empresasB = await clientB.query("SELECT count(*)::int AS n FROM empresas");
    assert.equal(empresasB.rows[0].n, 0);
    await clientB.end();

    const startB = await validarBancoParaStartDesktop({ envFile: wsB.envPath, runtimeDir: wsB.runtimeDir });
    assert.equal(startB.ok, true, startB.message);
    const gateB = await validarReadyParaServico({
      runtimeDir: wsB.runtimeDir,
      envPath: wsB.envPath,
      databaseUrl: urlB,
      env: { CDS_REQUIRE_DB_READY: "1" },
    });
    assert.equal(gateB.ok, true, gateB.message);

    const startCruzadoRuntime = await validarBancoParaStartDesktop({
      envFile: wsA.envPath,
      runtimeDir: wsB.runtimeDir,
    });
    assert.equal(startCruzadoRuntime.ok, false);
    const startCruzadoUrl = await validarBancoParaStartDesktop({
      envFile: wsB.envPath,
      runtimeDir: wsA.runtimeDir,
    });
    assert.equal(startCruzadoUrl.ok, false);

    const envCruzadoA = path.join(wsA.dir, ".env.cruzado");
    writeFileSync(envCruzadoA, `DATABASE_URL="${urlB}"\n`, "utf8");
    const startUrlBReadyA = await validarBancoParaStartDesktop({
      envFile: envCruzadoA,
      runtimeDir: wsA.runtimeDir,
    });
    assert.equal(startUrlBReadyA.ok, false);

    const runtimeIdAlheio = path.join(wsA.dir, "runtime-id-alheio");
    mkdirSync(runtimeIdAlheio, { recursive: true });
    writeFileSync(
      path.join(runtimeIdAlheio, "install-ready.json"),
      `${JSON.stringify({ ...readyA, installId: instB.provision.installId }, null, 2)}\n`,
      "utf8",
    );
    writeFileSync(
      path.join(runtimeIdAlheio, "install-identity.json"),
      `${JSON.stringify({ installId: instB.provision.installId, database: dbA }, null, 2)}\n`,
      "utf8",
    );
    const startIdAlheio = await validarBancoParaStartDesktop({
      envFile: wsA.envPath,
      runtimeDir: runtimeIdAlheio,
    });
    assert.equal(startIdAlheio.ok, false);
    assert.match(startIdAlheio.message, /não pertence a esta instalação|divergem/i);

    const gateCruzado = await validarReadyParaServico({
      runtimeDir: wsA.runtimeDir,
      envPath: wsA.envPath,
      databaseUrl: urlB,
      env: { CDS_REQUIRE_DB_READY: "1" },
    });
    assert.equal(gateCruzado.ok, false);
    assert.equal(gateCruzado.codigo, "IDENTIDADE_INCOMPATIVEL");

    const gateIdAlheio = await validarReadyParaServico({
      runtimeDir: runtimeIdAlheio,
      envPath: wsA.envPath,
      databaseUrl: urlA,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    });
    assert.equal(gateIdAlheio.ok, false);
    assert.equal(gateIdAlheio.codigo, "IDENTIDADE_INCOMPATIVEL");

    const wsInvasao = workspaceInstalacao("invasao");
    await assert.rejects(
      () =>
        provisionarPostgres(
          {
            mode: "apply",
            host: "127.0.0.1",
            port: clusterA.porta,
            database: dbA,
            adminUser: clusterA.adminUser,
            adminPassword: clusterA.adminPassword,
            envPath: wsInvasao.envPath,
            runtimeDir: wsInvasao.runtimeDir,
          },
          { logger: loggerSilencioso() },
        ),
      /outra instalação|não foi comprovada|exclusivo/i,
    );

    const aindaA = new Client({ connectionString: urlA });
    await aindaA.connect();
    const empresasA = await aindaA.query("SELECT razao_social FROM empresas");
    assert.deepEqual(empresasA.rows, [{ razao_social: "Cliente R1 A" }]);
    await aindaA.end();
    rmSync(wsInvasao.dir, { recursive: true, force: true });
  } finally {
    clusterA.stop();
    clusterB.stop();
    rmSync(wsA.dir, { recursive: true, force: true });
    rmSync(wsB.dir, { recursive: true, force: true });
    const oficialDepois = await estadoOficialSomenteLeitura();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
