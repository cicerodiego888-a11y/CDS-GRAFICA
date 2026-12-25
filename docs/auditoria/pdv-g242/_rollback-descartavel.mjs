import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("rollback recusado");
}

const sql = readFileSync("docs/auditoria/pdv-g242/0030_rollback.sql", "utf8");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query(sql);
  await client.query("COMMIT");
  const coluna = await client.query(
    `select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'vendas' and column_name = 'cliente_id'`,
  );
  const journal = await client.query(
    "select migration_name from cds_schema_migrations order by migration_name",
  );
  const vendas = await client.query("select count(*)::int as n from vendas");
  const out = {
    banco: nome,
    rollback: "ok",
    vendasClienteIdNullable: coluna.rows[0].is_nullable,
    journalCount: journal.rows.length,
    last: journal.rows.at(-1)?.migration_name ?? null,
    vendas: vendas.rows[0].n,
  };
  writeFileSync("docs/auditoria/pdv-g242/rollback.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} catch (error) {
  try {
    await client.query("ROLLBACK");
  } catch {
    /* ignore */
  }
  throw error;
} finally {
  await client.end();
}
