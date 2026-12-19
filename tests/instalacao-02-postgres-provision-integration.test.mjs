/**
 * Integração PostgreSQL descartável — CG-INSTALACAO-02.
 * Nunca altera cds_Grafica oficial.
 * Requer INSTALACAO02_ADMIN_URL (superuser/CREATEDB) apontando ao DB de manutenção.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  APP_ROLE,
  lerDatabaseUrlDoEnv,
  provisionarPostgres,
} from "../scripts/install/postgres-provision.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(root, ".env.local"), quiet: true });

const adminUrl = process.env.INSTALACAO02_ADMIN_URL || null;
const officialUrl = process.env.DATABASE_URL || null;

function assertNotOfficialTarget(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) {
    const officialDb = decodeURIComponent(new URL(officialUrl).pathname.replace(/^\//, ""));
    assert.notEqual(databaseName, officialDb);
  }
}

test("integração: provisiona DB descartável com role restrita", async (t) => {
  if (!adminUrl) {
    t.diagnostic(
      "IMPEDIMENTO: INSTALACAO02_ADMIN_URL ausente. " +
        "Role app do lab sem CREATEDB; não usar cds_Grafica oficial. " +
        "Integração PostgreSQL NÃO aprovada neste ambiente.",
    );
    assert.ok(true, "impedimento registrado — sem escrita no oficial");
    return;
  }

  let parsed;
  try {
    parsed = new URL(adminUrl);
  } catch {
    assert.fail("INSTALACAO02_ADMIN_URL inválida");
  }
  assert.ok(["127.0.0.1", "localhost", "::1"].includes(parsed.hostname), "admin URL deve ser local");

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  const priv = await admin.query(
    "SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
  );
  if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
    await admin.end();
    t.diagnostic(
      "IMPEDIMENTO: usuário de INSTALACAO02_ADMIN_URL sem CREATEDB/superuser. " +
        "Integração não executada; oficial não alterado.",
    );
    assert.ok(true, "impedimento de privilégio");
    return;
  }

  const tag = randomBytes(4).toString("hex");
  const databaseName = `cds_inst02_${tag}`;
  const roleName = APP_ROLE;
  assertNotOfficialTarget(databaseName);

  const dir = mkdtempSync(join(tmpdir(), "cds-inst02-"));
  const envPath = join(dir, ".env.local");

  try {
    const roleExists = await admin.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [roleName]);
    if (roleExists.rowCount > 0) {
      t.diagnostic(
        `Role ${roleName} já existe no cluster; preserva senha (sem rotação).`,
      );
    }

    await admin.query(`CREATE DATABASE "${databaseName}"`);

    if (roleExists.rowCount > 0 && !process.env.INSTALACAO02_APP_PASSWORD) {
      t.diagnostic(
        "Limitação: role app já existe sem INSTALACAO02_APP_PASSWORD — " +
          "CREATE ROLE integral / env write não comprovados neste cluster compartilhado. " +
          "Flags restritas da role serão verificadas; database descartável será removido.",
      );
      const flags = await admin.query(
        `SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = $1`,
        [roleName],
      );
      assert.equal(flags.rows[0].rolsuper, false);
      assert.equal(flags.rows[0].rolcreatedb, false);
      assert.equal(flags.rows[0].rolcreaterole, false);
      return;
    }

    if (roleExists.rowCount > 0 && process.env.INSTALACAO02_APP_PASSWORD) {
      const appUrl =
        `postgresql://${roleName}:${encodeURIComponent(process.env.INSTALACAO02_APP_PASSWORD)}` +
        `@${parsed.hostname}:${parsed.port || 5432}/${databaseName}`;
      writeFileSync(envPath, `DATABASE_URL="${appUrl}"\n`, "utf8");
    }

    const r = await provisionarPostgres(
      {
        mode: "apply",
        host: parsed.hostname,
        port: Number(parsed.port || 5432),
        database: databaseName,
        adminUser: decodeURIComponent(parsed.username),
        adminPassword: decodeURIComponent(parsed.password),
        envPath,
      },
      {
        logger: { info() {}, warn() {}, error() {} },
      },
    );
    assert.equal(r.ok, true);
    assert.equal(r.databaseCriado, false);

    const flags = await admin.query(
      `SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = $1`,
      [roleName],
    );
    assert.equal(flags.rows[0].rolsuper, false);
    assert.equal(flags.rows[0].rolcreatedb, false);
    assert.equal(flags.rows[0].rolcreaterole, false);

    if (existsSync(envPath)) {
      const url = lerDatabaseUrlDoEnv(readFileSync(envPath, "utf8"));
      assert.ok(url);
      const app = new pg.Client({ connectionString: url });
      await app.connect();
      const who = await app.query("SELECT current_user AS u, current_database() AS d");
      assert.equal(who.rows[0].u, roleName);
      assert.equal(who.rows[0].d, databaseName);
      await app.end();
    }
  } finally {
    try {
      await admin.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
         WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [databaseName],
      );
      await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
    } catch (e) {
      t.diagnostic(`cleanup: ${e.message}`);
    }
    try {
      await admin.end();
    } catch {
      /* ignore */
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
