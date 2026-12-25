/**
 * CG-NFCE65 G2.1 — persistência e validação da classificação fiscal no PDV.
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
const saida = resolve(rootDir, "docs/auditoria/nfce65-g21");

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
    const databaseName = `cds_nfce65g21_${randomBytes(6).toString("hex")}`;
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
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('G21 Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'g21@local.test', 'hash', 'operador', true)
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
      (1, 'G21-UN', 'Item G21', true, 'produto', 'un', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0')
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
    VALUES (1, 'produto_acabado', 'fiscal', 1, 20.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES (1, 'produto_comercial', 1, 20.0000, 0, 1)
  `);
}

test("G2.1 persiste a escolha fiscal, valida no backend e preserva a composição da Etapa G", async (t) => {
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
      idempotencyKey: `g21-${randomBytes(4).toString("hex")}`,
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
      ...extra,
    });
    const escolhaDe = async (vendaId) => {
      const r = await client.query(
        `SELECT payload->>'classificarVendaComoFiscal' AS escolha
           FROM venda_eventos
          WHERE venda_id = $1 AND tipo = 'finalizacao_comercial'`,
        [vendaId],
      );
      return r.rows[0]?.escolha ?? null;
    };
    const parcelaDe = async (vendaId) => {
      const r = await client.query(
        `SELECT detalhe_calculo_snapshot->'parcelaVenda' AS p FROM venda_itens WHERE venda_id = $1`,
        [vendaId],
      );
      return r.rows[0].p;
    };
    const evidencias = {};

    const dinheiroOff = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "g21-dinheiro-off" }));
    assert.equal(await escolhaDe(dinheiroOff.resultado.vendaId), "false");
    const parcelaOff = await parcelaDe(dinheiroOff.resultado.vendaId);
    assert.equal(parcelaOff.quantidadeFiscal, "0.0000");
    assert.equal(parcelaOff.quantidadeNaoFiscal, "1.0000");
    const composicaoOff = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url,
      pool,
      empresaId: 1,
      vendaId: dinheiroOff.resultado.vendaId,
    });
    assert.equal(composicaoOff.classificarVendaComoFiscal, false);
    assert.equal(composicaoOff.politicaAplicada, "dinheiro_padrao_gerencial");
    assert.equal(composicaoOff.totalFiscal, "0.00");
    assert.equal(composicaoOff.totalGerencial, "10.00");
    evidencias.dinheiroOff = {
      persistido: false,
      parcelaBaixaFiscal: parcelaOff.quantidadeFiscal,
      totalFiscalComposicao: composicaoOff.totalFiscal,
      cadeia: "G2.2: baixa, parcela e composição gerenciais para 100% dinheiro desmarcado",
    };

    const dinheiroOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g21-dinheiro-on",
      classificarVendaComoFiscal: true,
    }));
    assert.equal(await escolhaDe(dinheiroOn.resultado.vendaId), "true");
    const composicaoOn = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url,
      pool,
      empresaId: 1,
      vendaId: dinheiroOn.resultado.vendaId,
    });
    assert.equal(composicaoOn.classificarVendaComoFiscal, true);
    assert.equal(composicaoOn.politicaAplicada, "checkbox_fiscal");
    assert.equal(composicaoOn.totalFiscal, "10.00");
    evidencias.dinheiroOn = { persistido: true, totalFiscalComposicao: composicaoOn.totalFiscal };

    const mistaOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g21-mista-on",
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "4.00" },
        { formaPagamento: "PIX", valor: "6.00" },
      ],
      classificarVendaComoFiscal: true,
    }));
    const composicaoMistaOn = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url,
      pool,
      empresaId: 1,
      vendaId: mistaOn.resultado.vendaId,
    });
    assert.equal(await escolhaDe(mistaOn.resultado.vendaId), "true");
    assert.equal(composicaoMistaOn.politicaAplicada, "checkbox_fiscal");
    assert.equal(composicaoMistaOn.totalFiscal, "10.00");
    evidencias.mistaOn = { persistido: true, totalFiscalComposicao: composicaoMistaOn.totalFiscal };

    const mistaOff = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g21-mista-off",
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "4.00" },
        { formaPagamento: "PIX", valor: "6.00" },
      ],
    }));
    const composicaoMistaOff = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url,
      pool,
      empresaId: 1,
      vendaId: mistaOff.resultado.vendaId,
    });
    assert.equal(await escolhaDe(mistaOff.resultado.vendaId), "false");
    assert.equal(composicaoMistaOff.lacunaMistoDesmarcado, true);
    assert.equal(composicaoMistaOff.politicaAplicada, "parcela_persistida");
    assert.equal(composicaoMistaOff.totalFiscal, "10.00");
    evidencias.mistaOff = {
      persistido: false,
      politica: composicaoMistaOff.politicaAplicada,
      lacunaPo: "misto desmarcado permanece na parcela da Etapa G",
    };

    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "g21-pix-marcado",
        pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
        classificarVendaComoFiscal: true,
      })),
      (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === "CLASSIFICACAO_FISCAL_INDISPONIVEL",
    );
    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "g21-invalido",
        classificarVendaComoFiscal: "sim",
      })),
      (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === "CLASSIFICACAO_FISCAL_INVALIDA",
    );

    const replay = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g21-dinheiro-on",
      classificarVendaComoFiscal: true,
    }));
    assert.equal(replay.idempotente, true);
    assert.equal(replay.resultado.vendaId, dinheiroOn.resultado.vendaId);
    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "g21-dinheiro-on",
        classificarVendaComoFiscal: false,
      })),
      (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === "IDEMPOTENCY_CONFLITO",
    );
    await assert.rejects(
      () => classificarComposicaoVendaNfce65({
        databaseUrl: provisionado.url,
        pool,
        empresaId: 1,
        vendaId: dinheiroOn.resultado.vendaId,
        classificarVendaComoFiscal: false,
      }),
      (erro) => erro?.codigo === "COMPOSICAO_FISCAL_RECUSADA",
    );

    await mkdir(saida, { recursive: true });
    await writeFile(resolve(saida, "evidencias.json"), `${JSON.stringify({
      banco: provisionado.nome,
      evidencias,
    }, null, 2)}\n`);
    t.diagnostic(`evidências em docs/auditoria/nfce65-g21/evidencias.json`);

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
