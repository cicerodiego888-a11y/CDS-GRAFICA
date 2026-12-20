/**
 * CG-DB-BOOTSTRAP-06 — isolamento de banco por instalação.
 * PostgreSQL descartável. Nunca usa cds_Grafica como alvo de escrita.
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
import { provisionarPostgres } from "../scripts/install/postgres-provision.mjs";
import {
  comentarioDaInstalacao,
  gravarIdentidadeInstalacao,
} from "../scripts/install/install-identity.mjs";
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
  const senha = lerSenhaPgpass("postgres", "postgres");
  if (!senha) return null;
  return `postgresql://postgres:${encodeURIComponent(senha)}@127.0.0.1:5432/postgres`;
}

function runBootstrap(databaseUrl, args) {
  return spawnSync(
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
}

async function estadoOficial() {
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

async function criarBanco(admin, prefixo) {
  const nome = `${prefixo}_${randomBytes(4).toString("hex")}`;
  assertNaoOficial(nome);
  await admin.query(`CREATE DATABASE "${nome}"`);
  return nome;
}

async function encerrarBanco(admin, nome) {
  if (!nome) return;
  assertNaoOficial(nome);
  await admin.query(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
    [nome],
  );
  await admin.query(`DROP DATABASE IF EXISTS "${nome}"`);
}

function urlPara(adminUrl, database) {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

function escreverInstalacao(dir, databaseUrl, marker, identidade) {
  const envPath = path.join(dir, ".env.local");
  const runtimeDir = path.join(dir, "runtime");
  mkdirSync(runtimeDir, { recursive: true });
  writeFileSync(envPath, `DATABASE_URL="${databaseUrl}"\n`, "utf8");
  writeFileSync(path.join(runtimeDir, "install-ready.json"), `${JSON.stringify(marker, null, 2)}\n`, "utf8");
  gravarIdentidadeInstalacao(runtimeDir, identidade);
  return { envFile: envPath, runtimeDir };
}

test("instalacoes distintas isolam bancos e recusam reuso indevido", async (t) => {
  const oficialAntes = await estadoOficial();
  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    t.diagnostic("IMPEDIMENTO: sem credencial CREATEDB. Oficial não usado.");
    assert.fail("Sem PostgreSQL descartável.");
  }
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  const priv = await admin.query(
    "SELECT current_database() AS db, rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
  );
  assert.equal(priv.rows[0].db, "postgres");
  if (!priv.rows[0].rolcreatedb && !priv.rows[0].rolsuper) {
    await admin.end();
    assert.fail("role admin sem CREATEDB");
  }

  const nomes = [];
  const clientes = [];
  const workA = mkdtempSync(path.join(tmpdir(), "cds-boot06-a-"));
  const workB = mkdtempSync(path.join(tmpdir(), "cds-boot06-b-"));
  try {
    const dbA = await criarBanco(admin, "cds_boot06a");
    const dbB = await criarBanco(admin, "cds_boot06b");
    const dbVazio = await criarBanco(admin, "cds_boot06v");
    const dbPovoado = await criarBanco(admin, "cds_boot06p");
    const dbJournal = await criarBanco(admin, "cds_boot06j");
    const dbEstrutura = await criarBanco(admin, "cds_boot06s");
    nomes.push(dbA, dbB, dbVazio, dbPovoado, dbJournal, dbEstrutura);

    const idA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const idB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    await admin.query(`COMMENT ON DATABASE "${dbA}" IS '${comentarioDaInstalacao(idA)}'`);
    await admin.query(`COMMENT ON DATABASE "${dbB}" IS '${comentarioDaInstalacao(idB)}'`);

    const urlA = urlPara(adminUrl, dbA);
    const urlB = urlPara(adminUrl, dbB);
    const applyA = runBootstrap(urlA, ["--apply", "--confirm-database", dbA]);
    const applyB = runBootstrap(urlB, ["--apply", "--confirm-database", dbB]);
    assert.equal(applyA.status, 0, applyA.stderr || applyA.stdout);
    assert.equal(applyB.status, 0, applyB.stderr || applyB.stdout);

    const clientA = new Client({ connectionString: urlA });
    const clientB = new Client({ connectionString: urlB });
    clientA.on("error", () => {});
    clientB.on("error", () => {});
    await clientA.connect();
    await clientB.connect();
    clientes.push(clientA, clientB);
    await clientA.query("INSERT INTO empresas (razao_social) VALUES ('Cliente A')");
    const empresasA = await clientA.query("SELECT count(*)::int AS n FROM empresas");
    const empresasB = await clientB.query("SELECT count(*)::int AS n FROM empresas");
    assert.equal(empresasA.rows[0].n, 1);
    assert.equal(empresasB.rows[0].n, 0);

    const markerA = {
      status: "ready",
      schema: "public",
      database: dbA,
      host: "127.0.0.1",
      port: 5432,
      appRole: "postgres",
      migrationsPending: 0,
      installId: idA,
    };
    const markerB = {
      ...markerA,
      database: dbB,
      installId: idB,
    };
    assert.equal(nomeBanco(urlA), dbA);
    assert.equal(nomeBanco(urlB), dbB);
    assert.notEqual(nomeBanco(urlA), nomeBanco(urlB));
    const instA = escreverInstalacao(workA, urlA, markerA, { installId: idA, database: dbA, host: "127.0.0.1", port: 5432 });
    const instB = escreverInstalacao(workB, urlB, markerB, { installId: idB, database: dbB, host: "127.0.0.1", port: 5432 });
    const readyA = JSON.parse(readFileSync(path.join(instA.runtimeDir, "install-ready.json"), "utf8"));
    const readyB = JSON.parse(readFileSync(path.join(instB.runtimeDir, "install-ready.json"), "utf8"));
    assert.equal(readyA.database, dbA);
    assert.equal(readyA.installId, idA);
    assert.equal(readyB.database, dbB);
    assert.equal(readyB.installId, idB);

    const startA = await validarBancoParaStartDesktop(instA);
    const startB = await validarBancoParaStartDesktop(instB);
    assert.equal(startA.ok, true, startA.message);
    assert.equal(startB.ok, true, startB.message);
    assert.equal(startA.database, dbA);
    assert.equal(startB.database, dbB);
    assert.notEqual(dbA, dbB);

    const cruzado = await validarBancoParaStartDesktop({
      envFile: instA.envFile,
      runtimeDir: instB.runtimeDir,
    });
    assert.equal(cruzado.ok, false);
    assert.equal(cruzado.code, "BANCO_DIVERGENTE");

    const envCruzado = path.join(workA, ".env.cruzado");
    writeFileSync(envCruzado, `DATABASE_URL="${urlB}"\n`, "utf8");
    const startCruzado = await validarBancoParaStartDesktop({
      envFile: envCruzado,
      runtimeDir: instA.runtimeDir,
    });
    assert.equal(startCruzado.ok, false);
    assert.equal(startCruzado.code, "BANCO_DIVERGENTE");

    const runtimeIdAlheio = path.join(workA, "runtime-id-alheio");
    mkdirSync(runtimeIdAlheio, { recursive: true });
    writeFileSync(
      path.join(runtimeIdAlheio, "install-ready.json"),
      `${JSON.stringify({ ...markerA, installId: idB }, null, 2)}\n`,
      "utf8",
    );
    gravarIdentidadeInstalacao(runtimeIdAlheio, { installId: idB, database: dbA, host: "127.0.0.1", port: 5432 });
    const startIdAlheio = await validarBancoParaStartDesktop({
      envFile: instA.envFile,
      runtimeDir: runtimeIdAlheio,
    });
    assert.equal(startIdAlheio.ok, false);
    assert.equal(startIdAlheio.code, "BANCO_DIVERGENTE");
    assert.match(startIdAlheio.message, /não pertence a esta instalação|divergem/i);

    const envPovoado = path.join(workA, ".env.povoado");
    const runtimePovoado = path.join(workA, "runtime-povoado");
    mkdirSync(runtimePovoado, { recursive: true });
    const urlPovoado = urlPara(adminUrl, dbPovoado);
    const bootP = runBootstrap(urlPovoado, ["--apply", "--confirm-database", dbPovoado]);
    assert.equal(bootP.status, 0, bootP.stderr || bootP.stdout);
    const clientP = new Client({ connectionString: urlPovoado });
    clientP.on("error", () => {});
    await clientP.connect();
    clientes.push(clientP);
    await clientP.query("INSERT INTO empresas (razao_social) VALUES ('Outra Instalacao')");
    const journalPAntes = await clientP.query("SELECT count(*)::int AS n FROM cds_schema_migrations");
    const empresasPAntes = await clientP.query("SELECT razao_social FROM empresas");

    const senhaAdmin = decodeURIComponent(new URL(adminUrl).password);
    await assert.rejects(
      () =>
        provisionarPostgres(
          {
            mode: "apply",
            host: "127.0.0.1",
            port: 5432,
            database: dbPovoado,
            adminUser: "postgres",
            adminPassword: senhaAdmin,
            envPath: envPovoado,
            runtimeDir: runtimePovoado,
          },
          { logger: { info() {}, warn() {}, error() {} } },
        ),
      /não foi comprovada|exclusivo|outra instalação/i,
    );
    const journalPDepois = await clientP.query("SELECT count(*)::int AS n FROM cds_schema_migrations");
    const empresasPDepois = await clientP.query("SELECT razao_social FROM empresas");
    assert.equal(journalPDepois.rows[0].n, journalPAntes.rows[0].n);
    assert.deepEqual(empresasPDepois.rows, empresasPAntes.rows);

    await admin.query(`COMMENT ON DATABASE "${dbA}" IS '${comentarioDaInstalacao(idA)}'`);
    await assert.rejects(
      () =>
        provisionarPostgres(
          {
            mode: "apply",
            host: "127.0.0.1",
            port: 5432,
            database: dbA,
            adminUser: "postgres",
            adminPassword: senhaAdmin,
            envPath: path.join(workB, ".env.invasao"),
            runtimeDir: path.join(workB, "runtime-invasao"),
          },
          { logger: { info() {}, warn() {}, error() {} } },
        ),
      /outra instalação|exclusivo/i,
    );
    const aindaA = await clientA.query("SELECT razao_social FROM empresas");
    assert.deepEqual(aindaA.rows, [{ razao_social: "Cliente A" }]);

    const urlJournal = urlPara(adminUrl, dbJournal);
    const bootJ = runBootstrap(urlJournal, ["--apply", "--confirm-database", dbJournal]);
    assert.equal(bootJ.status, 0, bootJ.stderr || bootJ.stdout);
    const clientJ = new Client({ connectionString: urlJournal });
    clientJ.on("error", () => {});
    await clientJ.connect();
    clientes.push(clientJ);
    const journalJAntes = await clientJ.query("SELECT count(*)::int AS n FROM cds_schema_migrations");
    assert.ok(journalJAntes.rows[0].n > 0);
    await assert.rejects(
      () =>
        provisionarPostgres(
          {
            mode: "apply",
            host: "127.0.0.1",
            port: 5432,
            database: dbJournal,
            adminUser: "postgres",
            adminPassword: senhaAdmin,
            envPath: path.join(workA, ".env.journal"),
            runtimeDir: path.join(workA, "runtime-journal"),
          },
          { logger: { info() {}, warn() {}, error() {} } },
        ),
      /não foi comprovada|journal|exclusivo|outra instalação/i,
    );
    const journalJDepois = await clientJ.query("SELECT count(*)::int AS n FROM cds_schema_migrations");
    assert.equal(journalJDepois.rows[0].n, journalJAntes.rows[0].n);

    const urlEstrutura = urlPara(adminUrl, dbEstrutura);
    const clientS = new Client({ connectionString: urlEstrutura });
    clientS.on("error", () => {});
    await clientS.connect();
    clientes.push(clientS);
    await clientS.query("CREATE TABLE estrutura_alheia (id integer PRIMARY KEY)");
    await assert.rejects(
      () =>
        provisionarPostgres(
          {
            mode: "apply",
            host: "127.0.0.1",
            port: 5432,
            database: dbEstrutura,
            adminUser: "postgres",
            adminPassword: senhaAdmin,
            envPath: path.join(workA, ".env.estrutura"),
            runtimeDir: path.join(workA, "runtime-estrutura"),
          },
          { logger: { info() {}, warn() {}, error() {} } },
        ),
      /não foi comprovada|estrutura|exclusivo|outra instalação/i,
    );
    const tabelaS = await clientS.query("SELECT to_regclass('public.estrutura_alheia') AS t");
    assert.equal(tabelaS.rows[0].t, "estrutura_alheia");

    const envVazio = path.join(workA, ".env.vazio");
    const runtimeVazio = path.join(workA, "runtime-vazio");
    try {
      const vazio = await provisionarPostgres(
        {
          mode: "dry-run",
          host: "127.0.0.1",
          port: 5432,
          database: dbVazio,
          adminUser: "postgres",
          adminPassword: senhaAdmin,
          envPath: envVazio,
          runtimeDir: runtimeVazio,
        },
        { logger: { info() {}, warn() {}, error() {} } },
      );
      assert.equal(vazio.ok, true);
    } catch (error) {
      assert.doesNotMatch(
        String(error.message),
        /não foi comprovada|outra instalação|já possui dados/i,
      );
    }
    const clientV = new Client({ connectionString: urlPara(adminUrl, dbVazio) });
    await clientV.connect();
    clientes.push(clientV);
    const tabelasV = await clientV.query(`
      SELECT count(*)::int AS n FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    assert.equal(tabelasV.rows[0].n, 0);
    await clientV.end();

  } finally {
    for (const cliente of clientes) {
      try {
        await cliente.end();
      } catch {
        /* ignore */
      }
    }
    for (const nome of nomes) {
      try {
        await encerrarBanco(admin, nome);
      } catch {
        /* ignore */
      }
    }
    await admin.end();
    rmSync(workA, { recursive: true, force: true });
    rmSync(workB, { recursive: true, force: true });
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
