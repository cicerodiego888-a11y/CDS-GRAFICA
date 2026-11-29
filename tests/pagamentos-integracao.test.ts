import assert from "node:assert/strict";
import test from "node:test";
import { Pool } from "pg";

const databaseUrl = process.env.SPRINT4_TEMP_DATABASE_URL;
const skip = !databaseUrl;

function validarBancoTemporario() {
  assert.ok(databaseUrl);
  assert.doesNotMatch(databaseUrl, /127\.0\.0\.1:5433\/app_db/i);
  assert.match(databaseUrl, /127\.0\.0\.1:55433\/sprint4d/i);
  process.env.DATABASE_URL = databaseUrl;
}

async function prepararBanco(pool: Pool) {
  await pool.query(`
    DROP TABLE IF EXISTS auditoria CASCADE;
    DROP TABLE IF EXISTS notificacoes CASCADE;
    DROP TABLE IF EXISTS pedido_historico CASCADE;
    DROP TABLE IF EXISTS movimentos_caixa CASCADE;
    DROP TABLE IF EXISTS pagamentos_recebimento_alocacoes CASCADE;
    DROP TABLE IF EXISTS pagamentos_recebimentos CASCADE;
    DROP TABLE IF EXISTS contas_receber CASCADE;
    DROP TABLE IF EXISTS pedidos CASCADE;

    CREATE TABLE pedidos (
      id integer PRIMARY KEY,
      empresa_id integer NOT NULL,
      status text NOT NULL,
      total numeric(14,2) NOT NULL,
      total_pago numeric(14,2) NOT NULL DEFAULT 0,
      atualizado_em timestamp
    );
    CREATE UNIQUE INDEX pedidos_id_empresa_unico_idx ON pedidos (id, empresa_id);

    CREATE TABLE contas_receber (
      id integer PRIMARY KEY,
      empresa_id integer NOT NULL,
      pedido_id integer NOT NULL REFERENCES pedidos(id),
      valor numeric(14,2) NOT NULL,
      valor_recebido numeric(14,2) NOT NULL DEFAULT 0,
      status text NOT NULL,
      vencimento date NOT NULL DEFAULT '2026-12-31',
      forma_pagamento text,
      recebido_em timestamp
    );
    CREATE UNIQUE INDEX contas_receber_id_empresa_pedido_idx
      ON contas_receber (id, empresa_id, pedido_id);

    CREATE TABLE pagamentos_recebimentos (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL,
      pedido_id integer NOT NULL,
      valor numeric(14,2) NOT NULL,
      forma_pagamento text NOT NULL,
      status text NOT NULL,
      chave_idempotencia text NOT NULL,
      usuario_id integer NOT NULL,
      origem text NOT NULL,
      criado_em timestamp NOT NULL DEFAULT now(),
      confirmado_em timestamp,
      UNIQUE (empresa_id, chave_idempotencia),
      FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedidos (id, empresa_id)
    );
    CREATE UNIQUE INDEX pagamentos_recebimentos_id_empresa_pedido_idx
      ON pagamentos_recebimentos (id, empresa_id, pedido_id);

    CREATE TABLE pagamentos_recebimento_alocacoes (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL,
      pedido_id integer NOT NULL,
      recebimento_id integer NOT NULL,
      conta_receber_id integer NOT NULL,
      valor_alocado numeric(14,2) NOT NULL,
      criado_em timestamp NOT NULL DEFAULT now(),
      UNIQUE (recebimento_id, conta_receber_id),
      FOREIGN KEY (recebimento_id, empresa_id, pedido_id)
        REFERENCES pagamentos_recebimentos (id, empresa_id, pedido_id) ON DELETE RESTRICT,
      FOREIGN KEY (conta_receber_id, empresa_id, pedido_id)
        REFERENCES contas_receber (id, empresa_id, pedido_id) ON DELETE RESTRICT
    );

    CREATE TABLE movimentos_caixa (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL,
      tipo text NOT NULL,
      valor numeric(14,2) NOT NULL,
      forma_pagamento text,
      descricao text NOT NULL,
      conta_receber_id integer,
      conta_pagar_id integer,
      pedido_id integer,
      recebimento_id integer,
      movimento_estornado_id integer,
      usuario_id integer,
      criado_em timestamp NOT NULL DEFAULT now()
    );

    CREATE TABLE pedido_historico (
      id serial PRIMARY KEY,
      pedido_id integer NOT NULL,
      usuario_id integer,
      tipo text NOT NULL,
      descricao text NOT NULL,
      criado_em timestamp NOT NULL DEFAULT now()
    );

    CREATE TABLE auditoria (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL,
      usuario_id integer,
      entidade text NOT NULL,
      entidade_id integer,
      acao text NOT NULL,
      descricao text,
      dados jsonb,
      criado_em timestamp NOT NULL DEFAULT now()
    );

    CREATE TABLE notificacoes (
      id serial PRIMARY KEY,
      empresa_id integer NOT NULL,
      usuario_id integer,
      tipo text NOT NULL,
      titulo text NOT NULL,
      mensagem text,
      link text,
      lida boolean NOT NULL DEFAULT false,
      criado_em timestamp NOT NULL DEFAULT now()
    );
  `);
}

