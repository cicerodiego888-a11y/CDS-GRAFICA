import { config } from "dotenv";
import pg from "pg";
import { resolve } from "path";

config({ path: resolve(".env.local"), quiet: true });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();
try {
  const db = await client.query("SELECT current_database() AS db");
  const orphan = await client.query(
    `SELECT count(*)::int AS n FROM venda_itens vi
     LEFT JOIN vendas v ON v.id = vi.venda_id WHERE v.id IS NULL`,
  );
  const mig = await client.query(
    `SELECT name FROM cds_schema_migrations ORDER BY name`,
  ).catch(() => ({ rows: [] }));
  const idx = await client.query(
    `SELECT indexname FROM pg_indexes
     WHERE schemaname = 'public'
       AND indexname IN (
         'pagamentos_recebimentos_id_empresa_pedido_idx',
         'vendas_pedido_unico_idx',
         'vendas_chave_importacao_idx',
         'pedidos_id_empresa_unico_idx'
       )
     ORDER BY 1`,
  );
  const cons = await client.query(
    `SELECT conname FROM pg_constraint
     WHERE conname IN (
       'pagamentos_alocacoes_recebimento_integridade_fk',
       'pagamentos_recebimentos_pedido_fk',
       'pagamentos_alocacoes_conta_integridade_fk'
     )
     ORDER BY 1`,
  );
  const vendasCols = await client.query(
    `SELECT column_name, is_nullable
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'vendas'
       AND column_name IN ('pedido_id','chave_importacao')
     ORDER BY 1`,
  );
  const recCols = await client.query(
    `SELECT column_name, is_nullable
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'pagamentos_recebimentos'
       AND column_name IN ('pedido_id','venda_id')
     ORDER BY 1`,
  );
  console.log(JSON.stringify({
    db: db.rows[0].db,
    orphan_venda_itens: orphan.rows[0].n,
    migrations_count: mig.rows.length,
    last_migrations: mig.rows.slice(-5).map((r) => r.name),
    indexes: idx.rows.map((r) => r.indexname),
    constraints: cons.rows.map((r) => r.conname),
    vendas_cols: vendasCols.rows,
    recebimentos_cols: recCols.rows,
  }, null, 2));
} finally {
  client.release();
  await pool.end();
}
