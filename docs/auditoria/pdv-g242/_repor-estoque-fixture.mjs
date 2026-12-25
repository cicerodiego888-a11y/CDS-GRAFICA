import { readFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("reposicao recusada");
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(
    `UPDATE estoque_saldos SET saldo = 4.0000
      WHERE item_id = 1 AND contexto = 'fiscal'`,
  );
  const estoque = await client.query(
    `select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
     union all
     select 'gerencial' as livro, saldo::text from estoque_gerencial_saldos where item_id = 1`,
  );
  console.log(JSON.stringify({ banco: nome, estoque: estoque.rows }, null, 2));
} finally {
  await client.end();
}
