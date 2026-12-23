/**
 * CG-NFCE-65-12C — persistência histórica de pagamentos e troco em PostgreSQL isolado.
 * Nunca escreve no banco oficial cds_Grafica.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;
const tempUrlEnv = process.env.NFCE6512C_TEMP_DATABASE_URL || process.env.PDV10_TEMP_DATABASE_URL || null;
const migrationDir = resolve(rootDir, "src/db/migrations");
const colunasNovas = ["ordem", "troco", "valor_recebido"];

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function assertNaoOficial(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) assert.notEqual(databaseName, nomeBanco(officialUrl));
}

function lerSenhaPgpass(user, database) {
  const caminho = process.env.APPDATA
    ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf")
    : null;
  if (!caminho || !existsSync(caminho)) return null;
  const linhas = readFileSync(caminho, "utf8").split(/\r?\n/);
  for (const linha of linhas) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const hostOk = partes[0] === "*" || partes[0] === "127.0.0.1" || partes[0] === "localhost";
    const portaOk = partes[1] === "*" || partes[1] === "5432";
    const dbOk = partes[2] === "*" || partes[2] === database || partes[2] === "cds_Grafica";
    const userOk = partes[3] === "*" || partes[3] === user;
    if (hostOk && portaOk && dbOk && userOk) return partes.slice(4).join(":");
  }
  return null;
}

function urlAdminLocal() {
  if (process.env.INSTALACAO02_ADMIN_URL) return process.env.INSTALACAO02_ADMIN_URL;
  if (process.env.PDV10_ADMIN_URL) return process.env.PDV10_ADMIN_URL;
  const senha = lerSenhaPgpass("postgres", "postgres");
  if (!senha) return null;
  return `postgresql://postgres:${encodeURIComponent(senha)}@127.0.0.1:5432/postgres`;
}

async function criarBancoDescartavel() {
  if (tempUrlEnv) {
    const nome = nomeBanco(tempUrlEnv);
    assertNaoOficial(nome);
    return { ok: true, url: tempUrlEnv, nome, admin: null, criado: false };
  }
  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return { ok: false, reason: "Sem URL de banco descartável ou credencial local CREATEDB." };
  }
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado." };
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  try {
    await admin.connect();
    const priv = await admin.query(
      "SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
    );
    if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
      await admin.end();
      return { ok: false, reason: "role admin sem CREATEDB/superuser." };
    }
    const databaseName = `cds_nfce6512c_${randomBytes(6).toString("hex")}`;
    assertNaoOficial(databaseName);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { ok: true, url: testUrl.toString(), nome: databaseName, admin, criado: true };
  } catch (error) {
    try {
      await admin.end();
    } catch {
      /* ignore */
    }
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

function listarMigrations() {
  return readdirSync(migrationDir).filter((nome) => nome.endsWith(".sql")).sort();
}

async function aplicarMigrations(client, nomes) {
  for (const nome of nomes) {
    await client.query(readFileSync(resolve(migrationDir, nome), "utf8"));
  }
}

async function estadoOficial() {
  if (!officialUrl) return null;
  assert.equal(nomeBanco(officialUrl), "cds_Grafica");
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const db = await client.query("SELECT current_database() AS n");
    assert.equal(db.rows[0].n, "cds_Grafica");
    const journal = await client.query(
      "SELECT migration_name FROM cds_schema_migrations ORDER BY migration_name",
    );
    const colunasF12 = await client.query(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND ((table_name = 'empresas' AND column_name = 'f12_erp_ativo')
           OR (table_name = 'pdv_terminais' AND column_name = 'f12_ativo')
           OR (table_name = 'itens' AND column_name = 'fiscal_para_pdv')
           OR (table_name = 'venda_itens' AND column_name = 'fiscal_para_pdv_snapshot'))
       ORDER BY table_name, column_name`,
    );
    const recebimentos = await client.query("SELECT count(*)::int AS n FROM pagamentos_recebimentos");
    await client.query("ROLLBACK");
    return {
      database: db.rows[0].n,
      migrations: journal.rows.map((row) => row.migration_name),
      colunasF12: colunasF12.rows.map((row) => `${row.table_name}.${row.column_name}`),
      recebimentos: recebimentos.rows[0].n,
    };
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(`
    INSERT INTO empresas (razao_social) VALUES ('Lab 12C'), ('Outra 12C')
  `);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES
      (1, 'Operador 1', 'op1-6512c@local.test', 'hash', 'operador', true),
      (2, 'Operador 2', 'op2-6512c@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor 1', true), (2, 'Consumidor 2', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta, saldo_estoque,
      ncm, cfop, natureza_fiscal, cst, csosn
    ) VALUES
      (1, 'PAP-25', 'Caderno', true, 'produto', 'un', 25.00, true, true, 99, '48201000', '5102', 'mercadoria', '00', '102'),
      (1, 'PAP-15', 'Caneta', true, 'produto', 'un', 15.00, true, true, 99, '96081000', '5102', 'mercadoria', '00', '102'),
      (2, 'PAP-2', 'Outro', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria', '00', '102')
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES (1, 'T1', 'Terminal 1', true), (2, 'T2', 'Terminal 2', true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura, f12_ativo)
    VALUES (1, 1, 1, 'aberta', 0, false), (2, 2, 2, 'aberta', 0, false)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 40.0000, 0, 0),
      (1, 'produto_comercial', 2, 40.0000, 0, 0),
      (2, 'produto_comercial', 3, 40.0000, 0, 0)
  `);
}

