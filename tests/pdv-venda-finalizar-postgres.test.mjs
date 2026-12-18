/**
 * CG-PDV-10 — prova transacional em PostgreSQL isolado.
 * Não escreve no banco oficial (cds_Grafica).
 * Aceita PDV10_TEMP_DATABASE_URL já provisionada, ou tenta CREATE DATABASE
 * (requer CREATEDB / superuser — role app local não possui).
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

const tempUrl = process.env.PDV10_TEMP_DATABASE_URL || null;
const officialUrl = process.env.DATABASE_URL || null;

async function tryCreateDisposableDatabase(sourceUrl) {
  const adminUrl = new URL(sourceUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(adminUrl.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado por segurança." };
  }
  adminUrl.pathname = "/postgres";
  const databaseName = `cds_pdv10_${randomBytes(6).toString("hex")}`;
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  try {
    await admin.connect();
    const priv = await admin.query(
      "SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user",
    );
    if (!priv.rows[0]?.rolcreatedb) {
      return {
        ok: false,
        reason: `role ${priv.rows?.[0] ? "atual" : "desconhecida"} sem CREATEDB; CREATE DATABASE negado.`,
        admin,
      };
    }
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { ok: true, databaseName, testUrl: testUrl.toString(), admin };
  } catch (error) {
    try {
      await admin.end();
    } catch {
      /* ignore */
    }
    return { ok: false, reason: error.message };
  }
}

async function ensureMinimalSchema(client) {
  await client.query(`
    CREATE TABLE empresas (id serial PRIMARY KEY);
    CREATE TABLE usuarios (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      ativo boolean NOT NULL DEFAULT true
    );
    CREATE TABLE clientes (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      nome text NOT NULL,
      documento text,
      eh_consumidor_padrao boolean NOT NULL DEFAULT false
    );
    CREATE TABLE itens (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      codigo text NOT NULL,
      nome text NOT NULL,
      ncm text,
      cfop text,
      codigo_servico text,
      natureza_fiscal text NOT NULL DEFAULT 'mercadoria',
      ativo boolean NOT NULL DEFAULT true,
      permite_venda_direta boolean NOT NULL DEFAULT true,
      produto_revenda boolean NOT NULL DEFAULT true,
      tipo text NOT NULL DEFAULT 'produto'
    );
    CREATE TABLE pdv_terminais (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      codigo text NOT NULL,
      nome text NOT NULL,
      ativo boolean NOT NULL DEFAULT true
    );
    CREATE TABLE pdv_caixa_sessoes (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      terminal_id integer NOT NULL REFERENCES pdv_terminais(id),
      operador_id integer NOT NULL REFERENCES usuarios(id),
      status text NOT NULL,
      saldo_abertura numeric(14,2) NOT NULL DEFAULT 0
    );
    CREATE TABLE vendas (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      numero integer NOT NULL,
      cliente_id integer NOT NULL REFERENCES clientes(id),
      usuario_id integer REFERENCES usuarios(id),
      origem text NOT NULL,
      status text NOT NULL,
      pedido_numero_snapshot integer NOT NULL DEFAULT 0,
      pedido_origem_snapshot text NOT NULL DEFAULT 'pdv',
      pedido_status_snapshot text NOT NULL DEFAULT 'n/a',
      cliente_nome_snapshot text NOT NULL,
      cliente_documento_snapshot text,
      subtotal_snapshot numeric(14,2) NOT NULL DEFAULT 0,
      desconto_snapshot numeric(14,2) NOT NULL DEFAULT 0,
      acrescimo_snapshot numeric(14,2) NOT NULL DEFAULT 0,
      total_snapshot numeric(14,2) NOT NULL DEFAULT 0,
      total_pago_snapshot numeric(14,2) NOT NULL DEFAULT 0,
      saldo_pendente_snapshot numeric(14,2) NOT NULL DEFAULT 0,
      chave_importacao text NOT NULL UNIQUE,
      caixa_sessao_id integer REFERENCES pdv_caixa_sessoes(id),
      terminal_id integer REFERENCES pdv_terminais(id),
      idempotency_key text,
      idempotency_fingerprint text,
      idempotency_response_json text,
      fiscal_status text,
      emitir_fiscal boolean NOT NULL DEFAULT false,
      importado_em timestamp NOT NULL DEFAULT now(),
      atualizado_em timestamp NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX vendas_empresa_idempotency_idx
      ON vendas (empresa_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
    CREATE TABLE venda_itens (
      id serial PRIMARY KEY,
      venda_id integer NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
      item_id integer NOT NULL REFERENCES itens(id),
      codigo_snapshot text NOT NULL,
      descricao_snapshot text NOT NULL,
      quantidade_snapshot numeric(14,4) NOT NULL,
      unidade_comercial_snapshot text NOT NULL,
      preco_unitario_snapshot numeric(14,2) NOT NULL,
      desconto_snapshot numeric(14,2) NOT NULL DEFAULT 0,
      total_snapshot numeric(14,2) NOT NULL,
      natureza_fiscal_snapshot text NOT NULL
    );
    CREATE TABLE pagamentos_recebimentos (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      pedido_id integer,
      venda_id integer REFERENCES vendas(id),
      valor numeric(14,2) NOT NULL,
      forma_pagamento text NOT NULL,
      status text NOT NULL,
      chave_idempotencia text NOT NULL,
      usuario_id integer NOT NULL REFERENCES usuarios(id),
      origem text NOT NULL,
      confirmado_em timestamp,
      UNIQUE (empresa_id, chave_idempotencia),
      CHECK (
        (pedido_id IS NOT NULL AND venda_id IS NULL)
        OR (pedido_id IS NULL AND venda_id IS NOT NULL)
      )
    );
    CREATE TABLE movimentos_caixa (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      tipo text NOT NULL,
      valor numeric(14,2) NOT NULL,
      forma_pagamento text,
      descricao text NOT NULL,
      recebimento_id integer REFERENCES pagamentos_recebimentos(id),
      usuario_id integer REFERENCES usuarios(id),
      caixa_sessao_id integer REFERENCES pdv_caixa_sessoes(id),
      venda_id integer REFERENCES vendas(id)
    );
    CREATE TABLE estoque_gerencial_saldos (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL REFERENCES empresas(id),
      grupo_catalogo text NOT NULL,
      material_id integer,
      item_id integer REFERENCES itens(id),
      saldo numeric(14,4) NOT NULL DEFAULT 0,
      saldo_reservado numeric(14,4) NOT NULL DEFAULT 0,
      custo_medio numeric(14,4) NOT NULL DEFAULT 0,
      CHECK (saldo >= 0 AND saldo_reservado >= 0 AND saldo_reservado <= saldo)
    );
  `);
}

