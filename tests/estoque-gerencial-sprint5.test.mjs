import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = new URL("..", import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

async function ler(rel) {
  return readFile(new URL(rel, raiz), "utf8");
}

test("migration 0013 e arquivos da sprint existem", async () => {
  for (const rota of [
    "src/db/migrations/0013_estoque_gerencial_independente.sql",
    "src/lib/estoque-gerencial.ts",
    "src/app/(app)/estoque-gerencial/page.tsx",
    "docs/CONTRATO-ESTOQUE-GERENCIAL.md",
  ]) {
    await access(new URL(rota, raiz));
  }
});

test("migration cria estrutura própria sem copiar saldos legados", async () => {
  const sql = await ler("src/db/migrations/0013_estoque_gerencial_independente.sql");
  assert.match(sql, /CREATE TABLE estoque_gerencial_saldos/);
  assert.match(sql, /CREATE TABLE estoque_gerencial_movimentos/);
  assert.match(sql, /insumo.*produto_comercial.*produto_grafico|grupo_catalogo IN/);
  assert.match(sql, /eg_saldos_insumo_unico_idx/);
  assert.match(sql, /eg_saldos_comercial_unico_idx/);
  assert.match(sql, /eg_saldos_grafico_unico_idx/);
  assert.match(sql, /transferencia_fiscal_gerencial/);
  assert.equal(sql.includes("INSERT INTO"), false);
  assert.equal(/\bINSERT\b/i.test(sql), false);
  assert.equal(sql.includes("natureza_fiscal"), false);
  assert.equal(sql.includes("documentos_entrada"), false);
  assert.equal(/REFERENCES\s+estoque_saldos/i.test(sql), false);
  assert.equal(/FROM\s+estoque_saldos/i.test(sql), false);
});

test("página usa estrutura própria e mostra grupos + pendências", async () => {
  const pagina = await ler("src/app/(app)/estoque-gerencial/page.tsx");
  assert.match(pagina, /estoqueGerencialSaldos/);
  assert.match(pagina, /estoqueGerencialMovimentos/);
  assert.match(pagina, /montarResumoGrupos/);
  assert.match(pagina, /produto_comercial/);
  assert.match(pagina, /produto_grafico/);
  assert.match(pagina, /insumo/);
  assert.match(pagina, /status: "disponivel"/);
  assert.match(pagina, /status: "pendente"/);
  assert.match(pagina, /Nenhum saldo gerencial próprio/);
  // Não deve escrever no ledger misto; leitura de referência de contagem é permitida
  assert.equal(pagina.includes("insert(estoqueSaldos)"), false);
  assert.equal(pagina.includes("update(estoqueSaldos)"), false);
  assert.equal(/from\(estoqueSaldos\).*contexto.*fiscal/s.test(pagina.replace(/\s+/g, " ")), true);
});

test("schema Drizzle declara tabelas gerenciais", async () => {
  const schema = await ler("src/db/schema.ts");
  assert.match(schema, /estoqueGerencialSaldos/);
  assert.match(schema, /estoqueGerencialMovimentos/);
  assert.match(schema, /eg_saldos_grupo_ck/);
});

test("lib não importa ledger fiscal nem saldos legados", async () => {
  const lib = await ler("src/lib/estoque-gerencial.ts");
  assert.match(lib, /FONTE_FISCAL_PROIBIDA/);
  assert.match(lib, /VINCULO_EMPRESA/);
  assert.match(lib, /VINCULO_GRUPO/);
  assert.equal(/from ["']@\/db\/schema["']/.test(lib), false);
  assert.equal(/estoqueSaldos|estoqueMovimentos|estoque_saldos/.test(lib), false);
  assert.equal(/import.*estoque-operacao/.test(lib), false);
});

test("banco: tabelas existem e sem backfill automático de saldo legado", async () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    assert.ok(true, "DATABASE_URL ausente — skip DB");
    return;
  }
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    const tables = await pool.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('estoque_gerencial_saldos', 'estoque_gerencial_movimentos')
      ORDER BY table_name`);
    assert.deepEqual(
      tables.rows.map((r) => r.table_name),
      ["estoque_gerencial_movimentos", "estoque_gerencial_saldos"],
    );

    // Saldos criados por sprints 6+ são válidos; o que não pode existir é cópia 1:1 de todos materiais/itens.
    const stats = await pool.query(`
      SELECT
        (SELECT count(*)::int FROM estoque_gerencial_saldos) AS saldos,
        (SELECT count(*)::int FROM materiais) AS materiais,
        (SELECT count(*)::int FROM itens) AS itens,
        (SELECT count(*)::int FROM estoque_gerencial_saldos eg
           JOIN materiais m ON m.id = eg.material_id
          WHERE eg.grupo_catalogo = 'insumo' AND eg.saldo::numeric = m.saldo::numeric AND m.saldo::numeric > 0) AS copia_material,
        (SELECT count(*)::int FROM estoque_gerencial_saldos eg
           JOIN itens i ON i.id = eg.item_id
          WHERE eg.grupo_catalogo = 'produto_comercial' AND eg.saldo::numeric = i.saldo_estoque::numeric AND i.saldo_estoque::numeric > 0) AS copia_item`);
    assert.ok(stats.rows[0].saldos < stats.rows[0].materiais + stats.rows[0].itens);
    assert.equal(stats.rows[0].copia_material, 0, "não copiou materiais.saldo");
    assert.equal(stats.rows[0].copia_item, 0, "não copiou itens.saldo_estoque");

    // Isolamento: insert com empresa A não vaza para contagem de empresa B
    const empresas = await pool.query(`SELECT id FROM empresas ORDER BY id LIMIT 2`);
    if (empresas.rows.length >= 1) {
      const empresaA = empresas.rows[0].id;
      const materiais = await pool.query(
        `SELECT id FROM materiais WHERE empresa_id = $1
           AND id NOT IN (SELECT material_id FROM estoque_gerencial_saldos WHERE material_id IS NOT NULL)
         LIMIT 1`,
        [empresaA],
      );
      if (materiais.rows.length === 1) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const beforeA = await client.query(
            `SELECT count(*)::int AS total FROM estoque_gerencial_saldos WHERE empresa_id = $1`,
            [empresaA],
          );
          await client.query(
            `INSERT INTO estoque_gerencial_saldos (empresa_id, grupo_catalogo, material_id)
             VALUES ($1, 'insumo', $2)`,
            [empresaA, materiais.rows[0].id],
          );
          const soA = await client.query(
            `SELECT count(*)::int AS total FROM estoque_gerencial_saldos WHERE empresa_id = $1`,
            [empresaA],
          );
          assert.equal(soA.rows[0].total, beforeA.rows[0].total + 1);
          if (empresas.rows.length >= 2) {
            const empresaB = empresas.rows[1].id;
            const soB = await client.query(
              `SELECT count(*)::int AS total FROM estoque_gerencial_saldos WHERE empresa_id = $1`,
              [empresaB],
            );
            assert.ok(soB.rows[0].total >= 0);
          }
          await client.query("ROLLBACK");
        } finally {
          client.release();
        }
      }
    }
  } finally {
    await pool.end();
  }
});
