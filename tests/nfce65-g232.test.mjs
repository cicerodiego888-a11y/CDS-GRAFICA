/**
 * CG-NFCE65 G2.3.2 — composição dos pagamentos mistos.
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
const saida = resolve(rootDir, "docs/auditoria/nfce65-g232");
const mapaFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-24",
  fonteAprovacao: "fixture-g232-nao-oficial",
  codigos: {
    Dinheiro: "01",
    PIX: "17",
    "Cartão de crédito": "03",
    "Cartão de débito": "04",
  },
};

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
    const databaseName = `cds_nfce65g232_${randomBytes(6).toString("hex")}`;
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

function xmlTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return match?.[1] ?? null;
}

function xmlTags(xml, tag) {
  return [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((match) => match[1]);
}

function conferirRecebimentos(composicao) {
  const comercial = composicao.recebimentosClassificados.reduce((acc, item) => acc + Number(item.valor), 0);
  const fiscal = composicao.recebimentosClassificados.reduce((acc, item) => acc + Number(item.valorFiscal), 0);
  const gerencial = composicao.recebimentosClassificados.reduce((acc, item) => acc + Number(item.valorNaoFiscal), 0);
  assert.equal(comercial.toFixed(2), composicao.totalComercial);
  assert.equal(fiscal.toFixed(2), composicao.totalFiscal);
  assert.equal((fiscal + gerencial).toFixed(2), comercial.toFixed(2));
  for (const item of composicao.recebimentosClassificados) {
    assert.equal((Number(item.valorFiscal) + Number(item.valorNaoFiscal)).toFixed(2), item.valor);
  }
}

async function seed(client) {
  await client.query(`
    INSERT INTO empresas (
      razao_social, nome_fantasia, cnpj, inscricao_estadual, cep, endereco, numero,
      bairro, cidade, uf, codigo_municipio_ibge, regime_tributario
    ) VALUES (
      'CDS GRAFICA FIXTURE LTDA', 'CDS FIXTURE', '11222333000181', '123456789', '60000000',
      'RUA FIXTURE', '100', 'CENTRO', 'FORTALEZA', 'CE', '2304400', 'simples_nacional'
    )
  `);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'g232@local.test', 'hash', 'operador', true)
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
      (1, 'G232-UN', 'Unidade', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0'),
      (1, 'G232-PAR', 'Parcial', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0'),
      (1, 'G232-GER', 'Gerencial', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0')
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
      (1, 'produto_acabado', 'fiscal', 2, 1.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 20.0000, 0, 1),
      (1, 'produto_comercial', 2, 5.0000, 0, 1),
      (1, 'produto_comercial', 3, 5.0000, 0, 1)
  `);
}

async function reporEstoqueParcial(client) {
  await client.query(`UPDATE estoque_saldos SET saldo = 1.0000, saldo_reservado = 0 WHERE item_id = 2 AND contexto = 'fiscal'`);
  await client.query(`UPDATE estoque_gerencial_saldos SET saldo = 5.0000, saldo_reservado = 0 WHERE item_id = 2`);
  await client.query(`UPDATE itens SET saldo_estoque = 99 WHERE id IN (1, 2, 3)`);
}

test("G2.3.2 compõe pagamentos mistos marcados e desmarcados sem perda de valor", async (t) => {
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
    const { finalizarVendaPdv } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { classificarComposicaoVendaNfce65, comporPedidoXmlDaVendaNfce65 } = await import("../src/lib/nfce65/composicao-venda.ts");
    const { gerarXmlNfce65 } = await import("../src/lib/nfce65/xml.ts");
    const { ErroNfce65 } = await import("../src/lib/nfce65/erros.ts");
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
      clienteId: 1,
      idempotencyKey: `g232-${randomBytes(4).toString("hex")}`,
      itens: [{ produtoId: 2, quantidade: "3" }],
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "2.00" },
        { formaPagamento: "PIX", valor: "18.00" },
      ],
      ...extra,
    });
    const xmlDaVenda = async (vendaId) => {
      const composicao = await comporPedidoXmlDaVendaNfce65({
        databaseUrl: provisionado.url,
        pool,
        empresaId: 1,
        vendaId,
        mapaPagamentos: mapaFixture,
        crt: "1",
      });
      const xml = gerarXmlNfce65(composicao.pedido, {
        empresaId: 1,
        ambiente: "homologacao",
        serie: "1",
        numero: vendaId,
        vendaId,
        documentoId: vendaId,
        reservadoEm: "2026-12-24T04:00:00.000Z",
      }).xml;
      return { composicao, xml };
    };
    const evidencias = {};

    const pixOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-pix-on",
      classificarVendaComoFiscal: true,
    }));
    const pixOnXml = await xmlDaVenda(pixOn.resultado.vendaId);
    conferirRecebimentos(pixOnXml.composicao);
    assert.equal(pixOnXml.composicao.totalFiscal, "10.00");
    assert.equal(pixOnXml.composicao.totalGerencial, "20.00");
    assert.equal(pixOnXml.composicao.recebimentosClassificados[0].formaPagamento, "Dinheiro");
    assert.equal(pixOnXml.composicao.recebimentosClassificados[0].valorFiscal, "10.00");
    assert.equal(pixOnXml.composicao.recebimentosClassificados.find((r) => r.formaPagamento === "PIX").valorFiscal, "0.00");
    assert.equal(xmlTag(pixOnXml.xml, "vNF"), "10.00");
    assert.equal(xmlTag(pixOnXml.xml, "qCom"), "1.0000");
    assert.deepEqual(xmlTags(pixOnXml.xml, "vPag"), ["10.00"]);
    assert.doesNotMatch(pixOnXml.xml, /20\.00/);
    assert.doesNotMatch(pixOnXml.xml, /30\.00/);
    evidencias.pixMarcadoParcial = {
      totalFiscal: "10.00",
      dinheiroFiscal: "10.00",
      pixFiscal: "0.00",
      xmlVpag: xmlTags(pixOnXml.xml, "vPag"),
    };

    await reporEstoqueParcial(client);
    const pixOff = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "g232-pix-off" }));
    const pixOffXml = await xmlDaVenda(pixOff.resultado.vendaId);
    conferirRecebimentos(pixOffXml.composicao);
    assert.equal(pixOffXml.composicao.politicaAplicada, "parcela_persistida");
    assert.equal(pixOffXml.composicao.totalFiscal, "10.00");
    assert.equal(pixOffXml.composicao.recebimentosClassificados.find((r) => r.formaPagamento === "Dinheiro" && r.valor === "10.00").valorFiscal, "0.00");
    assert.equal(pixOffXml.composicao.recebimentosClassificados.find((r) => r.formaPagamento === "PIX").valorFiscal, "10.00");
    assert.equal(xmlTag(pixOffXml.xml, "vNF"), "10.00");
    assert.equal(xmlTag(pixOffXml.xml, "qCom"), "1.0000");
    assert.deepEqual(xmlTags(pixOffXml.xml, "vPag"), ["10.00"]);
    assert.doesNotMatch(pixOffXml.xml, /20\.00/);
    assert.doesNotMatch(pixOffXml.xml, /30\.00/);
    evidencias.pixDesmarcadoParcial = {
      totalFiscal: "10.00",
      dinheiroFiscal: "0.00",
      pixFiscal: "10.00",
      xmlVpag: xmlTags(pixOffXml.xml, "vPag"),
    };

    await reporEstoqueParcial(client);
    const debitoOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-debito-on",
      classificarVendaComoFiscal: true,
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "2.00" },
        { formaPagamento: "Cartão de débito", valor: "18.00" },
      ],
    }));
    const debitoOnComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: debitoOn.resultado.vendaId,
    });
    conferirRecebimentos(debitoOnComp);
    assert.equal(debitoOnComp.recebimentosClassificados[0].valorFiscal, "10.00");
    evidencias.debitoMarcado = { dinheiroFiscal: debitoOnComp.recebimentosClassificados[0].valorFiscal };

    await reporEstoqueParcial(client);
    const debitoOff = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-debito-off",
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "2.00" },
        { formaPagamento: "Cartão de débito", valor: "18.00" },
      ],
    }));
    const debitoOffComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: debitoOff.resultado.vendaId,
    });
    conferirRecebimentos(debitoOffComp);
    assert.equal(debitoOffComp.recebimentosClassificados.find((r) => r.formaPagamento === "Dinheiro" && r.valor === "10.00").valorFiscal, "0.00");
    assert.equal(debitoOffComp.recebimentosClassificados.find((r) => r.formaPagamento === "Cartão de débito").valorFiscal, "10.00");
    evidencias.debitoDesmarcado = { dinheiroFiscal: "0.00", debitoFiscal: "10.00" };

    await reporEstoqueParcial(client);
    const creditoOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-credito-on",
      classificarVendaComoFiscal: true,
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "2.00" },
        { formaPagamento: "Cartão de crédito", valor: "18.00" },
      ],
    }));
    const creditoOnComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: creditoOn.resultado.vendaId,
    });
    conferirRecebimentos(creditoOnComp);
    assert.equal(creditoOnComp.recebimentosClassificados[0].valorFiscal, "10.00");
    evidencias.creditoMarcado = { dinheiroFiscal: creditoOnComp.recebimentosClassificados[0].valorFiscal };

    await reporEstoqueParcial(client);
    const creditoOff = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-credito-off",
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "2.00" },
        { formaPagamento: "Cartão de crédito", valor: "18.00" },
      ],
    }));
    const creditoOffComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: creditoOff.resultado.vendaId,
    });
    conferirRecebimentos(creditoOffComp);
    assert.equal(creditoOffComp.recebimentosClassificados.find((r) => r.formaPagamento === "Dinheiro" && r.valor === "10.00").valorFiscal, "0.00");
    assert.equal(creditoOffComp.recebimentosClassificados.find((r) => r.formaPagamento === "Cartão de crédito").valorFiscal, "10.00");
    evidencias.creditoDesmarcado = { dinheiroFiscal: "0.00", creditoFiscal: "10.00" };

    const totalOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-total-on",
      classificarVendaComoFiscal: true,
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Dinheiro", valor: "4.00" },
      ],
    }));
    const totalOnXml = await xmlDaVenda(totalOn.resultado.vendaId);
    conferirRecebimentos(totalOnXml.composicao);
    assert.equal(totalOnXml.composicao.totalFiscal, "10.00");
    assert.deepEqual(xmlTags(totalOnXml.xml, "vPag").sort(), ["4.00", "6.00"]);
    evidencias.estoqueTotalMarcado = { totalFiscal: "10.00", vPag: xmlTags(totalOnXml.xml, "vPag") };

    const totalOff = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-total-off",
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Dinheiro", valor: "4.00" },
      ],
    }));
    const totalOffXml = await xmlDaVenda(totalOff.resultado.vendaId);
    conferirRecebimentos(totalOffXml.composicao);
    assert.equal(totalOffXml.composicao.recebimentosClassificados.find((r) => r.formaPagamento === "Dinheiro").valorFiscal, "4.00");
    evidencias.estoqueTotalDesmarcado = { dinheiroCompletaUnidade: "4.00" };

    const semFiscalOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-sem-on",
      classificarVendaComoFiscal: true,
      itens: [{ produtoId: 3, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Dinheiro", valor: "4.00" },
      ],
    }));
    const semFiscalOnComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: semFiscalOn.resultado.vendaId,
    });
    conferirRecebimentos(semFiscalOnComp);
    assert.equal(semFiscalOnComp.totalFiscal, "0.00");
    await assert.rejects(
      () => xmlDaVenda(semFiscalOn.resultado.vendaId),
      (erro) => erro instanceof ErroNfce65 && erro.codigo === "COMPOSICAO_FISCAL_RECUSADA",
    );

    const semFiscalOff = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-sem-off",
      itens: [{ produtoId: 3, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Dinheiro", valor: "4.00" },
      ],
    }));
    const semFiscalOffComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: semFiscalOff.resultado.vendaId,
    });
    conferirRecebimentos(semFiscalOffComp);
    assert.equal(semFiscalOffComp.totalFiscal, "0.00");
    evidencias.estoqueInexistente = { marcado: "0.00", desmarcado: "0.00", xml: "recusado" };

    const dinheiroOff = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-dinheiro-off",
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
    }));
    const dinheiroOffComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: dinheiroOff.resultado.vendaId,
    });
    conferirRecebimentos(dinheiroOffComp);
    assert.equal(dinheiroOffComp.totalFiscal, "0.00");

    const dinheiroOn = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "g232-dinheiro-on",
      classificarVendaComoFiscal: true,
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
    }));
    const dinheiroOnXml = await xmlDaVenda(dinheiroOn.resultado.vendaId);
    conferirRecebimentos(dinheiroOnXml.composicao);
    assert.equal(dinheiroOnXml.composicao.totalFiscal, "10.00");
    evidencias.dinheiro100 = { desmarcado: "0.00", marcado: "10.00" };

    await mkdir(saida, { recursive: true });
    await writeFile(resolve(saida, "evidencias.json"), `${JSON.stringify({
      banco: provisionado.nome,
      evidencias,
    }, null, 2)}\n`);
    await writeFile(resolve(saida, "pix-marcado-parcial.xml"), pixOnXml.xml);
    await writeFile(resolve(saida, "pix-desmarcado-parcial.xml"), pixOffXml.xml);
    t.diagnostic("evidências em docs/auditoria/nfce65-g232/evidencias.json");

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
