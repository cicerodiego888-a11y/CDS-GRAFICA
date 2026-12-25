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
  const vendas = await client.query(
    `select id, numero, cliente_id, cliente_nome_snapshot, total_snapshot::text as total,
            total_pago_snapshot::text as total_pago, status
       from vendas
      where numero between 1 and 31
      order by numero`,
  );
  const novas = vendas.rows.filter((row) => row.numero >= 29);
  const historico = vendas.rows.filter((row) => row.numero <= 28);
  const contas = await client.query(
    `select id, cliente_id, descricao, valor::text, status
       from contas_receber
      where descricao like 'Venda PDV #%'
      order by id`,
  );
  const totais = await client.query(
    `select count(*)::int as total,
            count(*) filter (where cliente_id is null)::int as sem_cliente,
            count(*) filter (where cliente_id = 1)::int as consumidor_padrao
       from vendas`,
  );
  const out = {
    banco: nome,
    novas,
    historicoPreservado: historico.length === 28,
    contasReceber: contas.rows,
    totais: totais.rows[0],
  };
  writeFileSync("docs/auditoria/pdv-g242/registros.json", JSON.stringify({ ...out, historico }, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  await client.end();
}