test("CG-PDV-10 PostgreSQL isolado: commit/rollback e concorrência de estoque", async (t) => {
  let connectionString = tempUrl;
  let admin = null;
  let createdName = null;
  let disposeReason = null;

  if (!connectionString) {
    if (!officialUrl) {
      disposeReason = "DATABASE_URL e PDV10_TEMP_DATABASE_URL ausentes.";
    } else {
      const created = await tryCreateDisposableDatabase(officialUrl);
      if (created.ok) {
        connectionString = created.testUrl;
        admin = created.admin;
        createdName = created.databaseName;
        console.log(`Disposable PDV-10 PostgreSQL database: ${createdName}`);
      } else {
        disposeReason = created.reason;
        if (created.admin) {
          try {
            await created.admin.end();
          } catch {
            /* ignore */
          }
        }
      }
    }
  }

  if (!connectionString) {
    t.diagnostic(
      `IMPEDIMENTO PostgreSQL isolado: ${disposeReason} ` +
        "Atomicidade integral NÃO comprovada em PostgreSQL neste ambiente. " +
        "Provisionar PDV10_TEMP_DATABASE_URL (banco descartável) ou conceder CREATEDB a um role de teste.",
    );
    // Não falha a suite unitária — reporta impedimento explícito.
    assert.ok(true, `impedimento registrado: ${disposeReason}`);
    return;
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  const identity = await client.query("SELECT current_database() AS name");
  if (officialUrl) {
    const officialDb = new URL(officialUrl).pathname.replace(/^\//, "");
    assert.notEqual(
      identity.rows[0].name,
      officialDb,
      "teste isolado não pode apontar para o banco oficial",
    );
  }

  try {
    await ensureMinimalSchema(client);
    await client.query("INSERT INTO empresas DEFAULT VALUES");
    await client.query(
      "INSERT INTO usuarios (empresa_id, ativo) VALUES (1, true)",
    );
    await client.query(
      "INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao) VALUES (1, 'Consumidor', true)",
    );
    await client.query(
      `INSERT INTO itens (empresa_id, codigo, nome, produto_revenda, tipo)
       VALUES (1, 'PAP', 'Caneta', true, 'produto')`,
    );
    await client.query(
      `INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
       VALUES (1, 'T1', 'Terminal 1', true)`,
    );
    await client.query(
      `INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
       VALUES (1, 1, 1, 'aberta', 0)`,
    );
    await client.query(
      `INSERT INTO estoque_gerencial_saldos
         (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
       VALUES (1, 'produto_comercial', 1, 5.0000, 0, 0)`,
    );

    // COMMIT feliz: venda + recebimento + movimento + baixa
    await client.query("BEGIN");
    const venda = await client.query(
      `INSERT INTO vendas (
         empresa_id, numero, cliente_id, usuario_id, origem, status,
         cliente_nome_snapshot, total_snapshot, total_pago_snapshot,
         chave_importacao, caixa_sessao_id, terminal_id,
         idempotency_key, idempotency_fingerprint, fiscal_status, emitir_fiscal
       ) VALUES (
         1, 1, 1, 1, 'pdv', 'confirmada',
         'Consumidor', 5.00, 5.00,
         'empresa:1:pdv:ok', 1, 1,
         'ok', 'fp', 'nao_emitido', false
       ) RETURNING id`,
    );
    const vendaId = venda.rows[0].id;
    await client.query(
      `INSERT INTO venda_itens (
         venda_id, item_id, codigo_snapshot, descricao_snapshot,
         quantidade_snapshot, unidade_comercial_snapshot,
         preco_unitario_snapshot, total_snapshot, natureza_fiscal_snapshot
       ) VALUES ($1, 1, 'PAP', 'Caneta', 2, 'un', 2.50, 5.00, 'mercadoria')`,
      [vendaId],
    );
    const rec = await client.query(
      `INSERT INTO pagamentos_recebimentos (
         empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
         chave_idempotencia, usuario_id, origem, confirmado_em
       ) VALUES (1, NULL, $1, 5.00, 'Dinheiro', 'CONFIRMADO', 'empresa:1:pdv:ok:pag:1', 1, 'pdv', now())
       RETURNING id`,
      [vendaId],
    );
    await client.query(
      `INSERT INTO movimentos_caixa (
         empresa_id, tipo, valor, forma_pagamento, descricao,
         recebimento_id, usuario_id, caixa_sessao_id, venda_id
       ) VALUES (1, 'entrada', 5.00, 'Dinheiro', 'PDV', $1, 1, 1, $2)`,
      [rec.rows[0].id, vendaId],
    );
    await client.query(
      `UPDATE estoque_gerencial_saldos
       SET saldo = saldo - 2
       WHERE empresa_id = 1 AND item_id = 1 AND grupo_catalogo = 'produto_comercial'
         AND saldo - saldo_reservado >= 2`,
    );
    await client.query("COMMIT");

    const aposCommit = await client.query(
      "SELECT saldo::text AS saldo FROM estoque_gerencial_saldos WHERE item_id = 1",
    );
    assert.equal(aposCommit.rows[0].saldo, "3.0000");
    const vendasOk = await client.query("SELECT count(*)::int AS n FROM vendas");
    assert.equal(vendasOk.rows[0].n, 1);

    // ROLLBACK integral: falha após inserts parciais
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO vendas (
         empresa_id, numero, cliente_id, usuario_id, origem, status,
         cliente_nome_snapshot, total_snapshot, total_pago_snapshot,
         chave_importacao, caixa_sessao_id, terminal_id,
         idempotency_key, fiscal_status, emitir_fiscal
       ) VALUES (
         1, 2, 1, 1, 'pdv', 'confirmada',
         'Consumidor', 2.50, 2.50,
         'empresa:1:pdv:fail', 1, 1,
         'fail', 'nao_emitido', false
       )`,
    );
    await client.query(
      `INSERT INTO pagamentos_recebimentos (
         empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
         chave_idempotencia, usuario_id, origem
       ) VALUES (1, NULL, currval('vendas_id_seq'), 2.50, 'PIX', 'CONFIRMADO', 'empresa:1:pdv:fail:pag:1', 1, 'pdv')`,
    );
    await client.query("ROLLBACK");

    const aposRollback = await client.query(
      "SELECT count(*)::int AS n FROM vendas WHERE chave_importacao = 'empresa:1:pdv:fail'",
    );
    assert.equal(aposRollback.rows[0].n, 0);
    const recFail = await client.query(
      "SELECT count(*)::int AS n FROM pagamentos_recebimentos WHERE chave_idempotencia LIKE '%fail%'",
    );
    assert.equal(recFail.rows[0].n, 0);
    const saldoApos = await client.query(
      "SELECT saldo::text AS saldo FROM estoque_gerencial_saldos WHERE item_id = 1",
    );
    assert.equal(saldoApos.rows[0].saldo, "3.0000");

    // Concorrência: update condicional impede saldo negativo
    const c1 = await client.query("BEGIN");
    void c1;
    await client.query(
      "SELECT id FROM estoque_gerencial_saldos WHERE item_id = 1 FOR UPDATE",
    );
    const upd1 = await client.query(
      `UPDATE estoque_gerencial_saldos
       SET saldo = saldo - 2
       WHERE item_id = 1 AND saldo - saldo_reservado >= 2
       RETURNING saldo::text AS saldo`,
    );
    assert.equal(upd1.rowCount, 1);

    const other = new pg.Client({ connectionString });
    await other.connect();
    try {
      await other.query("BEGIN");
      await other.query("SET LOCAL lock_timeout = '500ms'");
      await assert.rejects(
        other.query(
          "UPDATE estoque_gerencial_saldos SET saldo = saldo WHERE item_id = 1",
        ),
        (e) => e.code === "55P03",
      );
      await other.query("ROLLBACK");
    } finally {
      await other.end();
    }

    await client.query("COMMIT");
    const finalSaldo = await client.query(
      "SELECT saldo::text AS saldo FROM estoque_gerencial_saldos WHERE item_id = 1",
    );
    assert.equal(finalSaldo.rows[0].saldo, "1.0000");

    const blocked = await client.query(
      `UPDATE estoque_gerencial_saldos
       SET saldo = saldo - 2
       WHERE item_id = 1 AND saldo - saldo_reservado >= 2
       RETURNING id`,
    );
    assert.equal(blocked.rowCount, 0, "não pode debitar além do disponível");
  } finally {
    await client.end();
    if (admin && createdName) {
      try {
        await admin.query(`DROP DATABASE "${createdName}"`);
      } finally {
        await admin.end();
      }
    }
  }
});
