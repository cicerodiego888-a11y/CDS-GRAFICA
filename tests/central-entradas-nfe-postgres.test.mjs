import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { config } from "dotenv";
import { test } from "node:test";

config({ path: ".env.local", quiet: true });

const databaseUrl = process.env.DATABASE_URL;

function assertOfficialDatabaseUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    assert.fail("DATABASE_URL precisa ser uma URL válida.");
  }
  assert.ok(parsed.protocol === "postgresql:" || parsed.protocol === "postgres:");
  assert.equal(parsed.hostname, "127.0.0.1");
  assert.equal(parsed.port, "5432");
  assert.equal(parsed.pathname, "/app_db");
  assert.equal(parsed.username, "postgres");
  assert.ok(parsed.password.length > 0);
  assert.equal(parsed.search, "");
  assert.equal(parsed.hash, "");
}

const empresaId = 987654;
const emitente = "12345678000195";
const destinatario = "98765432000100";

function documentoValues(chave, xml) {
  return [
    chave,
    emitente,
    destinatario,
    "42",
    "1",
    "2025-08-14T13:00:00Z",
    "123.45",
    "xml_importado",
    "nfeProc",
    xml,
    createHash("sha256").update(xml, "utf8").digest("hex"),
    "upload_manual",
  ];
}

async function inserirDocumento(pool, values) {
  return pool.query(`
    INSERT INTO documentos_entrada_nfe
      (chave_acesso, cnpj_emitente, cnpj_destinatario, numero, serie,
       data_emissao, valor_total, situacao, tipo_xml, xml_original, xml_sha256, origem)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    ON CONFLICT (chave_acesso) DO NOTHING
    RETURNING id
  `, values);
}

test("PAP-03A PostgreSQL: aceita somente app_db nativo aprovado", () => {
  const valid = "postgresql://postgres:test-only@127.0.0.1:5432/app_db";
  assert.doesNotThrow(() => assertOfficialDatabaseUrl(valid));
  for (const invalid of [
    valid.replace("127.0.0.1", "localhost"),
    valid.replace(":5432/", ":55440/"),
    valid.replace("/app_db", "/pap03a_test"),
    valid.replace("postgres:", "other_user:"),
    valid.replace("test-only@", "@"),
    `${valid}?sslmode=require`,
  ]) {
    assert.throws(() => assertOfficialDatabaseUrl(invalid));
  }
});

