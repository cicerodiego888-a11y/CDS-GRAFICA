import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
}

test("PAP-03B PostgreSQL: isolamento, revisão retomável e rollback", { timeout: 30_000 }, async (t) => {
  assertOfficialDatabaseUrl(process.env.DATABASE_URL);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const runId = randomUUID();
  let companyA;
  let companyB;
  let userA;
  let userB;
  let documentId;
  let itemId;
  let productA;
  let productB;

  try {
    await pool.query("BEGIN");
    const companies = await pool.query(
      `INSERT INTO empresas (razao_social, nome_fantasia, cnpj, config)
       VALUES ($1, $2, $3, '{}'::jsonb), ($4, $5, $6, '{}'::jsonb)
       RETURNING id`,
      [
        `PAP03B fixture A ${runId}`, `PAP03B A ${runId}`, `PAP03B-A-${runId}`,
        `PAP03B fixture B ${runId}`, `PAP03B B ${runId}`, `PAP03B-B-${runId}`,
      ],
    );
    companyA = companies.rows[0].id;
    companyB = companies.rows[1].id;
    await pool.query("COMMIT");

    await pool.query("BEGIN");
    const users = await pool.query(
      `INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, permissoes)
       VALUES ($1, 'PAP03B A', $2, 'pap03b-test-not-real', 'operador', '[]'::jsonb),
              ($3, 'PAP03B B', $4, 'pap03b-test-not-real', 'operador', '[]'::jsonb)
       RETURNING id, empresa_id`,
      [
        companyA, `pap03b-${runId}-a@example.invalid`,
        companyB, `pap03b-${runId}-b@example.invalid`,
      ],
    );
    userA = users.rows.find((row) => row.empresa_id === companyA).id;
    userB = users.rows.find((row) => row.empresa_id === companyB).id;
    await pool.query("COMMIT");

    await pool.query("BEGIN");
    const products = await pool.query(
      `INSERT INTO itens
       (empresa_id, codigo, codigo_barras, produto_revenda, nome, unidade_comercial, ncm, ativo)
       VALUES ($1, $2, $3, true, 'PAP03B Produto A', 'un', '48025610', true),
              ($4, $5, $6, true, 'PAP03B Produto B', 'un', '48025610', true)
       RETURNING id, empresa_id`,
      [
        companyA, `PAP03B-A-${runId}`, `PAP03B-GTIN-A-${runId}`,
        companyB, `PAP03B-B-${runId}`, `PAP03B-GTIN-B-${runId}`,
      ],
    );
    productA = products.rows.find((row) => row.empresa_id === companyA).id;
    productB = products.rows.find((row) => row.empresa_id === companyB).id;
    await pool.query("COMMIT");

    await pool.query("BEGIN");
    const doc = await pool.query(
      `INSERT INTO documentos_entrada_nfe
       (empresa_id, chave_acesso, cnpj_emitente, cnpj_destinatario, numero, serie,
        data_emissao, valor_total, situacao, tipo_xml, xml_original, xml_sha256,
        origem, usuario_id)
       VALUES ($1, $2, '12345678000195', '98765432000100', '9901', '1',
               now(), '123.45', 'xml_importado', 'nfeProc', '<nfeProc/>', $3,
               'upload_manual', $4)
       ON CONFLICT (chave_acesso) DO NOTHING
       RETURNING id`,
      [companyA, "9".repeat(43) + (runId.charCodeAt(0) % 10).toString(), "a".repeat(64), userA],
    );
    assert.equal(doc.rowCount, 1);
    documentId = doc.rows[0].id;
    await pool.query("COMMIT");

    await t.test("persiste item, sessão retomável e histórico", async () => {
      await pool.query("BEGIN");
      const item = await pool.query(
        `INSERT INTO documentos_entrada_nfe_itens
         (empresa_id, documento_id, numero_item, codigo_fornecedor, gtin, descricao,
          ncm, unidade_comercial, quantidade, valor_unitario, valor_produto,
          valor_desconto, snapshot)
         VALUES ($1,$2,1,'PAP03B-COD-1','7899999999999','PAP03B Item Fixture',
                 '48025610','un',2,61.7250,123.45,0,'{}'::jsonb)
         RETURNING id`,
        [companyA, documentId],
      );
      itemId = item.rows[0].id;
      await pool.query(
        `INSERT INTO documentos_entrada_nfe_revisoes
         (empresa_id, documento_id, situacao, iniciada_por)
         VALUES ($1,$2,'em_revisao',$3)
         ON CONFLICT (documento_id) DO NOTHING`,
        [companyA, documentId, userA],
      );
      await pool.query(
        `INSERT INTO documentos_entrada_nfe_revisao_historico
         (empresa_id, documento_id, item_id, usuario_id, acao, dados)
         VALUES ($1,$2,$3,$4,'item_revisado','{"estado":"mapeado"}'::jsonb)`,
        [companyA, documentId, itemId, userA],
      );
      await pool.query("COMMIT");

      await pool.query("BEGIN");
      await pool.query(
        `UPDATE documentos_entrada_nfe_itens
         SET item_id=$1, estado='mapeado', revisado_por=$2, revisado_em=now(), atualizado_em=now()
         WHERE id=$3 AND empresa_id=$4`,
        [productA, userA, itemId, companyA],
      );
      await pool.query(
        `UPDATE documentos_entrada_nfe_revisoes SET atualizado_em=now()
         WHERE documento_id=$1 AND empresa_id=$2`,
        [documentId, companyA],
      );
      await pool.query("COMMIT");

      const resumed = await pool.query(
        `SELECT i.estado, i.item_id, r.situacao
         FROM documentos_entrada_nfe_itens i
         JOIN documentos_entrada_nfe_revisoes r
           ON r.documento_id=i.documento_id
          AND r.empresa_id=i.empresa_id
         WHERE i.id=$1 AND i.empresa_id=$2`,
        [itemId, companyA],
      );
      assert.equal(resumed.rowCount, 1);
      assert.equal(resumed.rows[0].estado, "mapeado");
      assert.equal(resumed.rows[0].item_id, productA);
      assert.equal(resumed.rows[0].situacao, "em_revisao");
    });

    await t.test("impede associação de produto de outra empresa", async () => {
      await assert.rejects(
        pool.query(
          `UPDATE documentos_entrada_nfe_itens
           SET item_id=$1, estado='mapeado', revisado_por=$2
           WHERE id=$3 AND empresa_id=$4`,
          [productB, userA, itemId, companyA],
        ),
        (error) => error.code === "23503" || error.code === "23514",
      );

      const item = await pool.query(
        "SELECT item_id FROM documentos_entrada_nfe_itens WHERE id=$1",
        [itemId],
      );
      assert.equal(item.rows[0].item_id, productA);
    });

    await t.test("rollback reverte item e histórico intermediários", async () => {
      await pool.query("BEGIN");
      await pool.query(
        `UPDATE documentos_entrada_nfe_itens
         SET estado='validado', item_id=$1, revisado_por=$2
         WHERE id=$3 AND empresa_id=$4`,
        [productA, userA, itemId, companyA],
      );
      await pool.query(
        `INSERT INTO documentos_entrada_nfe_revisao_historico
         (empresa_id, documento_id, item_id, usuario_id, acao)
         VALUES ($1,$2,$3,$4,'revisao_validada')`,
        [companyA, documentId, itemId, userA],
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO documentos_entrada_nfe_itens
           (empresa_id, documento_id, numero_item, descricao, unidade_comercial,
            quantidade, valor_unitario, valor_produto)
           VALUES ($1,$2,2,'inválido','un',-1,-1,-1)`,
          [companyA, documentId],
        ),
        (error) => error.code === "23514",
      );
      await pool.query("ROLLBACK");

      const item = await pool.query(
        "SELECT estado FROM documentos_entrada_nfe_itens WHERE id=$1",
        [itemId],
      );
      assert.equal(item.rows[0].estado, "mapeado");
      const history = await pool.query(
        "SELECT count(*)::int AS total FROM documentos_entrada_nfe_revisao_historico WHERE item_id=$1",
        [itemId],
      );
      assert.equal(history.rows[0].total, 1);
    });
  } finally {
    await pool.query("BEGIN");
    if (documentId) {
      await pool.query(
        "DELETE FROM documentos_entrada_nfe_revisao_historico WHERE empresa_id=$1 AND documento_id=$2",
        [companyA, documentId],
      );
      await pool.query(
        "DELETE FROM documentos_entrada_nfe_revisoes WHERE empresa_id=$1 AND documento_id=$2",
        [companyA, documentId],
      );
      await pool.query(
        "DELETE FROM documentos_entrada_nfe_itens WHERE empresa_id=$1 AND documento_id=$2",
        [companyA, documentId],
      );
      await pool.query("DELETE FROM documentos_entrada_nfe WHERE id=$1", [documentId]);
    }
    if (productA) await pool.query("DELETE FROM itens WHERE id=$1", [productA]);
    if (productB) await pool.query("DELETE FROM itens WHERE id=$1", [productB]);
    if (userA) await pool.query("DELETE FROM usuarios WHERE id=$1", [userA]);
    if (userB) await pool.query("DELETE FROM usuarios WHERE id=$1", [userB]);
    if (companyA) await pool.query("DELETE FROM empresas WHERE id=$1", [companyA]);
    if (companyB) await pool.query("DELETE FROM empresas WHERE id=$1", [companyB]);
    await pool.query("COMMIT");
    await pool.end();
  }
});
