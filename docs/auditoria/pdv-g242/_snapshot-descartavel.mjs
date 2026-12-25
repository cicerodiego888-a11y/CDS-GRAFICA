import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const saida = process.argv[2] || "docs/auditoria/pdv-g242/snapshot.json";
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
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
      order by table_name, column_name`,
  );
  const fks = await client.query(
    `select tc.constraint_name, tc.table_name, kcu.column_name, ccu.table_name as foreign_table
       from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu
         on tc.constraint_name = kcu.constraint_name
       join information_schema.constraint_column_usage ccu
         on ccu.constraint_name = tc.constraint_name
      where tc.constraint_type = 'FOREIGN KEY'
        and tc.table_name = 'vendas'
        and kcu.column_name = 'cliente_id'`,
  );
  const vendas = await client.query(
    `select count(*)::int as total,
            count(*) filter (where cliente_id is null)::int as sem_cliente,
            count(*) filter (where cliente_id = 1)::int as consumidor_padrao,
            coalesce(max(numero), 0)::int as ultimo
       from vendas`,
  );
  const historico = await client.query(
    `select id, numero, cliente_id, cliente_nome_snapshot
       from vendas
      order by numero`,
  );
  const estoque = await client.query(
    `select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
     union all
     select 'gerencial' as livro, saldo::text from estoque_gerencial_saldos where item_id = 1`,
  );
  const out = {
    banco: nome,
    journalCount: journal.rows.length,
    last: journal.rows.at(-1)?.migration_name ?? null,
    colunas: colunas.rows,
    fks: fks.rows,
    vendas: vendas.rows[0],
    historico: historico.rows,
    estoque: estoque.rows,
  };
  writeFileSync(saida, JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    banco: out.banco,
    journalCount: out.journalCount,
    last: out.last,
    colunas: out.colunas,
    fks: out.fks,
    vendas: out.vendas,
    estoque: out.estoque,
  }, null, 2));
} finally {
  await client.end();
}
