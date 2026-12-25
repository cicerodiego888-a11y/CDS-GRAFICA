import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const de = Number(process.argv[2] || "24");
const ate = Number(process.argv[3] || "30");

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const vendas = await client.query(
    `select v.id, v.numero, v.total_snapshot::text as total,
            v.total_pago_snapshot::text as total_pago,
            v.saldo_pendente_snapshot::text as saldo_pendente,
            v.status, v.cliente_id, v.cliente_nome_snapshot,
            v.f12_ativo_snapshot, v.fiscal_status, v.emitir_fiscal
       from vendas v
      where v.numero between $1 and $2
      order by v.numero`,
    [de, ate],
  );
  const pagamentos = await client.query(
    `select v.numero, p.id, p.ordem, p.forma_pagamento, p.valor::text,
            p.valor_recebido::text, p.troco::text, p.status, p.origem
       from pagamentos_recebimentos p
       join vendas v on v.id = p.venda_id
      where v.numero between $1 and $2
      order by v.numero, p.ordem, p.id`,
    [de, ate],
  );
  const contas = await client.query(
    `select c.id, c.cliente_id, c.pedido_id, c.descricao, c.valor::text,
            c.valor_recebido::text, c.status, c.forma_pagamento, c.vencimento::text
       from contas_receber c
      where c.descricao like 'Venda PDV #%'
      order by c.id`,
  );
  const eventos = await client.query(
    `select v.numero, e.tipo, e.payload
       from venda_eventos e
       join vendas v on v.id = e.venda_id
      where v.numero between $1 and $2
      order by v.numero, e.id`,
    [de, ate],
  );
  const movimentosFiscais = await client.query(
    `select v.numero, m.contexto, m.tipo_movimento, m.quantidade::text,
            m.saldo_anterior::text, m.saldo_apos::text
       from estoque_movimentos m
       join vendas v on v.id = m.venda_id
      where v.numero between $1 and $2
      order by v.numero, m.id`,
    [de, ate],
  );
  const movimentosGerenciais = await client.query(
    `select v.numero, m.tipo_movimento, m.quantidade::text,
            m.saldo_anterior::text, m.saldo_apos::text, m.origem_tipo, m.origem_id
       from estoque_gerencial_movimentos m
       join vendas v on v.id = m.origem_id
      where m.origem_tipo = 'pdv_venda'
        and v.numero between $1 and $2
      order by v.numero, m.id`,
    [de, ate],
  );
  const caixa = await client.query(
    `select v.numero, m.id, m.tipo, m.valor::text, m.forma_pagamento, m.recebimento_id
       from movimentos_caixa m
       join vendas v on v.id = m.venda_id
      where v.numero between $1 and $2
      order by v.numero, m.id`,
    [de, ate],
  );
  const estoque = await client.query(
    `select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
     union all
     select 'gerencial' as livro, saldo::text from estoque_gerencial_saldos where item_id = 1`,
  );
  const consumidores = await client.query(
    `select id, nome, eh_consumidor_padrao from clientes where eh_consumidor_padrao = true`,
  );
  const out = {
    banco: nome,
    vendas: vendas.rows,
    pagamentos: pagamentos.rows,
    contasReceber: contas.rows,
    eventos: eventos.rows,
    movimentosFiscais: movimentosFiscais.rows,
    movimentosGerenciais: movimentosGerenciais.rows,
    caixa: caixa.rows,
    estoque: estoque.rows,
    consumidoresPadrao: consumidores.rows,
  };
  writeFileSync("docs/auditoria/pdv-g24/registros.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    banco: nome,
    vendas: vendas.rows,
    pagamentos: pagamentos.rows,
    estoque: estoque.rows,
    fiscal: movimentosFiscais.rows,
    gerencial: movimentosGerenciais.rows,
  }, null, 2));
} finally {
  await client.end();
}
