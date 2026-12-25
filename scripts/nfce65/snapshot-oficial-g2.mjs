import pg from "pg";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query("BEGIN READ ONLY");
const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
const tabelas = await client.query(`
  select table_name from information_schema.tables
  where table_schema = 'public'
    and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico', 'g2_recebimentos_classificados')
`);
await client.query("ROLLBACK");
console.log(JSON.stringify({
  last: journal.rows.at(-1)?.migration_name ?? null,
  count: journal.rows.length,
  tabelas: tabelas.rows.map((row) => row.table_name),
}));
await client.end();
