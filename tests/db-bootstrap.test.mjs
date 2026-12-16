import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { test } from "node:test";

const { Pool } = pg;
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
config({ path: resolve(root, ".env.local"), quiet: true });

function assertOfficialDatabaseUrl(value) {
  const parsed = new URL(value);
  assert.ok(parsed.protocol === "postgresql:" || parsed.protocol === "postgres:");
  assert.equal(parsed.hostname, "127.0.0.1");
  assert.equal(parsed.port, "5432");
  assert.equal(parsed.pathname, "/app_db");
  assert.equal(parsed.username, "postgres");
  assert.ok(parsed.password.length > 0);
  assert.equal(parsed.search, "");
  assert.equal(parsed.hash, "");
}

function runBootstrap(args) {
  const result = spawnSync(
    process.execPath,
    [resolve(root, "scripts/db/bootstrap.mjs"), ...args],
    { cwd: root, env: process.env, encoding: "utf8", timeout: 120_000 },
  );
  assert.ifError(result.error);
  return result;
}

async function publicSnapshot(pool) {
  const result = await pool.query(`
    SELECT
      (SELECT count(*)::int FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tables,
      (SELECT count(*)::int FROM empresas) AS companies,
      (SELECT count(*)::int FROM documentos_entrada_nfe) AS inbound_documents,
      (SELECT count(*)::int FROM auditoria) AS audit_rows
  `);
  return result.rows[0];
}

test("bootstrap versionado reconhece legado e prepara somente schemas isolados vazios", async () => {
  assertOfficialDatabaseUrl(process.env.DATABASE_URL);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const bootstrapSchema = `pap03a_bootstrap_${process.pid}_${randomBytes(5).toString("hex")}`;
  const partialSchema = `pap03a_partial_${process.pid}_${randomBytes(5).toString("hex")}`;
  let bootstrapSchemaCreated = false;
  let partialSchemaCreated = false;
  let initialPublicSnapshot;

  try {
    initialPublicSnapshot = await publicSnapshot(pool);
    const legacyCheck = runBootstrap(["--check"]);
    assert.equal(legacyCheck.status, 0, legacyCheck.stderr || legacyCheck.stdout);
    assert.match(legacyCheck.stdout, /instalacao legada completa reconhecida|inicializado/);

    const existing = await pool.query(
      "SELECT nspname FROM pg_namespace WHERE nspname = ANY($1::text[])",
      [[bootstrapSchema, partialSchema]],
    );
    assert.equal(existing.rowCount, 0);

    const apply = runBootstrap(["--apply", "--schema", bootstrapSchema]);
    assert.equal(apply.status, 0, apply.stderr || apply.stdout);
    bootstrapSchemaCreated = true;

    const check = runBootstrap(["--check", "--schema", bootstrapSchema]);
    assert.equal(check.status, 0, check.stderr || check.stdout);
    assert.match(check.stdout, /pendentes=0/);

    const repeat = runBootstrap(["--apply", "--schema", bootstrapSchema]);
    assert.equal(repeat.status, 0, repeat.stderr || repeat.stdout);
    assert.match(repeat.stdout, /nenhuma migration reaplicada/);

    const journal = await pool.query(
      `SELECT migration_name FROM "${bootstrapSchema}".cds_schema_migrations ORDER BY migration_name`,
    );
    assert.deepEqual(journal.rows.map((row) => row.migration_name), [
      "0000_initial_schema.sql",
      "0001_endereco_empresa.sql",
      "0002_exigir_limite_credito.sql",
      "0003_venda_importacao.sql",
      "0004_recebimentos_transacionais.sql",
      "0005_recebimentos_integridade.sql",
      "0006_catalogo_produtos_papelaria.sql",
      "0007_estoque_produtos_papelaria.sql",
      "0008_central_entradas_nfe.sql",
      "0009_nfe_itens_revisao.sql",
      "0010_nfe_associacao_empresa_segura.sql",
      "0011_estoque_contrato_operacional.sql",
      "0012_estoque_movimentacoes_custo.sql",
      "0013_estoque_gerencial_independente.sql",
      "0014_fiscal_csc_segredos.sql",
      "0015_fiscal_certificado_a1.sql",
      "0016_fiscal_comunicacao_ambientes.sql",
      "0017_classificacao_fiscal_legada.sql",
    ]);

    await pool.query(`CREATE SCHEMA "${partialSchema}"`);
    partialSchemaCreated = true;
    await pool.query(`CREATE TABLE "${partialSchema}".preserved_marker (value text NOT NULL)`);
    await pool.query(`INSERT INTO "${partialSchema}".preserved_marker VALUES ('keep')`);
    const refusePartial = runBootstrap(["--apply", "--schema", partialSchema]);
    assert.notEqual(refusePartial.status, 0);
    assert.match(refusePartial.stderr, /bootstrap recusado/);
    const marker = await pool.query(`SELECT value FROM "${partialSchema}".preserved_marker`);
    assert.deepEqual(marker.rows, [{ value: "keep" }]);
    const partialTables = await pool.query(
      "SELECT count(*)::int AS total FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE'",
      [partialSchema],
    );
    assert.equal(partialTables.rows[0].total, 1);
  } finally {
    if (partialSchemaCreated) await pool.query(`DROP SCHEMA "${partialSchema}" CASCADE`);
    if (bootstrapSchemaCreated) await pool.query(`DROP SCHEMA "${bootstrapSchema}" CASCADE`);
    if (initialPublicSnapshot) {
      const after = await publicSnapshot(pool);
      assert.deepEqual(after, initialPublicSnapshot);
    }
    await pool.end();
  }
});
