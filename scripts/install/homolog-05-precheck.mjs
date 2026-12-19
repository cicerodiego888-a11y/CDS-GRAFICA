/**
 * CG-INSTALACAO-05 — pré-checagem somente leitura do lab.
 * Não cria DB, não altera oficial, não provisiona.
 */
import dotenv from "dotenv";
import pg from "pg";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: resolve(root, ".env.local"), quiet: true });

const out = {
  hasInstalacao02AdminUrl: Boolean(process.env.INSTALACAO02_ADMIN_URL),
  winswPresent: existsSync(resolve(root, "tools/winsw/WinSW.exe")),
  node: process.version,
  official: null,
  roleFlags: null,
  createDatabaseDenied: null,
  publicTableCount: null,
  error: null,
};

try {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ausente");
  const parsed = new URL(url);
  out.official = {
    host: parsed.hostname,
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    user: decodeURIComponent(parsed.username),
  };

  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8000 });
  await client.connect();
  const who = await client.query(
    "select current_user as u, current_database() as d, current_setting('server_version') as v",
  );
  out.official.connectedAs = who.rows[0].u;
  out.official.connectedDb = who.rows[0].d;
  out.official.version = who.rows[0].v;

  const flags = await client.query(
    "select rolsuper, rolcreatedb, rolcreaterole from pg_roles where rolname = current_user",
  );
  out.roleFlags = flags.rows[0];

  try {
    await client.query("CREATE DATABASE cds_inst05_probe_should_fail");
    out.createDatabaseDenied = false;
  } catch (e) {
    out.createDatabaseDenied = true;
    out.createDatabaseError = String(e.message).slice(0, 160);
  }

  const tables = await client.query(
    `select count(*)::int as n from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE'`,
  );
  out.publicTableCount = tables.rows[0].n;
  await client.end();
} catch (e) {
  out.error = String(e.message).slice(0, 200);
}

console.log(JSON.stringify(out, null, 2));