async function carregarFixture(pool: Pool) {
  await pool.query(`
    INSERT INTO pedidos (id, empresa_id, status, total, total_pago)
    VALUES (10, 1, 'aberto', 100.00, 0.00);
    INSERT INTO contas_receber (
      id, empresa_id, pedido_id, valor, valor_recebido, status
    ) VALUES (20, 1, 10, 100.00, 0.00, 'aberto');
  `);
}

async function consultarReconcilicao(pool: Pool) {
  return pool.query(`
    SELECT
      (SELECT count(*)::int FROM pagamentos_recebimentos) AS recebimentos,
      (SELECT coalesce(sum(valor), 0)::text FROM pagamentos_recebimentos) AS recebimento_valor,
      (SELECT count(*)::int FROM pagamentos_recebimento_alocacoes) AS alocacoes,
      (SELECT coalesce(sum(valor_alocado), 0)::text FROM pagamentos_recebimento_alocacoes) AS alocacao_valor,
      (SELECT valor_recebido::text FROM contas_receber WHERE id = 20) AS conta_recebido,
      (SELECT status FROM contas_receber WHERE id = 20) AS conta_status,
      (SELECT total_pago::text FROM pedidos WHERE id = 10) AS pedido_pago,
      (SELECT status FROM pedidos WHERE id = 10) AS pedido_status,
      (SELECT count(*)::int FROM movimentos_caixa) AS movimentos,
      (SELECT coalesce(sum(valor), 0)::text FROM movimentos_caixa) AS caixa_valor
  `);
}

test("real: mesma chave e mesmo payload simultaneo cria um recebimento", { skip }, async () => {
  validarBancoTemporario();
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await prepararBanco(pool);
    await carregarFixture(pool);
    const { confirmarRecebimento } = await import("../src/lib/pagamentos/importacao");
    const params = {
      empresaId: 1,
      pedidoId: 10,
      valor: "30.00",
      formaPagamento: "Dinheiro",
      chaveIdempotencia: "recebimento-real-same",
      usuarioId: 7,
      origem: "pedido",
    };
    const [a, b] = await Promise.all([
      confirmarRecebimento(params),
      confirmarRecebimento(params),
    ]);
    assert.equal(a.jaExistia === false || b.jaExistia === false, true);
    assert.equal(a.jaExistia === true || b.jaExistia === true, true);
    assert.equal(a.recebimento.id, b.recebimento.id);
    const recon = await consultarReconcilicao(pool);
    assert.deepEqual(recon.rows[0], {
      recebimentos: 1,
      recebimento_valor: "30.00",
      alocacoes: 1,
      alocacao_valor: "30.00",
      conta_recebido: "30.00",
      conta_status: "parcial",
      pedido_pago: "30.00",
      pedido_status: "aberto",
      movimentos: 1,
      caixa_valor: "30.00",
    });
  } finally {
    await pool.end();
  }
});

test("real: mesma chave com valor pedido ou forma diferente rejeita", { skip }, async () => {
  validarBancoTemporario();
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await prepararBanco(pool);
    await carregarFixture(pool);
    const { confirmarRecebimento } = await import("../src/lib/pagamentos/importacao");
    await confirmarRecebimento({
      empresaId: 1, pedidoId: 10, valor: "20.00", formaPagamento: "Dinheiro",
      chaveIdempotencia: "recebimento-real-conflict", usuarioId: 7, origem: "pedido",
    });
    await assert.rejects(confirmarRecebimento({
      empresaId: 1, pedidoId: 10, valor: "21.00", formaPagamento: "Dinheiro",
      chaveIdempotencia: "recebimento-real-conflict", usuarioId: 7, origem: "pedido",
    }), /Conflito idempotente/);
    await assert.rejects(confirmarRecebimento({
      empresaId: 1, pedidoId: 11, valor: "20.00", formaPagamento: "Dinheiro",
      chaveIdempotencia: "recebimento-real-conflict", usuarioId: 7, origem: "pedido",
    }), /Conflito idempotente|Pedido nao encontrado/);
    await assert.rejects(confirmarRecebimento({
      empresaId: 1, pedidoId: 10, valor: "20.00", formaPagamento: "PIX",
      chaveIdempotencia: "recebimento-real-conflict", usuarioId: 7, origem: "pedido",
    }), /Conflito idempotente/);
  } finally {
    await pool.end();
  }
});

test("real: mesmas chave concorrente payloads diferentes confirma uma e rejeita outra", { skip }, async () => {
  validarBancoTemporario();
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await prepararBanco(pool);
    await carregarFixture(pool);
    const { confirmarRecebimento } = await import("../src/lib/pagamentos/importacao");
    const resultados = await Promise.allSettled([
      confirmarRecebimento({
        empresaId: 1, pedidoId: 10, valor: "30.00", formaPagamento: "Dinheiro",
        chaveIdempotencia: "recebimento-real-concurrent-conflict", usuarioId: 7, origem: "pedido",
      }),
      confirmarRecebimento({
        empresaId: 1, pedidoId: 10, valor: "31.00", formaPagamento: "Dinheiro",
        chaveIdempotencia: "recebimento-real-concurrent-conflict", usuarioId: 7, origem: "pedido",
      }),
    ]);
    assert.equal(resultados.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(resultados.filter((item) => item.status === "rejected").length, 1);
    const rejeitado = resultados.find((item) => item.status === "rejected");
    assert.match((rejeitado as PromiseRejectedResult).reason.message, /Conflito idempotente|Pagamento excede|saldo pendente/);
    const recon = await consultarReconcilicao(pool);
    assert.equal(recon.rows[0].recebimentos, 1);
  } finally {
    await pool.end();
  }
});

