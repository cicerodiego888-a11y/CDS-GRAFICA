/**
 * CG-PDV-10 — prova transacional no PostgreSQL isolado com o motor real.
 * Nunca escreve no banco oficial cds_Grafica.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;
const tempUrlEnv = process.env.PDV10_TEMP_DATABASE_URL || null;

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
    const host = partes[0];
    const porta = partes[1];
    const db = partes[2];
    const usuario = partes[3];
    const senha = partes.slice(4).join(":");
    const hostOk = host === "*" || host === "127.0.0.1" || host === "localhost";
    const portaOk = porta === "*" || porta === "5432";
    const dbOk = db === "*" || db === database || db === "cds_Grafica";
    const userOk = usuario === "*" || usuario === user;
    if (hostOk && portaOk && dbOk && userOk) return senha;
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
    return { url: tempUrlEnv, nome, admin: null, criado: false };
  }

  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return {
      ok: false,
      reason:
        "Sem PDV10_TEMP_DATABASE_URL, INSTALACAO02_ADMIN_URL ou credencial local CREATEDB. Role app não cria banco.",
    };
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
    const databaseName = `cds_pdv10_${randomBytes(6).toString("hex")}`;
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

function aplicarSchema(databaseUrl) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nomeBanco(databaseUrl)], {
      cwd: rootDir,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 500)}`));
    });
  });
}

async function snapshotOficial() {
  if (!officialUrl) return null;
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    const db = await client.query("select current_database() as n");
    assert.equal(db.rows[0].n, nomeBanco(officialUrl));
    const vendas = await client.query(
      "select count(*)::int as n from vendas where chave_importacao like 'empresa:%:pdv:pdv10-%'",
    );
    return { vendasPdv10: vendas.rows[0].n };
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('PDV10 Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'pdv10@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, codigo_barras, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta, saldo_estoque
    ) VALUES
      (1, 'PAP-1', '7891000000011', 'Caneta', true, 'produto', 'un', 2.50, true, true, 99),
      (1, 'GRAF-1', NULL, 'Banner', false, 'produto_grafico', 'un', 80.00, true, true, 99),
      (1, 'SRV-1', NULL, 'Arte', false, 'servico', 'serv', 100.00, true, true, 0),
      (1, 'OFF-1', NULL, 'Inativo', true, 'produto', 'un', 1.00, false, true, 10),
      (1, 'NV-1', NULL, 'Nao vendavel', true, 'produto', 'un', 1.00, true, false, 10)
  `);
  // CG-PRODUTO-01 — itens.fiscal_para_pdv não é mais lido; a origem do
  // estoque deriva dos saldos reais (somente gerencial seedado abaixo).
  await client.query(`
    INSERT INTO materiais (empresa_id, codigo, nome, unidade, saldo, ativo)
    VALUES (1, 'INS-1', 'Papel sulfite', 'fl', 50, true)
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES (1, 'T1', 'Terminal 1', true), (1, 'T2', 'Terminal 2', false)
  `);
  await client.query("UPDATE pdv_terminais SET f12_ativo = false");
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 40.0000, 0, 0),
      (1, 'produto_grafico', 2, 5.0000, 0, 0),
      (1, 'produto_comercial', 4, 10.0000, 0, 0),
      (1, 'produto_comercial', 5, 10.0000, 0, 0)
  `);
}

test("CG-PDV-10 PostgreSQL isolado: motor real, COMMIT, ROLLBACK, idempotência e concorrência", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok && !provisionado.url) {
    t.diagnostic(`IMPEDIMENTO PostgreSQL isolado: ${provisionado.reason}`);
    assert.fail(
      `IMPEDIMENTO: prova PostgreSQL real isolada indisponível. ${provisionado.reason} Não declarar PASS.`,
    );
  }

  const connectionString = provisionado.url;
  const databaseName = provisionado.nome;
  assertNaoOficial(databaseName);

  const client = new pg.Client({ connectionString });
  let poolEncerrado = false;

  try {
    await aplicarSchema(connectionString);
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, databaseName);
    assertNaoOficial(identidade.rows[0].name);

    await seed(client);

    process.env.DATABASE_URL = connectionString;
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import(
      "../src/lib/pdv-venda-finalizar.ts"
    );
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const dbmod = await import("../src/db/index.ts");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };

    const entradaBase = (extra = {}) => ({
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      idempotencyKey: "pdv10-base",
      itens: [{ produtoId: 1, quantidade: "2", precoUnitario: "0.01", total: "0.02" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00", valorEntregue: "10.00" }],
      ...extra,
    });

    const saldoDe = async (itemId, grupo) => {
      const r = await client.query(
        `SELECT saldo::text AS saldo FROM estoque_gerencial_saldos
         WHERE item_id = $1 AND grupo_catalogo = $2`,
        [itemId, grupo],
      );
      return r.rows[0]?.saldo ?? null;
    };

    // 1 + 5 + 11 + 16: papelaria, baixa gerencial, preço adulterado ignorado, troco
    const papelaria = await finalizarVendaPdv(deps, entradaBase({ idempotencyKey: "pdv10-papelaria" }));
    assert.equal(papelaria.idempotente, false);
    assert.equal(papelaria.resultado.total, "5.00");
    assert.equal(papelaria.resultado.itens[0].precoUnitario, "2.50");
    assert.equal(papelaria.resultado.itens[0].origemCatalogo, "produto_comercial");
    assert.equal(papelaria.resultado.troco, "5.00");
    assert.equal(papelaria.resultado.fiscalStatus, "nao_emitido");
    assert.equal(await saldoDe(1, "produto_comercial"), "38.0000");
    const legado = await client.query("SELECT saldo_estoque::text AS s FROM itens WHERE id = 1");
    assert.equal(legado.rows[0].s, "99.0000");
    const fiscalDocs = await client.query("SELECT count(*)::int AS n FROM documentos_fiscais");
    assert.equal(fiscalDocs.rows[0].n, 0);
    const movFiscal = await client.query("SELECT count(*)::int AS n FROM movimentacoes_estoque");
    assert.equal(movFiscal.rows[0].n, 0);
    const caixaPapelaria = await client.query(
      "SELECT valor::text AS v FROM movimentos_caixa WHERE venda_id = $1",
      [papelaria.resultado.vendaId],
    );
    assert.equal(Number(caixaPapelaria.rows[0].v), 5);

    // 2: produto físico gráfico
    const grafico = await finalizarVendaPdv(
      deps,
      entradaBase({
        idempotencyKey: "pdv10-grafico",
        itens: [{ produtoId: 2, quantidade: "1" }],
        pagamentos: [{ formaPagamento: "PIX", valor: "80.00" }],
      }),
    );
    assert.equal(grafico.resultado.itens[0].origemCatalogo, "produto_grafico");
    assert.equal(await saldoDe(2, "produto_grafico"), "4.0000");

    // 3 + 4: serviço gráfico sem baixa
    const movAntesServico = await client.query(
      "SELECT count(*)::int AS n FROM estoque_gerencial_movimentos WHERE item_id = 3",
    );
    const servico = await finalizarVendaPdv(
      deps,
      entradaBase({
        idempotencyKey: "pdv10-servico",
        itens: [{ produtoId: 3, quantidade: "1" }],
        pagamentos: [{ forma: "Cartão de débito", valor: "100.00" }],
      }),
    );
    assert.equal(servico.resultado.itens[0].origemCatalogo, "servico_grafico");
    assert.equal(servico.resultado.baixasEstoque.length, 0);
    const movDepoisServico = await client.query(
      "SELECT count(*)::int AS n FROM estoque_gerencial_movimentos WHERE item_id = 3",
    );
    assert.equal(movDepoisServico.rows[0].n, movAntesServico.rows[0].n);

    // 6: estoque insuficiente
    await assert.rejects(
      () =>
        finalizarVendaPdv(
          deps,
          entradaBase({
            idempotencyKey: "pdv10-saldo",
            itens: [{ produtoId: 1, quantidade: "100" }],
            pagamentos: [{ formaPagamento: "Dinheiro", valor: "250.00" }],
          }),
        ),
      (e) => e instanceof ErroPdvFinalizacao && e.codigo === "SALDO_INSUFICIENTE",
    );
    assert.equal(await saldoDe(1, "produto_comercial"), "38.0000");

    // 7: inativo
    await assert.rejects(
      () =>
        finalizarVendaPdv(
          deps,
          entradaBase({
            idempotencyKey: "pdv10-inativo",
            itens: [{ produtoId: 4, quantidade: "1" }],
            pagamentos: [{ formaPagamento: "PIX", valor: "1.00" }],
          }),
        ),
      (e) => e instanceof ErroPdvFinalizacao && e.codigo === "PRODUTO_INDISPONIVEL",
    );

    await assert.rejects(
      () =>
        finalizarVendaPdv(
          deps,
          entradaBase({
            idempotencyKey: "pdv10-nao-venda",
            itens: [{ produtoId: 5, quantidade: "1" }],
            pagamentos: [{ formaPagamento: "PIX", valor: "1.00" }],
          }),
        ),
      (e) => e instanceof ErroPdvFinalizacao && e.codigo === "PRODUTO_INDISPONIVEL",
    );

    // 8: insumo
    const material = await client.query(
      "SELECT id FROM materiais WHERE id NOT IN (SELECT id FROM itens) LIMIT 1",
    );
    const insumoId = material.rows[0]?.id ?? 9999;
    await assert.rejects(
      () =>
        finalizarVendaPdv(
          deps,
          entradaBase({
            idempotencyKey: "pdv10-insumo",
            itens: [{ produtoId: insumoId, quantidade: "1" }],
            pagamentos: [{ formaPagamento: "PIX", valor: "1.00" }],
          }),
        ),
      (e) => e instanceof ErroPdvFinalizacao && e.codigo === "PRODUTO_AUSENTE",
    );

    // 9: caixa fechado
    await client.query("UPDATE pdv_caixa_sessoes SET status = 'fechada', fechado_em = now() WHERE id = 1");
    await assert.rejects(
      () => finalizarVendaPdv(deps, entradaBase({ idempotencyKey: "pdv10-caixa" })),
      (e) => e instanceof ErroPdvFinalizacao && e.codigo === "SESSAO_CAIXA_FECHADA",
    );
    await client.query("UPDATE pdv_caixa_sessoes SET status = 'aberta', fechado_em = NULL WHERE id = 1");

    // 10: terminal inativo
    await assert.rejects(
      () =>
        finalizarVendaPdv(
          deps,
          entradaBase({
            idempotencyKey: "pdv10-term",
            terminalId: 2,
            caixaSessaoId: 1,
          }),
        ),
      (e) =>
        e instanceof ErroPdvFinalizacao &&
        (e.codigo === "TERMINAL_INATIVO" || e.codigo === "CAIXA_TERMINAL_DIVERGENTE"),
    );
    await client.query("UPDATE pdv_terminais SET ativo = false WHERE id = 1");
    await assert.rejects(
      () => finalizarVendaPdv(deps, entradaBase({ idempotencyKey: "pdv10-term-off" })),
      (e) => e instanceof ErroPdvFinalizacao && e.codigo === "TERMINAL_INATIVO",
    );
    await client.query("UPDATE pdv_terminais SET ativo = true WHERE id = 1");

    // 12: falha após inserts → ROLLBACK integral
    const vendasAntesFail = await client.query("SELECT count(*)::int AS n FROM vendas");
    const recAntesFail = await client.query("SELECT count(*)::int AS n FROM pagamentos_recebimentos");
    const cxAntesFail = await client.query("SELECT count(*)::int AS n FROM movimentos_caixa");
    const saldoAntesFail = await saldoDe(1, "produto_comercial");
    await client.query(`
      CREATE OR REPLACE FUNCTION pdv10_fail_movimento() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'pdv10_falha_induzida';
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER pdv10_fail_movimento
        BEFORE INSERT ON movimentos_caixa
        FOR EACH ROW EXECUTE PROCEDURE pdv10_fail_movimento();
    `);
    await assert.rejects(() =>
      finalizarVendaPdv(deps, entradaBase({ idempotencyKey: "pdv10-rollback" })),
    );
    await client.query("DROP TRIGGER pdv10_fail_movimento ON movimentos_caixa");
    const vendasDepoisFail = await client.query("SELECT count(*)::int AS n FROM vendas");
    const recDepoisFail = await client.query("SELECT count(*)::int AS n FROM pagamentos_recebimentos");
    const cxDepoisFail = await client.query("SELECT count(*)::int AS n FROM movimentos_caixa");
    assert.equal(vendasDepoisFail.rows[0].n, vendasAntesFail.rows[0].n);
    assert.equal(recDepoisFail.rows[0].n, recAntesFail.rows[0].n);
    assert.equal(cxDepoisFail.rows[0].n, cxAntesFail.rows[0].n);
    assert.equal(await saldoDe(1, "produto_comercial"), saldoAntesFail);
    const rollbackKey = await client.query(
      "SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = 'pdv10-rollback'",
    );
    assert.equal(rollbackKey.rows[0].n, 0);

    // 13: idempotência mesmo payload
    const replay = await finalizarVendaPdv(deps, entradaBase({ idempotencyKey: "pdv10-papelaria" }));
    assert.equal(replay.idempotente, true);
    assert.equal(replay.resultado.vendaId, papelaria.resultado.vendaId);
    const vendasPapelaria = await client.query(
      "SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = 'pdv10-papelaria'",
    );
    assert.equal(vendasPapelaria.rows[0].n, 1);
    assert.equal(await saldoDe(1, "produto_comercial"), "38.0000");

    // 14: conflito de payload
    await assert.rejects(
      () =>
        finalizarVendaPdv(
          deps,
          entradaBase({
            idempotencyKey: "pdv10-papelaria",
            itens: [{ produtoId: 1, quantidade: "1" }],
            pagamentos: [{ formaPagamento: "Dinheiro", valor: "2.50" }],
          }),
        ),
      (e) => e instanceof ErroPdvFinalizacao && e.codigo === "IDEMPOTENCY_CONFLITO",
    );

    // 15: concorrência mesma chave não duplica
    const chaveConc = "pdv10-conc-idem";
    const payloadConc = entradaBase({
      idempotencyKey: chaveConc,
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "2.50" }],
    });
    const concorrentes = await Promise.allSettled([
      finalizarVendaPdv(deps, payloadConc),
      finalizarVendaPdv(deps, payloadConc),
    ]);
    const okConc = concorrentes.filter((r) => r.status === "fulfilled");
    assert.ok(okConc.length >= 1, "ao menos uma finalização concorrente deve concluir");
    const ids = new Set(
      okConc.map((r) => r.value.resultado.vendaId),
    );
    assert.equal(ids.size, 1);
    const nConc = await client.query(
      "SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = $1",
      [chaveConc],
    );
    assert.equal(nConc.rows[0].n, 1);

    // concorrência de estoque: saldo restante 37; duas vendas de 30 não podem ambas baixar
    await client.query(
      `UPDATE estoque_gerencial_saldos SET saldo = 3.0000
       WHERE item_id = 1 AND grupo_catalogo = 'produto_comercial'`,
    );
    const corridaEstoque = await Promise.allSettled([
      finalizarVendaPdv(
        deps,
        entradaBase({
          idempotencyKey: "pdv10-est-a",
          itens: [{ produtoId: 1, quantidade: "2" }],
          pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00" }],
        }),
      ),
      finalizarVendaPdv(
        deps,
        entradaBase({
          idempotencyKey: "pdv10-est-b",
          itens: [{ produtoId: 1, quantidade: "2" }],
          pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00" }],
        }),
      ),
    ]);
    const okEstoque = corridaEstoque.filter((r) => r.status === "fulfilled");
    const failEstoque = corridaEstoque.filter((r) => r.status === "rejected");
    assert.equal(okEstoque.length, 1);
    assert.equal(failEstoque.length, 1);
    assert.equal(failEstoque[0].reason.codigo, "SALDO_INSUFICIENTE");
    assert.equal(await saldoDe(1, "produto_comercial"), "1.0000");

    const commitFinal = await client.query(
      "SELECT count(*)::int AS n FROM vendas WHERE origem = 'pdv' AND status = 'confirmada'",
    );
    assert.ok(commitFinal.rows[0].n >= 4, "COMMIT deve persistir as vendas confirmadas");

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
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [databaseName],
        );
        await provisionado.admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      } finally {
        await provisionado.admin.end();
      }
    }
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.equal(oficialDepois.vendasPdv10, oficialAntes.vendasPdv10);
    assert.equal(oficialDepois.vendasPdv10, 0);
  }
});
