import { config } from "dotenv";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

config({ path: ".env.local", quiet: true });

const url = process.env.DATABASE_URL;
if (!url) {
  console.log(JSON.stringify({ ok: false, err: "DATABASE_URL_AUSENTE" }));
  process.exit(1);
}

const u = new URL(url);
const dbName = decodeURIComponent(u.pathname.replace(/^\//, ""));
const host = u.hostname;
const port = u.port || "5432";
const user = decodeURIComponent(u.username);
const pass = decodeURIComponent(u.password);
const pgBin = "C:\\Program Files\\PostgreSQL\\19\\bin";
const dumpDir = path.resolve(".tmp/entrega-01-backup");
mkdirSync(dumpDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dumpFile = path.join(dumpDir, `cds_Grafica_${stamp}.dump`);
const restoreDb = `cds_entrega01_restore_${randomBytes(4).toString("hex")}`;
const env = { ...process.env, PGPASSWORD: pass };

const out = {
  ok: false,
  sourceDb: dbName,
  host,
  dumpExit: null,
  dumpBytes: 0,
  dumpFile: path.basename(dumpFile),
  restoreDb,
  restoreCreateOk: false,
  restoreExit: null,
  verifyOk: false,
  empresas: null,
  usuarios: null,
  dropped: false,
  envLocalHasFiscalKey: /^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/m.test(readFileSync(".env.local", "utf8")),
};

const dump = spawnSync(
  path.join(pgBin, "pg_dump.exe"),
  ["-h", host, "-p", port, "-U", user, "-d", dbName, "-Fc", "-f", dumpFile],
  { env, encoding: "utf8", windowsHide: true },
);
out.dumpExit = dump.status;
out.dumpBytes = existsSync(dumpFile) ? statSync(dumpFile).size : 0;
if (dump.status !== 0) {
  out.dumpErr = String(dump.stderr || dump.stdout || "").split(/\r?\n/).slice(0, 3).join(" | ");
  console.log(JSON.stringify(out));
  process.exit(1);
}

const adminUrl = new URL(url);
adminUrl.pathname = "/postgres";
const admin = new Client({ connectionString: adminUrl.toString() });
await admin.connect();
try {
  await admin.query(`CREATE DATABASE "${restoreDb}"`);
  out.restoreCreateOk = true;
} catch (error) {
  out.createErr = String(error.message || error);
  await admin.end();
  console.log(JSON.stringify(out));
  process.exit(1);
}

const restore = spawnSync(
  path.join(pgBin, "pg_restore.exe"),
  ["-h", host, "-p", port, "-U", user, "-d", restoreDb, "--no-owner", "--no-acl", dumpFile],
  { env, encoding: "utf8", windowsHide: true },
);
out.restoreExit = restore.status;

const testUrl = new URL(url);
testUrl.pathname = `/${restoreDb}`;
const test = new Client({ connectionString: testUrl.toString() });
await test.connect();
try {
  out.empresas = (await test.query("select count(*)::int n from empresas")).rows[0].n;
  out.usuarios = (await test.query("select count(*)::int n from usuarios")).rows[0].n;
  out.verifyOk = Number(out.empresas) >= 1 && Number(out.usuarios) >= 1;
} catch (error) {
  out.verifyErr = String(error.message || error);
} finally {
  await test.end();
}

try {
  await admin.query(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
    [restoreDb],
  );
  await admin.query(`DROP DATABASE "${restoreDb}"`);
  out.dropped = true;
} catch (error) {
  out.dropErr = String(error.message || error);
}
await admin.end();

out.ok = out.dumpBytes > 0 && out.restoreCreateOk && out.verifyOk && out.dropped;
console.log(JSON.stringify(out));
process.exit(out.ok ? 0 : 1);