test("PAP-03A PostgreSQL: migration, persistência, deduplicação, rollback e concorrência", {
  skip: databaseUrl ? false : "DATABASE_URL não configurada; nenhuma conexão PostgreSQL foi tentada.",
}, async (t) => {
  assertOfficialDatabaseUrl(databaseUrl);
  const migration = await readFile(new URL("../src/db/migrations/0008_central_entradas_nfe.sql", import.meta.url), "utf8");
  const admin = new Pool({ connectionString: databaseUrl, max: 4 });
  const schema = `pap03a_${process.pid}_${randomBytes(5).toString("hex")}`;
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 4 });
  let schemaCreated = false;

  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    schemaCreated = true;
    await pool.query("CREATE TABLE usuarios (id integer PRIMARY KEY)");
    await pool.query(`
      CREATE TABLE auditoria (
        id serial PRIMARY KEY,
        empresa_id integer NOT NULL,
        usuario_id integer,
        entidade text NOT NULL,
        entidade_id integer,
        acao text NOT NULL,
        dados jsonb,
        criado_em timestamp NOT NULL DEFAULT now()
      )
    `);
    await pool.query(migration);
    await pool.query(migration);

    await t.test("migration é idempotente e cria constraints e índice único", async () => {
      const checks = await pool.query(`
        SELECT conname, contype
        FROM pg_constraint
        WHERE conrelid = 'documentos_entrada_nfe'::regclass
          AND contype <> 'n'
        ORDER BY conname
      `);
      assert.deepEqual(checks.rows.map((row) => row.conname), [
        "docentrada_chave_chk",
        "docentrada_destinatario_chk",
        "docentrada_emitente_chk",
        "docentrada_valor_chk",
        "docentrada_xml_status_chk",
        "documentos_entrada_nfe_pkey",
        "documentos_entrada_nfe_usuario_id_fkey",
      ]);

      const uniqueIndex = await pool.query(`
        SELECT indexdef FROM pg_indexes
        WHERE schemaname = $1 AND tablename = 'documentos_entrada_nfe' AND indexname = 'docentrada_chave_idx'
      `, [schema]);
      assert.equal(uniqueIndex.rowCount, 1);
      assert.match(uniqueIndex.rows[0].indexdef, /CREATE UNIQUE INDEX/);
    });

    const xmlOriginal = "<nfeProc><NFe><infNFe Id=\"NFe123\"/></NFe><protNFe/></nfeProc>";
    const chave = "1".repeat(44);
    const values = documentoValues(chave, xmlOriginal);
    let documentoId;

    await t.test("persiste e recupera XML original, hash e metadados", async () => {
      const inserted = await inserirDocumento(pool, values);
      assert.equal(inserted.rowCount, 1);
      documentoId = inserted.rows[0].id;

      const recovered = await pool.query(`
        SELECT chave_acesso, cnpj_emitente, cnpj_destinatario, valor_total,
               tipo_xml, xml_original, xml_sha256
        FROM documentos_entrada_nfe
        WHERE id = $1
      `, [documentoId]);
      assert.equal(recovered.rowCount, 1);
      assert.deepEqual(recovered.rows[0], {
        chave_acesso: chave,
        cnpj_emitente: emitente,
        cnpj_destinatario: destinatario,
        valor_total: "123.45",
        tipo_xml: "nfeProc",
        xml_original: xmlOriginal,
        xml_sha256: values[10],
      });
    });

    await t.test("mesmo XML e mesma chave não criam duplicata e são auditáveis", async () => {
      const duplicate = await inserirDocumento(pool, values);
      assert.equal(duplicate.rowCount, 0);
      const current = await pool.query(
        "SELECT id, xml_original, xml_sha256 FROM documentos_entrada_nfe WHERE chave_acesso = $1",
        [chave],
      );
      assert.equal(current.rowCount, 1);
      assert.equal(current.rows[0].id, documentoId);
      assert.equal(current.rows[0].xml_original, xmlOriginal);
      assert.equal(current.rows[0].xml_sha256, values[10]);
      await pool.query(
        "INSERT INTO auditoria (empresa_id, entidade, entidade_id, acao) VALUES ($1, 'documento_entrada_nfe', $2, 'importacao_duplicada')",
        [empresaId, documentoId],
      );
      const audit = await pool.query(
        "SELECT acao FROM auditoria WHERE entidade_id = $1 ORDER BY id",
        [documentoId],
      );
      assert.deepEqual(audit.rows.map((row) => row.acao), ["importacao_duplicada"]);
    });

    await t.test("mesma chave com XML diferente preserva o original e registra conflito", async () => {
      const alteredXml = `${xmlOriginal} `;
      const conflict = await inserirDocumento(pool, documentoValues(chave, alteredXml));
      assert.equal(conflict.rowCount, 0);
      const current = await pool.query(
        "SELECT xml_original, xml_sha256 FROM documentos_entrada_nfe WHERE chave_acesso = $1",
        [chave],
      );
      assert.equal(current.rows[0].xml_original, xmlOriginal);
      assert.notEqual(current.rows[0].xml_sha256, createHash("sha256").update(alteredXml).digest("hex"));
      await pool.query(
        "INSERT INTO auditoria (empresa_id, entidade, entidade_id, acao) VALUES ($1, 'documento_entrada_nfe', $2, 'conflito_chave_acesso')",
        [empresaId, documentoId],
      );
      const audit = await pool.query(
        "SELECT acao FROM auditoria WHERE entidade_id = $1 ORDER BY id",
        [documentoId],
      );
      assert.deepEqual(audit.rows.map((row) => row.acao), ["importacao_duplicada", "conflito_chave_acesso"]);
    });

    await t.test("falha intermediária reverte documento e auditoria juntos", async () => {
      const rollbackKey = "3".repeat(44);
      const client = await pool.connect();
      let rolledBackId;
      try {
        await client.query("BEGIN");
        const inserted = await client.query(`
          INSERT INTO documentos_entrada_nfe
            (chave_acesso, cnpj_emitente, cnpj_destinatario, numero, serie,
             data_emissao, valor_total, situacao, tipo_xml, xml_original, xml_sha256)
          VALUES ($1, $2, $3, '44', '1', now(), 12, 'xml_importado', 'nfeProc', '<nfeProc/>', $4)
          RETURNING id
        `, [rollbackKey, emitente, destinatario, "c".repeat(64)]);
        rolledBackId = inserted.rows[0].id;
        await client.query(
          "INSERT INTO auditoria (empresa_id, entidade, entidade_id, acao) VALUES ($1, 'documento_entrada_nfe', $2, 'xml_importado')",
          [empresaId, rolledBackId],
        );
        await assert.rejects(client.query(`
          INSERT INTO documentos_entrada_nfe
            (chave_acesso, cnpj_emitente, cnpj_destinatario, numero, serie,
             data_emissao, valor_total, situacao, tipo_xml, xml_original, xml_sha256)
          VALUES ('invalid-key', $1, $2, '45', '1', now(), 12, 'xml_importado', 'nfeProc', '<nfeProc/>', $3)
        `, [emitente, destinatario, "d".repeat(64)]), (error) => error.code === "23514");
        await client.query("ROLLBACK");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }

      const documentAfterRollback = await pool.query(
        "SELECT count(*)::int AS total FROM documentos_entrada_nfe WHERE chave_acesso = $1",
        [rollbackKey],
      );
      const auditAfterRollback = await pool.query(
        "SELECT count(*)::int AS total FROM auditoria WHERE entidade_id = $1",
        [rolledBackId],
      );
      assert.equal(documentAfterRollback.rows[0].total, 0);
      assert.equal(auditAfterRollback.rows[0].total, 0);
    });

    await t.test("inclusões concorrentes da mesma chave deixam um único documento", async () => {
      const concurrentKey = "2".repeat(44);
      const concurrentValues = documentoValues(concurrentKey, "<nfeProc><NFe/></nfeProc>");
      const inserts = await Promise.all([
        inserirDocumento(pool, concurrentValues),
        inserirDocumento(pool, concurrentValues),
      ]);
      assert.equal(inserts.reduce((sum, result) => sum + result.rowCount, 0), 1);
      const duplicateCount = await pool.query(
        "SELECT count(*)::int AS total FROM documentos_entrada_nfe WHERE chave_acesso = $1",
        [concurrentKey],
      );
      assert.equal(duplicateCount.rows[0].total, 1);
    });
  } finally {
    await pool.end();
    if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});