async function inserirPagamentoHistorico(client) {
  const venda = await client.query(`
    INSERT INTO vendas (
      empresa_id, pedido_id, numero, cliente_id, usuario_id, origem, status,
      pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
      cliente_nome_snapshot, subtotal_snapshot, desconto_snapshot, acrescimo_snapshot,
      total_snapshot, total_pago_snapshot, saldo_pendente_snapshot, chave_importacao,
      fiscal_status, emitir_fiscal
    ) VALUES (
      1, NULL, 1, 1, 1, 'pdv', 'confirmada',
      0, 'pdv', 'n/a',
      'Consumidor 1', 25, 0, 0,
      25, 25, 0, 'nfce6512c-antiga',
      'nao_emitido', false
    ) RETURNING id
  `);
  await client.query(
    `INSERT INTO pagamentos_recebimentos (
      empresa_id, pedido_id, venda_id, valor, forma_pagamento, status,
      chave_idempotencia, usuario_id, origem, confirmado_em
    ) VALUES (
      1, NULL, $1, 25.00, 'Dinheiro', 'CONFIRMADO',
      'nfce6512c-antiga:pag:1', 1, 'pdv', now()
    )`,
    [venda.rows[0].id],
  );
  return venda.rows[0].id;
}

async function pagamentosDaVenda(client, vendaId) {
  const result = await client.query(
    `SELECT empresa_id, venda_id, forma_pagamento, valor::text AS valor,
            valor_recebido::text AS valor_recebido, troco::text AS troco, ordem
     FROM pagamentos_recebimentos
     WHERE venda_id = $1
     ORDER BY ordem NULLS LAST, id`,
    [vendaId],
  );
  return result.rows;
}

