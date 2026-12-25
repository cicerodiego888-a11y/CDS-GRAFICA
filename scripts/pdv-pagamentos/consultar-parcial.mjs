/**
 * PDV pagamento parcial — lê a venda de teste no banco descartável.
 * Não imprime URL nem senha. Não escreve em cds_Grafica.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

const url = readFileSync(resolve("docs/auditoria/nfce65-g234/.database-url"), "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) throw new Error("recusado");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const db = await client.query("select current_database() as nome");
  const vendas = await client.query(`
    select id, numero, total_snapshot::text as total, status, f12_ativo_snapshot, fiscal_status, emitir_fiscal
      from vendas
     where numero = 16
  `);
  const pagamentos = await client.query(`
    select v.numero, r.id, r.ordem, r.forma_pagamento, r.valor::text,
           r.valor_recebido::text, r.troco::text, r.status, r.origem
      from pagamentos_recebimentos r
      join vendas v on v.id = r.venda_id
     where v.numero = 16
     order by r.ordem nulls last, r.id
  `);
  const estoque = await client.query(`
    select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
    union all
    select 'gerencial', saldo::text from estoque_gerencial_saldos where item_id = 1
  `);
  const saida = JSON.stringify({
    banco: db.rows[0].nome,
    vendas: vendas.rows,
    pagamentos: pagamentos.rows,
    estoque: estoque.rows,
  }, null, 2);
  writeFileSync(resolve("docs/auditoria/pdv-pagamentos-parcial/registros.json"), saida, "utf8");
  console.log(saida);
} finally {
  await client.end();
}
