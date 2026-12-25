import { readFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const antes = await client.query(
    "select id, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal' order by id",
  );
  if (antes.rows[0] && Number(antes.rows[0].saldo) < 5) {
    await client.query("update estoque_saldos set saldo = 5 where id = $1", [antes.rows[0].id]);
  }
  const depois = await client.query(
    `select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
     union all
     select 'gerencial' as livro, saldo::text from estoque_gerencial_saldos where item_id = 1`,
  );
  console.log(JSON.stringify({ banco: nome, fiscalAntes: antes.rows, estoque: depois.rows }, null, 2));
} finally {
  await client.end();
}