test("CG-NFCE-65-12C PostgreSQL isolado: pagamentos, troco e ordem", async (t) => {
  const oficialAntes = await estadoOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.migrations.includes("0026_f12_persistencia_independente.sql"), false);
    assert.equal(oficialAntes.migrations.includes("0027_cg_f12_06_item_elegibilidade_fiscal.sql"), false);
    assert.deepEqual(oficialAntes.colunasF12, []);
  }

  const migrations = listarMigrations();
  assert.ok(migrations.includes("0024_pagamento_recebido_troco_ordem.sql"));
  assert.ok(migrations.includes("0027_cg_f12_06_item_elegibilidade_fiscal.sql"));

  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok && !provisionado.url) {
    t.diagnostic(`IMPEDIMENTO PostgreSQL isolado: ${provisionado.reason}`);
    assert.fail(`IMPEDIMENTO: prova PostgreSQL real isolada indisponível. ${provisionado.reason}`);
  }

  const connectionString = provisionado.url;
  const databaseName = provisionado.nome;
  assertNaoOficial(databaseName);
  const client = new pg.Client({ connectionString });
  let poolEncerrado = false;

  try {
    await client.connect();
    assert.equal((await client.query("SELECT current_database() AS name")).rows[0].name, databaseName);

    const anteriores = migrations.filter((nome) => nome < "0024_pagamento_recebido_troco_ordem.sql");
    await aplicarMigrations(client, anteriores);
    await seed(client);
    const vendaAntigaId = await inserirPagamentoHistorico(client);
    await aplicarMigrations(client, ["0024_pagamento_recebido_troco_ordem.sql"]);
    await aplicarMigrations(
      client,
      migrations.filter((nome) => nome >= "0025_cg_estoque_10_requisicoes_reposicao.sql"),
    );
    // CG-PRODUTO-01 — itens.fiscal_para_pdv não é mais lido na finalização.
    await client.query("UPDATE pdv_terminais SET f12_ativo = false");

    const antiga = await pagamentosDaVenda(client, vendaAntigaId);
    assert.equal(antiga.length, 1);
    assert.equal(antiga[0].valor_recebido, null);
    assert.equal(antiga[0].troco, null);
    assert.equal(antiga[0].ordem, null);

    const colunas = await client.query(
      `SELECT column_name, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pagamentos_recebimentos'
         AND column_name = ANY($1::text[])
       ORDER BY column_name`,
      [colunasNovas],
    );
    assert.deepEqual(colunas.rows.map((row) => row.column_name), colunasNovas);
    for (const coluna of colunas.rows) {
      assert.equal(coluna.is_nullable, "YES");
      assert.equal(coluna.column_default, null);
    }

    process.env.DATABASE_URL = connectionString;
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const dbmod = await import("../src/db/index.ts");
    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const entrada = (extra) => ({
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "25.00", valorEntregue: "30.00" }],
      ...extra,
    });

    const dinheiro = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6512c-dinheiro" }));
    assert.equal(dinheiro.resultado.troco, "5.00");
    assert.equal(dinheiro.resultado.fiscalStatus, "nao_emitido");
    assert.deepEqual(await pagamentosDaVenda(client, dinheiro.resultado.vendaId), [{
      empresa_id: 1,
      venda_id: dinheiro.resultado.vendaId,
      forma_pagamento: "Dinheiro",
      valor: "25.00",
      valor_recebido: "30.00",
      troco: "5.00",
      ordem: 1,
    }]);
    const caixaDinheiro = await client.query(
      "SELECT valor::text AS valor FROM movimentos_caixa WHERE venda_id = $1",
      [dinheiro.resultado.vendaId],
    );
    assert.equal(caixaDinheiro.rows.length, 1);
    assert.equal(Number(caixaDinheiro.rows[0].valor), 25);

    const repetida = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6512c-dinheiro" }));
    assert.equal(repetida.idempotente, true);
    assert.equal((await pagamentosDaVenda(client, dinheiro.resultado.vendaId)).length, 1);

    const semRecebido = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6512c-sem-recebido",
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "25.00" }],
    }));
    const linhaSemRecebido = await pagamentosDaVenda(client, semRecebido.resultado.vendaId);
    assert.equal(linhaSemRecebido[0].valor, "25.00");
    assert.equal(linhaSemRecebido[0].valor_recebido, null);
    assert.equal(linhaSemRecebido[0].troco, "0.00");

    const pix = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6512c-pix",
      pagamentos: [{ formaPagamento: "PIX", valor: "25.00" }],
    }));
    assert.deepEqual((await pagamentosDaVenda(client, pix.resultado.vendaId))[0], {
      empresa_id: 1,
      venda_id: pix.resultado.vendaId,
      forma_pagamento: "PIX",
      valor: "25.00",
      valor_recebido: "25.00",
      troco: "0.00",
      ordem: 1,
    });

    const cartao = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6512c-cartao",
      pagamentos: [{ formaPagamento: "Cartão de crédito", valor: "25.00" }],
    }));
    const linhaCartao = (await pagamentosDaVenda(client, cartao.resultado.vendaId))[0];
    assert.equal(linhaCartao.valor_recebido, "25.00");
    assert.equal(linhaCartao.troco, "0.00");

    const multiplo = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6512c-multiplo",
      itens: [{ produtoId: 1, quantidade: "1" }, { produtoId: 2, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "15.00" },
        { formaPagamento: "Dinheiro", valor: "25.00", valorEntregue: "30.00" },
      ],
    }));
    assert.equal(multiplo.resultado.total, "40.00");
    assert.deepEqual(await pagamentosDaVenda(client, multiplo.resultado.vendaId), [
      {
        empresa_id: 1,
        venda_id: multiplo.resultado.vendaId,
        forma_pagamento: "PIX",
        valor: "15.00",
        valor_recebido: "15.00",
        troco: "0.00",
        ordem: 1,
      },
      {
        empresa_id: 1,
        venda_id: multiplo.resultado.vendaId,
        forma_pagamento: "Dinheiro",
        valor: "25.00",
        valor_recebido: "30.00",
        troco: "5.00",
        ordem: 2,
      },
    ]);

    const doisDinheiros = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6512c-dois-dinheiros",
      itens: [{ produtoId: 1, quantidade: "1" }, { produtoId: 2, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "15.00", valorEntregue: "20.00" },
        { formaPagamento: "Dinheiro", valor: "25.00", valorEntregue: "40.00" },
      ],
    }));
    const linhasDinheiro = await pagamentosDaVenda(client, doisDinheiros.resultado.vendaId);
    assert.equal(linhasDinheiro[0].troco, "5.00");
    assert.equal(linhasDinheiro[0].valor_recebido, "20.00");
    assert.equal(linhasDinheiro[0].ordem, 1);
    assert.equal(linhasDinheiro[1].troco, "15.00");
    assert.equal(linhasDinheiro[1].valor_recebido, "40.00");
    assert.equal(linhasDinheiro[1].ordem, 2);

    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "nfce6512c-parcial",
        pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
      })),
      (error) => error instanceof ErroPdvFinalizacao && error.codigo === "PAGAMENTOS_DIVERGENTES",
    );

    const recebimentosAntes = await client.query("SELECT count(*)::int AS n FROM pagamentos_recebimentos");
    await client.query(`
      CREATE OR REPLACE FUNCTION nfce6512c_fail_movimento() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'nfce6512c_falha_induzida';
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER nfce6512c_fail_movimento
        BEFORE INSERT ON movimentos_caixa
        FOR EACH ROW EXECUTE PROCEDURE nfce6512c_fail_movimento();
    `);
    await assert.rejects(() => finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6512c-falha" })));
    await client.query("DROP TRIGGER nfce6512c_fail_movimento ON movimentos_caixa");
    const recebimentosDepois = await client.query("SELECT count(*)::int AS n FROM pagamentos_recebimentos");
    assert.equal(recebimentosDepois.rows[0].n, recebimentosAntes.rows[0].n);
    const falha = await client.query(
      "SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = 'nfce6512c-falha'",
    );
    assert.equal(falha.rows[0].n, 0);

    const outra = await finalizarVendaPdv(deps, {
      empresaId: 2,
      operadorId: 2,
      terminalId: 2,
      caixaSessaoId: 2,
      itens: [{ produtoId: 3, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
      idempotencyKey: "nfce6512c-empresa-2",
    });
    const pagamentoOutra = await pagamentosDaVenda(client, outra.resultado.vendaId);
    assert.equal(pagamentoOutra[0].empresa_id, 2);
    assert.equal(pagamentoOutra[0].valor, "10.00");
    const cruzado = await client.query(
      "SELECT count(*)::int AS n FROM pagamentos_recebimentos WHERE venda_id = $1 AND empresa_id = 1",
      [outra.resultado.vendaId],
    );
    assert.equal(cruzado.rows[0].n, 0);

    await client.query("UPDATE pdv_caixa_sessoes SET f12_ativo = true WHERE id = 1");
    const legadoIgnorado = await finalizarVendaPdv(
      deps,
      entrada({ idempotencyKey: "nfce6512c-f12-legado" }),
    );
    assert.equal(legadoIgnorado.resultado.fiscalStatus, "nao_emitido");
    await client.query("UPDATE pdv_caixa_sessoes SET f12_ativo = false WHERE id = 1");
    const f12DaVenda = await client.query(
      "SELECT f12_ativo_snapshot FROM vendas WHERE id = $1",
      [legadoIgnorado.resultado.vendaId],
    );
    assert.equal(f12DaVenda.rows[0].f12_ativo_snapshot, false);

    const snapshot = await client.query(
      `SELECT v.fiscal_status, v.f12_ativo_snapshot, i.ncm_snapshot, i.cst_snapshot, i.csosn_snapshot
       FROM vendas v
       JOIN venda_itens i ON i.venda_id = v.id
       WHERE v.id = $1`,
      [dinheiro.resultado.vendaId],
    );
    assert.equal(snapshot.rows[0].fiscal_status, "nao_emitido");
    assert.equal(snapshot.rows[0].f12_ativo_snapshot, false);
    assert.equal(snapshot.rows[0].ncm_snapshot, "48201000");
    assert.equal(snapshot.rows[0].cst_snapshot, "00");
    assert.equal(snapshot.rows[0].csosn_snapshot, "102");

    const documentos = await client.query("SELECT count(*)::int AS n FROM documentos_fiscais");
    assert.equal(documentos.rows[0].n, 0);

    await dbmod.pool.end();
    poolEncerrado = true;
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
    if (!poolEncerrado) {
      try {
        const dbmod = await import("../src/db/index.ts");
        await dbmod.pool.end();
      } catch {
        /* ignore */
      }
    }
    if (provisionado.criado && provisionado.admin) {
      try {
        await provisionado.admin.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
          [databaseName],
        );
        await provisionado.admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      } finally {
        await provisionado.admin.end();
      }
    }
  }

  const oficialDepois = await estadoOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois.migrations, oficialAntes.migrations);
    assert.deepEqual(oficialDepois.colunasF12, oficialAntes.colunasF12);
    assert.equal(oficialDepois.recebimentos, oficialAntes.recebimentos);
  }
});
