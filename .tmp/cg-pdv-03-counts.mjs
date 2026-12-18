import { config } from "dotenv";
import pg from "pg";
import { resolve } from "path";
config({ path: resolve(".env.local"), quiet: true });
const p = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const r = await p.query(`
  SELECT
    (SELECT count(*)::int FROM empresas) AS empresas,
    (SELECT count(*)::int FROM usuarios) AS usuarios,
    (SELECT count(*)::int FROM clientes) AS clientes,
    (SELECT count(*)::int FROM vendas) AS vendas,
    (SELECT count(*)::int FROM pedidos) AS pedidos
`);
console.log(JSON.stringify(r.rows[0]));
await p.end();
