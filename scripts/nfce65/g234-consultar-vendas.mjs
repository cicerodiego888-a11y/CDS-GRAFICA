/**
 * G2.3.4 — lê vendas, parcelas, recebimentos e payload persistido no banco descartável.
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
     order by id
  `);
  const itens = await client.query(`
    select venda_id, item_id, codigo_snapshot, quantidade_snapshot::text as quantidade,
           preco_unitario_snapshot::text as preco, total_snapshot::text as total,
           detalhe_calculo_snapshot->'parcelaVenda' as parcela
      from venda_itens
     order by venda_id, id
  `);
  const pagamentos = await client.query(`
    select venda_id, id, ordem, forma_pagamento, valor::text
      from pagamentos_recebimentos
     order by venda_id, ordem nulls last, id
  `);
  const eventos = await client.query(`
    select venda_id, tipo, payload
      from venda_eventos
     where tipo = 'finalizacao_comercial'
     order by venda_id, id
  `);
  const estoque = await client.query(`
    select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
    union all
    select 'gerencial', saldo::text from estoque_gerencial_saldos where item_id = 1
  `);
  const saida = JSON.stringify({
    banco: db.rows[0].nome,
    vendas: vendas.rows,
    itens: itens.rows,
    pagamentos: pagamentos.rows,
    eventos: eventos.rows,
    estoque: estoque.rows,
  }, null, 2);
  writeFileSync(resolve("docs/auditoria/nfce65-g234/registros.json"), saida, "utf8");
  console.log(saida);
} finally {
  await client.end();
}
