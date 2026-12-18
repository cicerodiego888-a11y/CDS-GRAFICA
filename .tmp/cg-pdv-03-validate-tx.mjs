/**
 * Aplica 0018 em TRANSACTION no public e valida; sempre ROLLBACK.
 * Testes negativos usam SAVEPOINT (erro PG aborta a subtransação, não a TX).
 */
import { readFile } from "fs/promises";
import { resolve } from "path";
import { randomBytes } from "crypto";
import { config } from "dotenv";
import pg from "pg";

config({ path: resolve(".env.local"), quiet: true });
const raw = await readFile(resolve("src/db/migrations/0018_pdv_fundacao.sql"), "utf8");

function splitSql(text) {
  const stmts = [];
  let buf = "";
  let inDollar = false;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!inDollar && trimmed.startsWith("--")) continue;
    if (trimmed.includes("$$")) {
      const count = (trimmed.match(/\$\$/g) || []).length;
      if (count % 2 === 1) inDollar = !inDollar;
    }
    buf += `${line}\n`;
    if (!inDollar && /;\s*$/.test(line)) {
      const s = buf.trim();
      if (s.length) stmts.push(s);
      buf = "";
    }
  }
  const tail = buf.trim();
  if (tail.length) stmts.push(tail);
  return stmts;
}

const statements = splitSql(raw);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();
const q = (text, params) => client.query(text, params);
const fail = (m) => {
  throw new Error(m);
};

async function expectFail(name, fn) {
  await q(`SAVEPOINT ${name}`);
  try {
    await fn();
    await q(`RELEASE SAVEPOINT ${name}`);
    fail(`${name}: esperava falha`);
  } catch (e) {
    if (e.message.startsWith(`${name}:`)) throw e;
    await q(`ROLLBACK TO SAVEPOINT ${name}`);
    await q(`RELEASE SAVEPOINT ${name}`);
    console.log(JSON.stringify({ step: name, blocked: true, code: e.code || null }));
  }
}

