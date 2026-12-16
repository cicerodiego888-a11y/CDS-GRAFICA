import assert from "node:assert/strict";
import test from "node:test";
import { config as loadEnv } from "dotenv";
import pg from "pg";
import { resolve } from "node:path";

loadEnv({ path: resolve(".env.local"), quiet: true });

test("persistência fiscal de itens e materiais em PostgreSQL usa rollback", async () => {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL não configurada.");
  }

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    const empresa = await client.query(
      "SELECT id FROM empresas ORDER BY id LIMIT 1",
    );
    assert.ok(empresa.rows.length > 0, "É necessário existir uma empresa no banco.");
    const empresaId = empresa.rows[0].id;
    const sufixo = `${Date.now()}${process.pid}`;

    const item = await client.query(
      `INSERT INTO itens (
        empresa_id, codigo, nome, tipo, unidade_comercial, produto_revenda,
        natureza_fiscal, ncm, cfop, cst, csosn, origem_mercadoria, cest,
        aliquota_icms, aliquota_pis, aliquota_cofins
      ) VALUES (
        $1, $2, $3, 'produto', 'un', true,
        'mercadoria', '49011000', '5101', '00', '102', '0', '0100100',
        18, 1.65, 7.60
      ) RETURNING id, ncm, cfop, cst, csosn, origem_mercadoria, cest,
        aliquota_icms, aliquota_pis, aliquota_cofins`,
      [empresaId, `CF-ITEM-${sufixo}`, `Item fiscal ${sufixo}`],
    );
    assert.equal(item.rows[0].ncm, "49011000");
    assert.equal(item.rows[0].cst, "00");
    assert.equal(item.rows[0].csosn, "102");

    await client.query(
      `UPDATE itens
       SET cfop = '5102', cest = '0100200', aliquota_icms = 12
       WHERE id = $1`,
      [item.rows[0].id],
    );
    const itemEditado = await client.query(
      `SELECT cfop, cest, aliquota_icms
       FROM itens WHERE id = $1`,
      [item.rows[0].id],
    );
    assert.equal(itemEditado.rows[0].cfop, "5102");
    assert.equal(itemEditado.rows[0].cest, "0100200");
    assert.equal(Number(itemEditado.rows[0].aliquota_icms), 12);

    const material = await client.query(
      `INSERT INTO materiais (
        empresa_id, codigo, nome, unidade, ncm, cfop, cst, csosn,
        origem_mercadoria, cest, aliquota_icms, aliquota_pis, aliquota_cofins
      ) VALUES (
        $1, $2, $3, 'folha',
        '49011000', '5101', '00', '102', '0', '0100100',
        18, 1.65, 7.60
      ) RETURNING id, ncm, cfop, cst, csosn, origem_mercadoria, cest`,
      [empresaId, `CF-MAT-${sufixo}`, `Insumo fiscal ${sufixo}`],
    );
    assert.equal(material.rows[0].ncm, "49011000");
    assert.equal(material.rows[0].origem_mercadoria, "0");
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});