test("real: duas chaves concorrentes sobre a mesma parcela nao excedem saldo", { skip }, async () => {
  validarBancoTemporario();
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await prepararBanco(pool);
    await carregarFixture(pool);
    const { confirmarRecebimento } = await import("../src/lib/pagamentos/importacao");
    const resultados = await Promise.allSettled([
      confirmarRecebimento({
        empresaId: 1, pedidoId: 10, valor: "70.00", formaPagamento: "Dinheiro",
        chaveIdempotencia: "recebimento-real-parcela-a", usuarioId: 7, origem: "pedido",
      }),
      confirmarRecebimento({
        empresaId: 1, pedidoId: 10, valor: "60.00", formaPagamento: "Dinheiro",
        chaveIdempotencia: "recebimento-real-parcela-b", usuarioId: 7, origem: "pedido",
      }),
    ]);
    assert.equal(resultados.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(resultados.filter((item) => item.status === "rejected").length, 1);
    const recon = await consultarReconcilicao(pool);
    assert.equal(recon.rows[0].recebimentos, 1);
    assert.equal(recon.rows[0].alocacoes, 1);
    const recebido = Number(recon.rows[0].conta_recebido);
    assert.ok(recebido === 60 || recebido === 70);
    assert.equal(Number(recon.rows[0].pedido_pago), recebido);
    assert.equal(Number(recon.rows[0].caixa_valor), recebido);
  } finally {
    await pool.end();
  }
});

test("real: pedido cancelado antes da confirmacao rejeita", { skip }, async () => {
  validarBancoTemporario();
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await prepararBanco(pool);
    await carregarFixture(pool);
    await pool.query("UPDATE pedidos SET status = 'cancelado' WHERE id = 10");
    const { confirmarRecebimento } = await import("../src/lib/pagamentos/importacao");
    await assert.rejects(confirmarRecebimento({
      empresaId: 1, pedidoId: 10, valor: "40.00", formaPagamento: "Dinheiro",
      chaveIdempotencia: "recebimento-real-cancelado", usuarioId: 7, origem: "pedido",
    }), /cancelado/);
    const recon = await consultarReconcilicao(pool);
    assert.equal(recon.rows[0].recebimentos, 0);
    assert.equal(recon.rows[0].alocacoes, 0);
    assert.equal(recon.rows[0].movimentos, 0);
  } finally {
    await pool.end();
  }
});

test("real: falha apos mutacao financeira reverte tudo e nao consome chave", { skip }, async () => {
  validarBancoTemporario();
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await prepararBanco(pool);
    await carregarFixture(pool);

    await pool.query(`
      CREATE OR REPLACE FUNCTION falhar_historico_recebimento()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.tipo = 'pagamento' THEN
          RAISE EXCEPTION 'Falha injetada apos mutacao financeira';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER falha_historico_recebimento
      BEFORE INSERT ON pedido_historico
      FOR EACH ROW EXECUTE FUNCTION falhar_historico_recebimento();
    `);

    const { confirmarRecebimento } = await import("../src/lib/pagamentos/importacao");
    await assert.rejects(confirmarRecebimento({
      empresaId: 1, pedidoId: 10, valor: "40.00", formaPagamento: "Dinheiro",
      chaveIdempotencia: "recebimento-real-rollback", usuarioId: 7, origem: "pedido",
    }));

    const recon = await consultarReconcilicao(pool);
    assert.deepEqual(recon.rows[0], {
      recebimentos: 0,
      recebimento_valor: "0",
      alocacoes: 0,
      alocacao_valor: "0",
      conta_recebido: "0.00",
      conta_status: "aberto",
      pedido_pago: "0.00",
      pedido_status: "aberto",
      movimentos: 0,
      caixa_valor: "0",
    });
    const chave = await pool.query(
      "SELECT count(*)::int AS c FROM pagamentos_recebimentos WHERE chave_idempotencia = 'recebimento-real-rollback'",
    );
    assert.equal(chave.rows[0].c, 0);

    await pool.query("DROP TRIGGER falha_historico_recebimento ON pedido_historico");
    await pool.query("DROP FUNCTION falhar_historico_recebimento()");
    const repeticao = await confirmarRecebimento({
      empresaId: 1, pedidoId: 10, valor: "40.00", formaPagamento: "Dinheiro",
      chaveIdempotencia: "recebimento-real-rollback", usuarioId: 7, origem: "pedido",
    });
    assert.equal(repeticao.jaExistia, false);
  } finally {
    await pool.end();
  }
});
