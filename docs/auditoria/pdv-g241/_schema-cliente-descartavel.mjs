import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const colunas = await client.query(
    `select table_name, column_name, is_nullable, data_type
       from information_schema.columns
      where table_schema = 'public'
        and (
          (table_name = 'vendas' and column_name in ('cliente_id', 'cliente_nome_snapshot', 'cliente_documento_snapshot'))
          or (table_name = 'documentos_fiscais' and column_name = 'cliente_id')
          or (table_name = 'contas_receber' and column_name = 'cliente_id')
        )
      order by table_name, column_name`,
  );
  const fks = await client.query(
    `select tc.table_name, kcu.column_name, ccu.table_name as foreign_table
       from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu
         on tc.constraint_name = kcu.constraint_name
       join information_schema.constraint_column_usage ccu
         on ccu.constraint_name = tc.constraint_name
      where tc.constraint_type = 'FOREIGN KEY'
        and tc.table_name in ('vendas', 'documentos_fiscais', 'contas_receber')
        and kcu.column_name = 'cliente_id'`,
  );
  const consumidores = await client.query(
    `select id, nome, eh_consumidor_padrao, ativo
       from clientes
      where eh_consumidor_padrao = true
      order by id`,
  );
  const vendas = await client.query(
    `select count(*)::int as total,
            count(*) filter (where cliente_id is null)::int as sem_cliente,
            count(*) filter (where cliente_id = 1)::int as consumidor_padrao
       from vendas`,
  );
  const out = {
    banco: nome,
    colunas: colunas.rows,
    fks: fks.rows,
    consumidoresPadrao: consumidores.rows,
    vendas: vendas.rows[0],
  };
  writeFileSync("docs/auditoria/pdv-g241/schema-cliente.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  await client.end();
}
