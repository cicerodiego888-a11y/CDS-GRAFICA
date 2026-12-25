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
  const item = await client.query(
    "select id, codigo, nome, saldo_estoque::text, fiscal_para_pdv from itens where codigo = $1",
    ["G234-PAR"],
  );
  const tabelas = await client.query(
    `select table_name from information_schema.tables
      where table_schema = 'public' and table_name ilike '%estoque%'
      order by table_name`,
  );
  console.log(JSON.stringify({ banco: nome, item: item.rows[0], tabelas: tabelas.rows }, null, 2));
} finally {
  await client.end();
}
