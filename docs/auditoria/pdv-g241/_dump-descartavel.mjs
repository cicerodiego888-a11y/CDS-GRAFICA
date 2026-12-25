import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const de = Number(process.argv[2] || 27);
const ate = Number(process.argv[3] || 27);
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const vendas = await client.query(
    `select id, numero, total_snapshot::text as total, total_pago_snapshot::text as total_pago,
            saldo_pendente_snapshot::text as saldo_pendente, status, cliente_id,
            cliente_nome_snapshot, f12_ativo_snapshot, fiscal_status, emitir_fiscal
       from vendas
      where numero between $1 and $2
      order by numero`,
    [de, ate],
  );
  const pagamentos = await client.query(
    `select v.numero, p.id, p.ordem, p.forma_pagamento, p.valor::text, p.valor_recebido::text,
            p.troco::text, p.status, p.origem
       from pagamentos_recebimentos p
       join vendas v on v.id = p.venda_id
      where v.numero between $1 and $2
      order by v.numero, p.ordem`,
    [de, ate],
  );
  const contas = await client.query(
    `select c.id, c.cliente_id, c.descricao, c.valor::text, c.valor_recebido::text, c.status, c.forma_pagamento
       from contas_receber c
      where c.descricao like 'Venda PDV #%'
      order by c.id`,
  );
  const estoque = await client.query(
    `select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
     union all
     select 'gerencial' as livro, saldo::text from estoque_gerencial_saldos where item_id = 1`,
  );
  const out = {
    banco: nome,
    vendas: vendas.rows,
    pagamentos: pagamentos.rows,
    contasReceber: contas.rows,
    estoque: estoque.rows,
  };
  writeFileSync("docs/auditoria/pdv-g241/registros.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  await client.end();
}
