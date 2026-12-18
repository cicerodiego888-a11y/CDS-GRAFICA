/**
 * Valida constraints PDV em um schema (descartável ou public).
 * Uso: node .tmp/cg-pdv-03-validate-schema.mjs <schema>
 */
import { config } from "dotenv";
import pg from "pg";
import { resolve } from "path";
import { randomBytes } from "crypto";

config({ path: resolve(".env.local"), quiet: true });
const schema = process.argv[2];
if (!schema || !/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
  console.error("Informe schema PostgreSQL válido.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();
const q = (sql, params = []) => client.query(sql, params);
const fail = (msg) => {
  throw new Error(msg);
};

try {
  await q(`SET search_path TO "${schema.replaceAll('"', '""')}"`);

  // seed mínimo
  const emp = await q(
    `INSERT INTO empresas (razao_social, nome_fantasia) VALUES ('PDV03 Teste','PDV03') RETURNING id`,
  );
  const empresaId = emp.rows[0].id;
  const user = await q(
    `INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil)
     VALUES ($1,'Op','op_${randomBytes(4).toString("hex")}@t.local','x','operador') RETURNING id`,
    [empresaId],
  );
  const usuarioId = user.rows[0].id;
  const cli = await q(
    `INSERT INTO clientes (empresa_id, nome) VALUES ($1,'Consumidor') RETURNING id`,
    [empresaId],
  );
  const clienteId = cli.rows[0].id;

  const t1 = await q(
    `INSERT INTO pdv_terminais (empresa_id, codigo, nome) VALUES ($1,'T1','Terminal 1') RETURNING id`,
    [empresaId],
  );
  const t2 = await q(
    `INSERT INTO pdv_terminais (empresa_id, codigo, nome) VALUES ($1,'T2','Terminal 2') RETURNING id`,
    [empresaId],
  );
  const terminal1 = t1.rows[0].id;
  const terminal2 = t2.rows[0].id;

  const s1 = await q(
    `INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
     VALUES ($1,$2,$3,'aberta',0) RETURNING id`,
    [empresaId, terminal1, usuarioId],
  );
  const sessao1 = s1.rows[0].id;

  // segunda aberta mesmo terminal deve falhar
  let blocked = false;
  try {
    await q(
      `INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
       VALUES ($1,$2,$3,'aberta',0)`,
      [empresaId, terminal1, usuarioId],
    );
  } catch {
    blocked = true;
  }
  if (!blocked) fail("Esperava bloqueio de segunda sessão aberta no mesmo terminal");

  // outro terminal OK
  const s2 = await q(
    `INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
     VALUES ($1,$2,$3,'aberta',10) RETURNING id`,
    [empresaId, terminal2, usuarioId],
  );

  // venda sem pedido + chave sintética + idempotency
  const key = `idem-${randomBytes(6).toString("hex")}`;
  const chave = `empresa:${empresaId}:pdv:${key}`;
  const venda = await q(
    `INSERT INTO vendas (
       empresa_id, pedido_id, numero, cliente_id, usuario_id, origem, status,
       pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
       cliente_nome_snapshot, subtotal_snapshot, total_snapshot,
       chave_importacao, caixa_sessao_id, terminal_id,
       idempotency_key, idempotency_fingerprint, emitir_fiscal
     ) VALUES (
       $1, NULL, 900001, $2, $3, 'pdv', 'confirmada',
       0, 'pdv', 'n/a', 'Consumidor', 10, 10,
       $4, $5, $6, $7, 'fp', false
     ) RETURNING id`,
    [empresaId, clienteId, usuarioId, chave, sessao1, terminal1, key],
  );
  const vendaId = venda.rows[0].id;

  // unique idempotency
  blocked = false;
  try {
    await q(
      `INSERT INTO vendas (
         empresa_id, numero, cliente_id, origem, status,
         pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
         cliente_nome_snapshot, total_snapshot, chave_importacao, idempotency_key
       ) VALUES ($1,900002,$2,'pdv','confirmada',0,'pdv','n/a','X',1,$3,$4)`,
      [empresaId, clienteId, `${chave}-b`, key],
    );
  } catch {
    blocked = true;
  }
  if (!blocked) fail("Esperava unique idempotency_key");

  // recebimento XOR — só venda OK
  await q(
    `INSERT INTO pagamentos_recebimentos (
       empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
       chave_idempotencia, usuario_id, origem
     ) VALUES ($1, NULL, $2, 10, 'dinheiro', 'CONFIRMADO', $3, $4, 'pdv')`,
    [empresaId, vendaId, `rec-${key}`, usuarioId],
  );

  // XOR ambos deve falhar
  blocked = false;
  try {
    await q(
      `INSERT INTO pagamentos_recebimentos (
         empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
         chave_idempotencia, usuario_id, origem
       ) VALUES ($1, 1, $2, 1, 'dinheiro', 'CONFIRMADO', $3, $4, 'pdv')`,
      [empresaId, vendaId, `rec-bad-${key}`, usuarioId],
    );
  } catch {
    blocked = true;
  }
  if (!blocked) fail("Esperava falha XOR pedido+venda");

  // XOR nenhum deve falhar
  blocked = false;
  try {
    await q(
      `INSERT INTO pagamentos_recebimentos (
         empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
         chave_idempotencia, usuario_id, origem
       ) VALUES ($1, NULL, NULL, 1, 'dinheiro', 'CONFIRMADO', $2, $3, 'pdv')`,
      [empresaId, `rec-none-${key}`, usuarioId],
    );
  } catch {
    blocked = true;
  }
  if (!blocked) fail("Esperava falha XOR sem vínculo");

  // alocações index/FK ainda existem
  const idx = await q(
    `SELECT 1 FROM pg_indexes WHERE schemaname = current_schema()
     AND indexname = 'pagamentos_recebimentos_id_empresa_pedido_idx'`,
  );
  if (idx.rowCount !== 1) fail("Unique alocações ausente");
  const fk = await q(
    `SELECT 1 FROM pg_constraint WHERE conname = 'pagamentos_alocacoes_recebimento_integridade_fk'`,
  );
  if (fk.rowCount !== 1) fail("FK alocações ausente");

  // pedido_id unique parcial: duas vendas NULL OK
  await q(
    `INSERT INTO vendas (
       empresa_id, pedido_id, numero, cliente_id, origem, status,
       pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
       cliente_nome_snapshot, total_snapshot, chave_importacao
     ) VALUES ($1, NULL, 900003, $2, 'pdv', 'confirmada', 0, 'pdv', 'n/a', 'Y', 1, $3)`,
    [empresaId, clienteId, `empresa:${empresaId}:pdv:extra-${key}`],
  );

  console.log(JSON.stringify({
    ok: true,
    schema,
    empresaId,
    sessao1,
    sessao2: s2.rows[0].id,
    vendaId,
    checks: ["sessao_unica_terminal", "multi_terminal", "venda_sem_pedido", "idempotency", "xor", "alocacoes"],
  }));
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
