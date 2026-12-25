import { readFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const clientPort = Number(process.argv[2] || "58934");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const row = await client.query(
    `select datname, usename, client_port, state
       from pg_stat_activity
      where client_port = $1`,
    [clientPort],
  );
  console.log(JSON.stringify({
    disposable: nome,
    clientPort,
    encontrado: row.rows.map((r) => ({
      banco: r.datname === "cds_Grafica" ? "oficial" : r.datname,
      usuario: r.usename,
      estado: r.state,
    })),
  }, null, 2));
} finally {
  await client.end();
}
