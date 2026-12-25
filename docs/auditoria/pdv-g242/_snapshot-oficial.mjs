import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

function lerSenhaPgpass(user) {
  const caminho = process.env.APPDATA ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf") : null;
  if (!caminho || !existsSync(caminho)) return null;
  for (const linha of readFileSync(caminho, "utf8").split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const [host, porta, db, usuario] = partes;
    const senha = partes.slice(4).join(":");
    if ((host === "*" || host === "127.0.0.1" || host === "localhost")
      && (porta === "*" || porta === "5432")
      && (db === "*" || db === "postgres" || db === "cds_Grafica")
      && (usuario === "*" || usuario === user)) return senha;
  }
  return null;
}

const senha = lerSenhaPgpass("postgres");
if (!senha) throw new Error("credencial local do banco oficial indisponivel");
const url = `postgresql://postgres:${encodeURIComponent(senha)}@127.0.0.1:5432/cds_Grafica`;
const saida = process.argv[2] || "docs/auditoria/pdv-g242/oficial.json";
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN READ ONLY");
  const db = await client.query("select current_database() as n");
  if (db.rows[0].n !== "cds_Grafica") throw new Error("snapshot oficial conectou banco inesperado");
  const journal = await client.query(
    "select migration_name from cds_schema_migrations order by migration_name",
  );
  const colunas = await client.query(
    `select table_name, column_name, is_nullable
       from information_schema.columns
      where table_schema = 'public'
        and (
          (table_name = 'vendas' and column_name = 'cliente_id')
          or (table_name = 'documentos_fiscais' and column_name = 'cliente_id')
          or (table_name = 'contas_receber' and column_name = 'cliente_id')
        )
      order by table_name`,
  );
  const fk = await client.query(
    `select constraint_name
       from information_schema.table_constraints
      where table_schema = 'public'
        and table_name = 'vendas'
        and constraint_name = 'vendas_cliente_id_clientes_id_fk'`,
  );
  const vendas = await client.query("select count(*)::int as n from vendas");
  await client.query("ROLLBACK");
  const out = {
    banco: "cds_Grafica",
    journalCount: journal.rows.length,
    last: journal.rows.at(-1)?.migration_name ?? null,
    colunas: colunas.rows,
    fk: fk.rows[0]?.constraint_name ?? null,
    vendas: vendas.rows[0].n,
  };
  writeFileSync(saida, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  await client.end();
}
