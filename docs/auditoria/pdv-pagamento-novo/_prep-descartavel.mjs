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
  const gerencial = await client.query(
    `select id, item_id, saldo::text
       from estoque_gerencial_saldos
      where item_id = 1
      order by id`,
  );
  if (gerencial.rows[0] && Number(gerencial.rows[0].saldo) < 20) {
    await client.query(
      "update estoque_gerencial_saldos set saldo = 20 where id = $1",
      [gerencial.rows[0].id],
    );
  }
  const depois = await client.query(
    `select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
     union all
     select 'gerencial' as livro, saldo::text from estoque_gerencial_saldos where item_id = 1`,
  );
  console.log(JSON.stringify({ banco: nome, gerencialAntes: gerencial.rows, estoque: depois.rows }, null, 2));
} finally {
  await client.end();
}
