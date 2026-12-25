/**
 * CG-NFCE65 G2.2 — classificação consistente da finalização à composição.
 * PostgreSQL descartável. Sem cds_Grafica, sem migration oficial e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const saida = resolve(rootDir, "docs/auditoria/nfce65-g22");

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function assertNaoOficial(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) assert.notEqual(databaseName, nomeBanco(officialUrl));
}

function lerSenhaPgpass(user) {
  const caminho = process.env.APPDATA ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf") : null;
  if (!caminho || !existsSync(caminho)) return null;
  for (const linha of readFileSync(caminho, "utf8").split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const [host, porta, db, usuario] = partes;
    const senha = partes.slice(4).join(":");
    if ((host === "*" || host === "127.0.0.1" || host === "localhost")
      && (porta === "*" || porta === "5432")
      && (db === "*" || db === "postgres" || db === "cds_Grafica")
      && (usuario === "*" || usuario === user)) return senha;
  }
  return null;
}

function urlAdminLocal() {
  if (process.env.INSTALACAO02_ADMIN_URL) return process.env.INSTALACAO02_ADMIN_URL;
  if (process.env.PDV10_ADMIN_URL) return process.env.PDV10_ADMIN_URL;
  const senha = lerSenhaPgpass("postgres");
  if (!senha) return null;
  return `postgresql://postgres:${encodeURIComponent(senha)}@127.0.0.1:5432/postgres`;
}

async function snapshotOficial() {
  if (!officialUrl) return null;
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    const tabelas = await client.query(`
      select table_name from information_schema.tables
      where table_schema = 'public'
        and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
    `);
    await client.query("ROLLBACK");
    return {
      journal: journal.rows.map((row) => row.migration_name),
      tabelasNfce: tabelas.rows.map((row) => row.table_name),
    };
  } finally {
    await client.end();
  }
}

async function criarBancoDescartavel() {
  const adminUrl = urlAdminLocal();
  if (!adminUrl) return { ok: false, reason: "Sem credencial local para criar banco PostgreSQL descartável." };
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado." };
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  try {
    await admin.connect();
    const priv = await admin.query("SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user");
    if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
      await admin.end();
      return { ok: false, reason: "role admin sem CREATEDB/superuser." };
    }
    const databaseName = `cds_nfce65g22_${randomBytes(6).toString("hex")}`;
    assertNaoOficial(databaseName);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { ok: true, url: testUrl.toString(), nome: databaseName, admin, criado: true };
  } catch (error) {
    try { await admin.end(); } catch { /* ignore */ }
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

