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
  const cols = await client.query(
    `select column_name from information_schema.columns
      where table_name = 'estoque_gerencial_movimentos'
      order by ordinal_position`,
  );
  const sample = await client.query(
    `select id, tipo_movimento, quantidade::text, saldo_anterior::text, saldo_apos::text,
            origem_tipo, origem_id, referencia, motivo
       from estoque_gerencial_movimentos
      where item_id = 1
      order by id desc
      limit 20`,
  );
  console.log(JSON.stringify({ banco: nome, cols: cols.rows.map((r) => r.column_name), sample: sample.rows }, null, 2));
} finally {
  await client.end();
}
