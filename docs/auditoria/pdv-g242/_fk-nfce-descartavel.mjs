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
  let fk = "recusada";
  try {
    await client.query(
      `INSERT INTO vendas (
         empresa_id, numero, cliente_id, origem, status,
         pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
         cliente_nome_snapshot, chave_importacao
       ) VALUES (1, 9999, 999999, 'pdv', 'confirmada', 0, 'pdv', 'n/a', 'FK', 'g242-fk-invalida')`,
    );
    fk = "aceitou";
  } catch (error) {
    fk = error.code || error.message;
  }
  const vendaSemCliente = await client.query(
    `select id, numero, cliente_id, cliente_nome_snapshot
       from vendas
      where cliente_id is null
      order by id desc
      limit 1`,
  );
  const out = {
    banco: nome,
    fkInvalida: fk,
    vendaSemCliente: vendaSemCliente.rows[0] ?? null,
  };
  writeFileSync("docs/auditoria/pdv-g242/fk-nfce.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  await client.end();
}