try {
  await q("BEGIN");
  for (let i = 0; i < statements.length; i += 1) {
    try {
      await q(statements[i]);
    } catch (e) {
      fail(`stmt#${i + 1}: ${e.message}`);
    }
  }
  console.log(JSON.stringify({ migration_applied_in_tx: true, statements: statements.length }));

  const emp = await q("SELECT id FROM empresas ORDER BY id LIMIT 1");
  if (!emp.rowCount) fail("Sem empresa");
  const empresaId = emp.rows[0].id;
  const user = await q("SELECT id FROM usuarios WHERE empresa_id = $1 ORDER BY id LIMIT 1", [empresaId]);
  if (!user.rowCount) fail("Sem usuario");
  const usuarioId = user.rows[0].id;

  let cli = await q("SELECT id FROM clientes WHERE empresa_id = $1 ORDER BY id LIMIT 1", [empresaId]);
  if (!cli.rowCount) {
    cli = await q(
      `INSERT INTO clientes (empresa_id, nome) VALUES ($1, 'Cliente PDV03 TX') RETURNING id`,
      [empresaId],
    );
  }
  const clienteId = cli.rows[0].id;
  const suf = randomBytes(4).toString("hex");

  const t1 = await q(
    `INSERT INTO pdv_terminais (empresa_id, codigo, nome) VALUES ($1,$2,'T1') RETURNING id`,
    [empresaId, `T1-${suf}`],
  );
  const t2 = await q(
    `INSERT INTO pdv_terminais (empresa_id, codigo, nome) VALUES ($1,$2,'T2') RETURNING id`,
    [empresaId, `T2-${suf}`],
  );
  const terminal1 = t1.rows[0].id;
  const terminal2 = t2.rows[0].id;

  const s1 = await q(
    `INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
     VALUES ($1,$2,$3,'aberta',0) RETURNING id`,
    [empresaId, terminal1, usuarioId],
  );
  const sessao1 = s1.rows[0].id;

  await expectFail("sp_sessao_dup", () =>
    q(
      `INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
       VALUES ($1,$2,$3,'aberta',0)`,
      [empresaId, terminal1, usuarioId],
    ));

  await q(
    `INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
     VALUES ($1,$2,$3,'aberta',5)`,
    [empresaId, terminal2, usuarioId],
  );

  const key = `idem-${suf}`;
  const chave = `empresa:${empresaId}:pdv:${key}`;
  const numRow = await q(
    "SELECT coalesce(max(numero),0)+1 AS n FROM vendas WHERE empresa_id = $1",
    [empresaId],
  );
  const numero = Number(numRow.rows[0].n);

  const venda = await q(
    `INSERT INTO vendas (
       empresa_id, pedido_id, numero, cliente_id, usuario_id, origem, status,
       pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
       cliente_nome_snapshot, subtotal_snapshot, total_snapshot,
       chave_importacao, caixa_sessao_id, terminal_id,
       idempotency_key, idempotency_fingerprint, emitir_fiscal
     ) VALUES (
       $1, NULL, $2, $3, $4, 'pdv', 'confirmada',
       0, 'pdv', 'n/a', 'Consumidor', 10, 10,
       $5, $6, $7, $8, 'fp', false
     ) RETURNING id`,
    [empresaId, numero, clienteId, usuarioId, chave, sessao1, terminal1, key],
  );
  const vendaId = venda.rows[0].id;

  await expectFail("sp_idempotency", () =>
    q(
      `INSERT INTO vendas (
         empresa_id, numero, cliente_id, origem, status,
         pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
         cliente_nome_snapshot, total_snapshot, chave_importacao, idempotency_key
       ) VALUES ($1,$2,$3,'pdv','confirmada',0,'pdv','n/a','X',1,$4,$5)`,
      [empresaId, numero + 1, clienteId, `${chave}-b`, key],
    ));

  await q(
    `INSERT INTO pagamentos_recebimentos (
       empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
       chave_idempotencia, usuario_id, origem
     ) VALUES ($1, NULL, $2, 10, 'dinheiro', 'CONFIRMADO', $3, $4, 'pdv')`,
    [empresaId, vendaId, `rec-${key}`, usuarioId],
  );

  await expectFail("sp_xor_none", () =>
    q(
      `INSERT INTO pagamentos_recebimentos (
         empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
         chave_idempotencia, usuario_id, origem
       ) VALUES ($1, NULL, NULL, 1, 'dinheiro', 'CONFIRMADO', $2, $3, 'pdv')`,
      [empresaId, `rec-none-${key}`, usuarioId],
    ));

  const alocIdx = await q(
    `SELECT 1 FROM pg_indexes WHERE schemaname='public'
     AND indexname='pagamentos_recebimentos_id_empresa_pedido_idx'`,
  );
  const alocFk = await q(
    `SELECT 1 FROM pg_constraint WHERE conname='pagamentos_alocacoes_recebimento_integridade_fk'`,
  );
  if (!alocIdx.rowCount || !alocFk.rowCount) fail("constraints de alocacao ausentes");

  // segunda venda sem pedido (unique parcial)
  await q(
    `INSERT INTO vendas (
       empresa_id, pedido_id, numero, cliente_id, origem, status,
       pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
       cliente_nome_snapshot, total_snapshot, chave_importacao
     ) VALUES ($1, NULL, $2, $3, 'pdv', 'confirmada', 0, 'pdv', 'n/a', 'Y', 1, $4)`,
    [empresaId, numero + 2, clienteId, `empresa:${empresaId}:pdv:extra-${key}`],
  );

  console.log(JSON.stringify({
    ok: true,
    mode: "transaction_rollback",
    checks: {
      sessao_unica_terminal: true,
      multi_terminal: true,
      venda_sem_pedido: true,
      duas_vendas_sem_pedido: true,
      chave_sintetica: true,
      idempotency: true,
      xor: true,
      alocacoes: true,
    },
  }));
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exitCode = 1;
} finally {
  try {
    await client.query("ROLLBACK");
    console.log(JSON.stringify({ rollback: true }));
  } catch {
    /* ignore */
  }
  client.release();
  await pool.end();
}
