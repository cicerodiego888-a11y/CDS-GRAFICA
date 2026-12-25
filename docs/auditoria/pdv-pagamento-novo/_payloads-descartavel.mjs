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
    `select v.numero, v.terminal_id, v.caixa_sessao_id, v.cliente_id, v.idempotency_key,
            e.payload as evento
       from vendas v
       join venda_eventos e on e.venda_id = v.id and e.tipo = 'finalizacao_comercial'
      where v.numero between 17 and 23
      order by v.numero`,
  );
  const pagamentos = await client.query(
    `select v.numero, p.ordem, p.forma_pagamento, p.valor::text, p.valor_recebido::text
       from pagamentos_recebimentos p
       join vendas v on v.id = p.venda_id
      where v.numero between 17 and 23
      order by v.numero, p.ordem`,
  );
  const porVenda = new Map();
  for (const row of pagamentos.rows) {
    const lista = porVenda.get(row.numero) ?? [];
    const linha = { formaPagamento: row.forma_pagamento, valor: row.valor };
    if (row.forma_pagamento === "Dinheiro") linha.valorEntregue = row.valor_recebido;
    lista.push(linha);
    porVenda.set(row.numero, lista);
  }
  const payloads = vendas.rows.map((venda) => ({
    numero: venda.numero,
    endpoint: "POST /api/pdv/vendas/finalizar",
    payload: {
      terminalId: venda.terminal_id,
      caixaSessaoId: venda.caixa_sessao_id,
      clienteId: venda.cliente_id === 1 ? undefined : venda.cliente_id,
      idempotencyKey: venda.idempotency_key,
      itens: [{ produtoId: 1, quantidade: "1.0000" }],
      pagamentos: porVenda.get(venda.numero) ?? [],
      classificarVendaComoFiscal: venda.evento?.classificarVendaComoFiscal === true,
    },
    evento: venda.evento,
  }));
  writeFileSync(
    "docs/auditoria/pdv-pagamento-novo/payloads.json",
    JSON.stringify({ banco: nome, payloads }, null, 2),
  );
  console.log(JSON.stringify({ banco: nome, vendas: payloads.length }, null, 2));
} finally {
  await client.end();
}