function aplicarSchema(databaseUrl) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      process.execPath,
      ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nomeBanco(databaseUrl)],
      { cwd: rootDir, env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 800)}`));
    });
  });
}

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('G22 Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'g22@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo, unidade_comercial,
      preco_venda, ativo, permite_venda_direta, saldo_estoque,
      ncm, cfop, natureza_fiscal, csosn, origem_mercadoria
    ) VALUES
      (1, 'G22-DUAL', 'Dual', true, 'produto', 'un', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0'),
      (1, 'G22-FIS', 'So fiscal', true, 'produto', 'un', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0'),
      (1, 'G22-LIM', 'Limite fiscal', true, 'produto', 'un', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0')
  `);
  await client.query(`INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo) VALUES (1, 'T1', 'Terminal 1', true)`);
  await client.query(`UPDATE pdv_terminais SET f12_ativo = true`);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES
      (1, 'produto_acabado', 'fiscal', 1, 20.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 2, 5.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 3, 1.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 20.0000, 0, 1),
      (1, 'produto_comercial', 3, 5.0000, 0, 1)
  `);
}

test("G2.2 mantém classificação consistente em F12 ON/OFF e checkbox marcado/desmarcado", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok) {
    assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${provisionado.reason} Não declarar PASS.`);
  }
  assertNaoOficial(provisionado.nome);
  const client = new pg.Client({ connectionString: provisionado.url });
  let poolEncerrado = false;

  try {
    await aplicarSchema(provisionado.url);
    await client.connect();
    assert.equal((await client.query("SELECT current_database() AS name")).rows[0].name, provisionado.nome);
    await seed(client);

    process.env.DATABASE_URL = provisionado.url;
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { classificarComposicaoVendaNfce65 } = await import("../src/lib/nfce65/composicao-venda.ts");
    const pool = new pg.Pool({ connectionString: provisionado.url });
    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const entrada = (extra = {}) => ({
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      idempotencyKey: `g22-${randomBytes(4).toString("hex")}`,
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
      ...extra,
    });
    const cadeia = async (vendaId) => {
      const venda = await client.query(
        `SELECT emitir_fiscal, fiscal_status, f12_ativo_snapshot FROM vendas WHERE id = $1`,
        [vendaId],
      );
      const parcela = await client.query(
        `SELECT detalhe_calculo_snapshot->'parcelaVenda' AS p FROM venda_itens WHERE venda_id = $1`,
        [vendaId],
      );
      const evento = await client.query(
        `SELECT payload FROM venda_eventos WHERE venda_id = $1 AND tipo = 'finalizacao_comercial'`,
        [vendaId],
      );
      const composicao = await classificarComposicaoVendaNfce65({
        databaseUrl: provisionado.url,
        pool,
        empresaId: 1,
        vendaId,
      });
      return {
        emitirFiscal: venda.rows[0].emitir_fiscal,
        fiscalStatus: venda.rows[0].fiscal_status,
        f12: venda.rows[0].f12_ativo_snapshot,
        parcela: parcela.rows[0].p,
        escolha: evento.rows[0].payload.classificarVendaComoFiscal,
        emitirFiscalEvento: evento.rows[0].payload.emitirFiscal,
        composicao,
      };
    };
    const saldo = async (tabela, itemId) => {
      const r = await client.query(`SELECT saldo::text AS s FROM ${tabela} WHERE item_id = $1`, [itemId]);
      return r.rows[0]?.s ?? null;
    };
    const evidencias = {};

    const fiscalAntesOff = await saldo("estoque_saldos", 1);
    const gerencialAntesOff = await saldo("estoque_gerencial_saldos", 1);
    const dinheiroOff = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "g22-f12on-cash-off" }));
    const cadeiaOff = await cadeia(dinheiroOff.resultado.vendaId);
    assert.equal(cadeiaOff.escolha, false);
    assert.equal(cadeiaOff.parcela.quantidadeFiscal, "0.0000");
    assert.equal(cadeiaOff.parcela.quantidadeNaoFiscal, "1.0000");
    assert.equal(cadeiaOff.emitirFiscal, false);
    assert.equal(cadeiaOff.emitirFiscalEvento, false);
    assert.equal(cadeiaOff.fiscalStatus, "nao_aplicavel");
    assert.equal(cadeiaOff.composicao.totalFiscal, "0.00");
    assert.equal(cadeiaOff.composicao.totalGerencial, "10.00");
    assert.equal(cadeiaOff.composicao.recebimentosClassificados[0].tipoRecebimento, "nao_fiscal");
    assert.equal(await saldo("estoque_saldos", 1), fiscalAntesOff);
    assert.equal(Number(await saldo("estoque_gerencial_saldos", 1)), Number(gerencialAntesOff) - 1);
    evidencias.f12OnCashOff = {
      parcela: cadeiaOff.parcela,
      emitirFiscal: cadeiaOff.emitirFiscal,
      totalFiscal: cadeiaOff.composicao.totalFiscal,
      recebimento: cadeiaOff.composicao.recebimentosClassificados[0].tipoRecebimento,
    };

    const fiscalAntesOn = await saldo("estoque_saldos", 1);
    const dinheiroOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g22-f12on-cash-on",
      classificarVendaComoFiscal: true,
    }));
    const cadeiaOn = await cadeia(dinheiroOn.resultado.vendaId);
    assert.equal(cadeiaOn.escolha, true);
    assert.equal(cadeiaOn.parcela.quantidadeFiscal, "1.0000");
    assert.equal(cadeiaOn.emitirFiscal, true);
    assert.equal(cadeiaOn.fiscalStatus, "pendente");
    assert.equal(cadeiaOn.composicao.totalFiscal, "10.00");
    assert.equal(cadeiaOn.composicao.recebimentosClassificados[0].tipoRecebimento, "fiscal");
    assert.equal(Number(await saldo("estoque_saldos", 1)), Number(fiscalAntesOn) - 1);
    evidencias.f12OnCashOn = {
      parcela: cadeiaOn.parcela,
      emitirFiscal: cadeiaOn.emitirFiscal,
      totalFiscal: cadeiaOn.composicao.totalFiscal,
    };

    const limitado = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g22-f12on-cash-limite",
      itens: [{ produtoId: 3, quantidade: "3" }],
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "20.00" },
      ],
      classificarVendaComoFiscal: true,
    }));
    const cadeiaLimite = await cadeia(limitado.resultado.vendaId);
    assert.equal(cadeiaLimite.parcela.quantidadeFiscal, "1.0000");
    assert.equal(cadeiaLimite.parcela.quantidadeNaoFiscal, "2.0000");
    assert.equal(cadeiaLimite.emitirFiscal, true);
    assert.equal(cadeiaLimite.composicao.totalFiscal, "10.00");
    assert.equal(cadeiaLimite.composicao.totalGerencial, "20.00");
    evidencias.f12OnCashLimiteFiscal = {
      parcela: cadeiaLimite.parcela,
      totalFiscal: cadeiaLimite.composicao.totalFiscal,
      totalGerencial: cadeiaLimite.composicao.totalGerencial,
    };

    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "g22-f12on-cash-so-fiscal",
        itens: [{ produtoId: 2, quantidade: "1" }],
      })),
      (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === "SALDO_INSUFICIENTE",
    );

    const mistaOff = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g22-f12on-misto-off",
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "4.00" },
        { formaPagamento: "PIX", valor: "6.00" },
      ],
    }));
    const cadeiaMistaOff = await cadeia(mistaOff.resultado.vendaId);
    assert.equal(cadeiaMistaOff.parcela.quantidadeFiscal, "1.0000");
    assert.equal(cadeiaMistaOff.emitirFiscal, true);
    assert.equal(cadeiaMistaOff.composicao.lacunaMistoDesmarcado, true);
    assert.equal(cadeiaMistaOff.composicao.politicaAplicada, "parcela_persistida");
    evidencias.f12OnMistoOff = {
      parcela: cadeiaMistaOff.parcela,
      politica: cadeiaMistaOff.composicao.politicaAplicada,
      lacuna: true,
    };

    await client.query(`UPDATE pdv_terminais SET f12_ativo = false WHERE id = 1`);
    const f12OffCashOff = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "g22-f12off-cash-off" }));
    const cadeiaF12Off = await cadeia(f12OffCashOff.resultado.vendaId);
    assert.equal(cadeiaF12Off.f12, false);
    assert.equal(cadeiaF12Off.parcela.quantidadeFiscal, "0.0000");
    assert.equal(cadeiaF12Off.emitirFiscal, false);
    assert.equal(cadeiaF12Off.fiscalStatus, "nao_emitido");
    assert.equal(cadeiaF12Off.composicao.totalFiscal, "0.00");
    evidencias.f12OffCashOff = {
      parcela: cadeiaF12Off.parcela,
      emitirFiscal: cadeiaF12Off.emitirFiscal,
      fiscalStatus: cadeiaF12Off.fiscalStatus,
    };

    const f12OffCashOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g22-f12off-cash-on",
      classificarVendaComoFiscal: true,
    }));
    const cadeiaF12OffOn = await cadeia(f12OffCashOn.resultado.vendaId);
    assert.equal(cadeiaF12OffOn.escolha, true);
    assert.equal(cadeiaF12OffOn.f12, false);
    assert.equal(cadeiaF12OffOn.emitirFiscal, false);
    assert.equal(cadeiaF12OffOn.fiscalStatus, "nao_emitido");
    evidencias.f12OffCashOn = {
      escolha: true,
      emitirFiscal: cadeiaF12OffOn.emitirFiscal,
      fiscalStatus: cadeiaF12OffOn.fiscalStatus,
      parcela: cadeiaF12OffOn.parcela,
    };

    await mkdir(saida, { recursive: true });
    await writeFile(resolve(saida, "evidencias.json"), `${JSON.stringify({
      banco: provisionado.nome,
      evidencias,
    }, null, 2)}\n`);
    t.diagnostic("evidências em docs/auditoria/nfce65-g22/evidencias.json");

    await pool.end();
    const dbmod = await import("../src/db/index.ts");
    await dbmod.pool.end();
    poolEncerrado = true;
  } finally {
    if (!poolEncerrado) {
      try {
        const dbmod = await import("../src/db/index.ts");
        await dbmod.pool.end();
      } catch { /* ignore */ }
    }
    try { await client.end(); } catch { /* ignore */ }
    if (provisionado.criado && provisionado.admin) {
      try {
        await provisionado.admin.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [provisionado.nome],
        );
        await provisionado.admin.query(`DROP DATABASE IF EXISTS "${provisionado.nome}"`);
      } finally {
        await provisionado.admin.end();
      }
    }
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
    assert.equal(oficialDepois.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.deepEqual([...oficialDepois.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
  }
});
