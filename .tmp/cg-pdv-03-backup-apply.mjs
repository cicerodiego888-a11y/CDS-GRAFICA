/**
 * Backup + apply 0018 no public (oficial). Não imprime credenciais.
 */
import { createHash, randomBytes } from "crypto";
import { spawnSync } from "child_process";
import { mkdir, readFile, writeFile } from "fs/promises";
import { resolve } from "path";
import { config } from "dotenv";
import pg from "pg";

config({ path: resolve(".env.local"), quiet: true });
const url = new URL(process.env.DATABASE_URL);
if (url.pathname.replace(/^\//, "") !== "cds_Grafica") {
  console.error(JSON.stringify({ ok: false, error: "DATABASE_URL nao aponta para cds_Grafica" }));
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupDir = resolve(".tmp/pdv-03-backup");
await mkdir(backupDir, { recursive: true });
const dumpFile = resolve(backupDir, `cds_Grafica_pdv03_${stamp}.dump`);
const metaFile = resolve(backupDir, `cds_Grafica_pdv03_${stamp}.meta.json`);

const pgDump = "C:\\Program Files\\PostgreSQL\\19\\bin\\pg_dump.exe";
const env = {
  ...process.env,
  PGHOST: url.hostname,
  PGPORT: url.port || "5432",
  PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: "cds_Grafica",
};

console.log(JSON.stringify({ phase: "backup_start", dumpFile: dumpFile.replace(/\\/g, "/") }));
const dump = spawnSync(pgDump, ["-Fc", "-f", dumpFile], {
  env,
  encoding: "utf8",
  timeout: 300_000,
});
if (dump.status !== 0) {
  console.error(JSON.stringify({
    ok: false,
    phase: "backup",
    error: (dump.stderr || dump.stdout || "pg_dump falhou").slice(0, 500),
  }));
  process.exit(1);
}

const dumpBuf = await readFile(dumpFile);
const dumpSha = createHash("sha256").update(dumpBuf).digest("hex");
await writeFile(metaFile, JSON.stringify({
  stamp,
  database: "cds_Grafica",
  bytes: dumpBuf.length,
  sha256: dumpSha,
  tool: "pg_dump -Fc",
}, null, 2));
console.log(JSON.stringify({
  phase: "backup_ok",
  bytes: dumpBuf.length,
  sha256: dumpSha.slice(0, 16) + "…",
}));

function splitSql(text) {
  const stmts = [];
  let buf = "";
  let inDollar = false;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!inDollar && trimmed.startsWith("--")) continue;
    if (trimmed.includes("$$")) {
      const count = (trimmed.match(/\$\$/g) || []).length;
      if (count % 2 === 1) inDollar = !inDollar;
    }
    buf += `${line}\n`;
    if (!inDollar && /;\s*$/.test(line)) {
      const s = buf.trim();
      if (s.length) stmts.push(s);
      buf = "";
    }
  }
  const tail = buf.trim();
  if (tail.length) stmts.push(tail);
  return stmts;
}

const sql = await readFile(resolve("src/db/migrations/0018_pdv_fundacao.sql"), "utf8");
const statements = splitSql(sql);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();

try {
  await client.query("BEGIN");
  for (let i = 0; i < statements.length; i += 1) {
    await client.query(statements[i]);
  }

  // pós-checks
  const checks = await client.query(`
    SELECT
      (SELECT count(*)::int FROM information_schema.tables
        WHERE table_schema='public' AND table_name IN ('pdv_terminais','pdv_caixa_sessoes','venda_eventos')) AS tabelas_pdv,
      (SELECT count(*)::int FROM pg_indexes
        WHERE schemaname='public' AND indexname='pagamentos_recebimentos_id_empresa_pedido_idx') AS idx_aloc,
      (SELECT count(*)::int FROM pg_constraint
        WHERE conname='pagamentos_alocacoes_recebimento_integridade_fk') AS fk_aloc,
      (SELECT count(*)::int FROM pg_constraint
        WHERE conname='pagamentos_recebimentos_vinculo_ck') AS xor_ck,
      (SELECT count(*)::int FROM pg_indexes
        WHERE schemaname='public' AND indexname='pdv_caixa_sessoes_aberta_terminal_idx') AS sessao_unica,
      (SELECT is_nullable FROM information_schema.columns
        WHERE table_schema='public' AND table_name='vendas' AND column_name='pedido_id') AS vendas_pedido_null,
      (SELECT is_nullable FROM information_schema.columns
        WHERE table_schema='public' AND table_name='pagamentos_recebimentos' AND column_name='pedido_id') AS rec_pedido_null,
      (SELECT count(*)::int FROM information_schema.columns
        WHERE table_schema='public' AND table_name='vendas' AND column_name='idempotency_key') AS idem_col,
      (SELECT count(*)::int FROM venda_itens vi LEFT JOIN vendas v ON v.id=vi.venda_id WHERE v.id IS NULL) AS orphan_vi
  `);
  const c = checks.rows[0];
  if (Number(c.tabelas_pdv) !== 3) throw new Error("tabelas PDV incompletas");
  if (Number(c.idx_aloc) !== 1 || Number(c.fk_aloc) !== 1) throw new Error("alocacoes quebradas");
  if (Number(c.xor_ck) !== 1) throw new Error("XOR ausente");
  if (Number(c.sessao_unica) !== 1) throw new Error("unique sessao aberta ausente");
  if (c.vendas_pedido_null !== "YES" || c.rec_pedido_null !== "YES") throw new Error("pedido_id ainda NOT NULL");
  if (Number(c.idem_col) !== 1) throw new Error("idempotency_key ausente");
  if (Number(c.orphan_vi) !== 0) throw new Error("orfaos venda_itens");

  // journal opcional (instalacao legada sem journal)
  await client.query(`
    CREATE TABLE IF NOT EXISTS cds_schema_migrations (
      migration_name text PRIMARY KEY,
      sha256 text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const migDir = resolve("src/db/migrations");
  const { readdir } = await import("fs/promises");
  const names = (await readdir(migDir)).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort();
  for (const name of names) {
    const body = await readFile(resolve(migDir, name));
    const sha = createHash("sha256").update(body).digest("hex");
    await client.query(
      `INSERT INTO cds_schema_migrations (migration_name, sha256)
       VALUES ($1,$2) ON CONFLICT (migration_name) DO UPDATE SET sha256 = EXCLUDED.sha256`,
      [name, sha],
    );
  }

  await client.query("COMMIT");
  console.log(JSON.stringify({
    ok: true,
    phase: "apply_official",
    database: "cds_Grafica",
    migration: "0018_pdv_fundacao.sql",
    statements: statements.length,
    journal_entries: names.length,
    backup: {
      file: dumpFile.replace(/\\/g, "/"),
      bytes: dumpBuf.length,
      sha256_prefix: dumpSha.slice(0, 16),
    },
    postcheck: c,
  }));
} catch (e) {
  await client.query("ROLLBACK");
  console.error(JSON.stringify({ ok: false, phase: "apply", error: e.message }));
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
