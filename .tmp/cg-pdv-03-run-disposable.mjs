import { randomBytes } from "crypto";
import { spawnSync } from "child_process";
import { resolve } from "path";
import { config } from "dotenv";
import pg from "pg";

config({ path: resolve(".env.local"), quiet: true });
const root = resolve(".");
const schema = `pdv03_${randomBytes(6).toString("hex")}`;
console.log(JSON.stringify({ phase: "start", schema }));

const apply = spawnSync(
  process.execPath,
  [resolve(root, "scripts/db/bootstrap.mjs"), "--apply", "--schema", schema],
  { cwd: root, env: process.env, encoding: "utf8", timeout: 180_000 },
);
process.stdout.write(apply.stdout || "");
process.stderr.write(apply.stderr || "");
if (apply.status !== 0) {
  console.error(JSON.stringify({ phase: "bootstrap", ok: false, status: apply.status }));
  process.exit(1);
}

const validate = spawnSync(
  process.execPath,
  [resolve(root, ".tmp/cg-pdv-03-validate-schema.mjs"), schema],
  { cwd: root, env: process.env, encoding: "utf8", timeout: 60_000 },
);
process.stdout.write(validate.stdout || "");
process.stderr.write(validate.stderr || "");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  await pool.query(`DROP SCHEMA IF EXISTS "${schema.replaceAll('"', '""')}" CASCADE`);
  console.log(JSON.stringify({ phase: "cleanup", dropped: schema }));
} finally {
  await pool.end();
}

if (validate.status !== 0) {
  console.error(JSON.stringify({ phase: "validate", ok: false }));
  process.exit(1);
}
console.log(JSON.stringify({ phase: "done", ok: true, schema }));
