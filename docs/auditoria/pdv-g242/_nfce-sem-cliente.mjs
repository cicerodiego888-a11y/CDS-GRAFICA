import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

process.env.DATABASE_URL = url;
const pool = new pg.Pool({ connectionString: url });
try {
  const venda = await pool.query(
    `select id, cliente_id, cliente_nome_snapshot
       from vendas
      where numero = 29`,
  );
  const { comporPedidoXmlDaVendaNfce65 } = await import("../../../src/lib/nfce65/composicao-venda.ts");
  let recusa = null;
  try {
    await comporPedidoXmlDaVendaNfce65({
      databaseUrl: url,
      pool,
      empresaId: 1,
      vendaId: venda.rows[0].id,
      mapaPagamentos: null,
    });
    recusa = { recusada: false };
  } catch (error) {
    recusa = {
      recusada: true,
      codigo: error.codigo ?? error.code ?? null,
      mensagem: error.message,
    };
  }
  const out = {
    banco: nome,
    venda: venda.rows[0],
    nfce: recusa,
  };
  writeFileSync("docs/auditoria/pdv-g242/nfce-sem-cliente.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  await pool.end();
}
