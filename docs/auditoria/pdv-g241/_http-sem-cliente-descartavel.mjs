import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const client = new pg.Client({ connectionString: url });
await client.connect();
let sessaoId;
try {
  const db = await client.query("select current_database() as n");
  if (db.rows[0].n !== nome) throw new Error("banco divergente");
  const usuario = await client.query(
    `select id from usuarios where email = 'g234@local.test' and ativo = true limit 1`,
  );
  if (!usuario.rows[0]) throw new Error("usuario fixture ausente");
  sessaoId = randomBytes(32).toString("hex");
  await client.query(
    `insert into sessoes (id, usuario_id, expira_em) values ($1, $2, now() + interval '2 hours')`,
    [sessaoId, usuario.rows[0].id],
  );
  const antes = await client.query(`select count(*)::int as n from vendas`);

  async function postar(payload) {
    const resposta = await fetch("http://127.0.0.1:3010/api/pdv/vendas/finalizar", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `cds_sessao=${sessaoId}`,
      },
      body: JSON.stringify(payload),
    });
    const corpo = await resposta.json().catch(() => null);
    return { status: resposta.status, corpo };
  }

  const avista = await postar({
    terminalId: 2,
    caixaSessaoId: 2,
    idempotencyKey: `pdv-g241-avista-${randomBytes(8).toString("hex")}`,
    itens: [{ produtoId: 1, quantidade: "1" }],
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" }],
    classificarVendaComoFiscal: false,
  });
  const prazoSem = await postar({
    terminalId: 2,
    caixaSessaoId: 2,
    idempotencyKey: `pdv-g241-prazo-sem-${randomBytes(8).toString("hex")}`,
    itens: [{ produtoId: 1, quantidade: "1" }],
    pagamentos: [{ formaPagamento: "A Prazo", valor: "10.00" }],
  });
  const prazoCom = await postar({
    terminalId: 2,
    caixaSessaoId: 2,
    clienteId: 2,
    idempotencyKey: `pdv-g241-prazo-com-${randomBytes(8).toString("hex")}`,
    itens: [{ produtoId: 1, quantidade: "1" }],
    pagamentos: [{ formaPagamento: "A Prazo", valor: "10.00" }],
  });
  const depois = await client.query(
    `select v.numero, v.cliente_id, v.cliente_nome_snapshot, v.total_pago_snapshot::text, v.saldo_pendente_snapshot::text
       from vendas v
      where v.numero > 26
      order by v.numero`,
  );
  const out = {
    banco: nome,
    vendasAntes: antes.rows[0].n,
    avistaSemCliente: avista,
    prazoSemCliente: prazoSem,
    prazoComCliente: prazoCom,
    vendasNovas: depois.rows,
    vendasDepois: (await client.query(`select count(*)::int as n from vendas`)).rows[0].n,
  };
  writeFileSync("docs/auditoria/pdv-g241/http-sem-cliente.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  if (sessaoId) {
    await client.query(`delete from sessoes where id = $1`, [sessaoId]);
  }
  await client.end();
}
