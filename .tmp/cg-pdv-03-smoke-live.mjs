/** Smoke pós-apply: testes em SAVEPOINT + ROLLBACK (não persiste). */
import { randomBytes } from "crypto";
import { resolve } from "path";
import { config } from "dotenv";
import pg from "pg";

config({ path: resolve(".env.local"), quiet: true });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();
const q = (t, p) => client.query(t, p);
const fail = (m) => { throw new Error(m); };

async function expectFail(name, fn) {
  await q(`SAVEPOINT ${name}`);
  try {
    await fn();
    await q(`RELEASE SAVEPOINT ${name}`);
    fail(`${name} deveria falhar`);
  } catch (e) {
    if (String(e.message).includes("deveria falhar")) throw e;
    await q(`ROLLBACK TO SAVEPOINT ${name}`);
    await q(`RELEASE SAVEPOINT ${name}`);
  }
}

try {
  await q("BEGIN");
  const emp = (await q("SELECT id FROM empresas ORDER BY id LIMIT 1")).rows[0].id;
  const user = (await q("SELECT id FROM usuarios WHERE empresa_id=$1 ORDER BY id LIMIT 1", [emp])).rows[0].id;
  let cli = await q("SELECT id FROM clientes WHERE empresa_id=$1 ORDER BY id LIMIT 1", [emp]);
  if (!cli.rowCount) {
    cli = await q("INSERT INTO clientes (empresa_id, nome) VALUES ($1,'Smoke PDV03') RETURNING id", [emp]);
  }
  const clienteId = cli.rows[0].id;
  const suf = randomBytes(3).toString("hex");
  const t1 = (await q("INSERT INTO pdv_terminais (empresa_id,codigo,nome) VALUES ($1,$2,'S1') RETURNING id", [emp, `S1-${suf}`])).rows[0].id;
  const t2 = (await q("INSERT INTO pdv_terminais (empresa_id,codigo,nome) VALUES ($1,$2,'S2') RETURNING id", [emp, `S2-${suf}`])).rows[0].id;
  const s1 = (await q(
    "INSERT INTO pdv_caixa_sessoes (empresa_id,terminal_id,operador_id,status,saldo_abertura) VALUES ($1,$2,$3,'aberta',0) RETURNING id",
    [emp, t1, user],
  )).rows[0].id;
  await expectFail("dup", () => q(
    "INSERT INTO pdv_caixa_sessoes (empresa_id,terminal_id,operador_id,status,saldo_abertura) VALUES ($1,$2,$3,'aberta',0)",
    [emp, t1, user],
  ));
  await q(
    "INSERT INTO pdv_caixa_sessoes (empresa_id,terminal_id,operador_id,status,saldo_abertura) VALUES ($1,$2,$3,'aberta',1)",
    [emp, t2, user],
  );
  const key = `k-${suf}`;
  const num = Number((await q("SELECT coalesce(max(numero),0)+1 AS n FROM vendas WHERE empresa_id=$1", [emp])).rows[0].n);
  const vendaId = (await q(
    `INSERT INTO vendas (
      empresa_id,pedido_id,numero,cliente_id,usuario_id,origem,status,
      pedido_numero_snapshot,pedido_origem_snapshot,pedido_status_snapshot,
      cliente_nome_snapshot,total_snapshot,chave_importacao,caixa_sessao_id,terminal_id,
      idempotency_key,idempotency_fingerprint,emitir_fiscal
    ) VALUES ($1,NULL,$2,$3,$4,'pdv','confirmada',0,'pdv','n/a','C',10,$5,$6,$7,$8,'fp',false) RETURNING id`,
    [emp, num, clienteId, user, `empresa:${emp}:pdv:${key}`, s1, t1, key],
  )).rows[0].id;
  await expectFail("idem", () => q(
    `INSERT INTO vendas (
      empresa_id,numero,cliente_id,origem,status,pedido_numero_snapshot,pedido_origem_snapshot,pedido_status_snapshot,
      cliente_nome_snapshot,total_snapshot,chave_importacao,idempotency_key
    ) VALUES ($1,$2,$3,'pdv','confirmada',0,'pdv','n/a','X',1,$4,$5)`,
    [emp, num + 1, clienteId, `empresa:${emp}:pdv:${key}-b`, key],
  ));
  await q(
    `INSERT INTO pagamentos_recebimentos (
      empresa_id,pedido_id,venda_id,valor,forma_pagamento,status,chave_idempotencia,usuario_id,origem
    ) VALUES ($1,NULL,$2,10,'dinheiro','CONFIRMADO',$3,$4,'pdv')`,
    [emp, vendaId, `r-${key}`, user],
  );
  await expectFail("xor", () => q(
    `INSERT INTO pagamentos_recebimentos (
      empresa_id,pedido_id,venda_id,valor,forma_pagamento,status,chave_idempotencia,usuario_id,origem
    ) VALUES ($1,NULL,NULL,1,'dinheiro','CONFIRMADO',$2,$3,'pdv')`,
    [emp, `rn-${key}`, user],
  ));
  console.log(JSON.stringify({ ok: true, smoke: "pass", vendaId }));
} catch (e) {
  console.error(JSON.stringify({ ok: false, error: e.message }));
  process.exitCode = 1;
} finally {
  await client.query("ROLLBACK");
  client.release();
  await pool.end();
}
