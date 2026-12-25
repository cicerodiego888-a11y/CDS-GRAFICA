/**
 * CG-NFCE-COMPOSICAO-FISCAL-01 — composição fiscal independente da ordem dos recebimentos.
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
const saida = resolve(rootDir, "docs/auditoria/nfce-composicao-fiscal-01");
const mapaFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-24",
  fonteAprovacao: "fixture-composicao-fiscal-01-nao-oficial",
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
    const vendas = await client.query("select count(*)::int as n from vendas");
    const recebimentos = await client.query("select count(*)::int as n from pagamentos_recebimentos");
    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    await client.query("ROLLBACK");
    return {
      vendas: vendas.rows[0].n,
      recebimentos: recebimentos.rows[0].n,
      documentos: docs.rows[0].n,
      journal: journal.rows.map((row) => row.migration_name),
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
    const databaseName = `cds_nfce_compfiscal_${randomBytes(6).toString("hex")}`;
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

function porForma(composicao) {
  const mapa = {};
  for (const item of composicao.recebimentosClassificados) {
    const atual = mapa[item.formaPagamento] ?? { valor: 0, valorFiscal: 0, valorNaoFiscal: 0 };
    atual.valor += Number(item.valor);
    atual.valorFiscal += Number(item.valorFiscal);
    atual.valorNaoFiscal += Number(item.valorNaoFiscal);
    mapa[item.formaPagamento] = atual;
  }
  return Object.fromEntries(Object.entries(mapa).map(([forma, item]) => [forma, {
    valor: item.valor.toFixed(2),
    valorFiscal: item.valorFiscal.toFixed(2),
    valorNaoFiscal: item.valorNaoFiscal.toFixed(2),
  }]));
}

function conferirRecebimentos(composicao) {
  const comercial = composicao.recebimentosClassificados.reduce((acc, item) => acc + Number(item.valor), 0);
  const fiscal = composicao.recebimentosClassificados.reduce((acc, item) => acc + Number(item.valorFiscal), 0);
  const gerencial = composicao.recebimentosClassificados.reduce((acc, item) => acc + Number(item.valorNaoFiscal), 0);
  assert.equal(comercial.toFixed(2), composicao.totalComercial);
  assert.equal(fiscal.toFixed(2), composicao.totalFiscal);
  assert.equal((fiscal + gerencial).toFixed(2), comercial.toFixed(2));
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
    VALUES (1, 'Operador', 'compfiscal@local.test', 'hash', 'operador', true)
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
      (1, 'CF-UN', 'Unidade', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0'),
      (1, 'CF-PAR', 'Parcial', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0'),
      (1, 'CF-GER', 'Gerencial', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0')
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

test("composição fiscal independe da ordem e preserva as regras G2", async (t) => {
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
    const vender = (extra) => finalizarVendaPdv(deps, {
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      clienteId: 1,
      idempotencyKey: `cf01-${randomBytes(4).toString("hex")}`,
      itens: [{ produtoId: 2, quantidade: "3" }],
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

    await reporEstoqueParcial(client);
    const mistoOffEletronico = await vender({
      pagamentos: [
        { formaPagamento: "PIX", valor: "10.00" },
        { formaPagamento: "PIX", valor: "8.00" },
        { formaPagamento: "Dinheiro", valor: "12.00" },
      ],
    });
    const xmlOffEletronico = await xmlDaVenda(mistoOffEletronico.resultado.vendaId);
    conferirRecebimentos(xmlOffEletronico.composicao);
    assert.equal(porForma(xmlOffEletronico.composicao).PIX.valorFiscal, "10.00");
    assert.equal(porForma(xmlOffEletronico.composicao).Dinheiro.valorFiscal, "0.00");
    assert.equal(xmlTag(xmlOffEletronico.xml, "vNF"), "10.00");
    assert.equal(xmlTag(xmlOffEletronico.xml, "qCom"), "1.0000");
    assert.deepEqual(xmlTags(xmlOffEletronico.xml, "vPag"), ["10.00"]);
    assert.equal(xmlTag(xmlOffEletronico.xml, "tPag"), "17");
    assert.doesNotMatch(xmlOffEletronico.xml, /20\.00/);
    evidencias.cenario01 = porForma(xmlOffEletronico.composicao);

    await reporEstoqueParcial(client);
    const mistoOffDinheiro = await vender({
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "2.00" },
        { formaPagamento: "PIX", valor: "18.00" },
      ],
    });
    const xmlOffDinheiro = await xmlDaVenda(mistoOffDinheiro.resultado.vendaId);
    conferirRecebimentos(xmlOffDinheiro.composicao);
    assert.deepEqual(porForma(xmlOffDinheiro.composicao), porForma(xmlOffEletronico.composicao));
    assert.equal(xmlTag(xmlOffDinheiro.xml, "tPag"), "17");
    assert.deepEqual(xmlTags(xmlOffDinheiro.xml, "vPag"), ["10.00"]);
    evidencias.cenario02 = porForma(xmlOffDinheiro.composicao);

    const dinheiroOff = await vender({
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" }],
    });
    const dinheiroOffComp = await classificarComposicaoVendaNfce65({
      databaseUrl: provisionado.url, pool, empresaId: 1, vendaId: dinheiroOff.resultado.vendaId,
    });
    conferirRecebimentos(dinheiroOffComp);
    assert.equal(dinheiroOffComp.totalFiscal, "0.00");
    assert.equal(dinheiroOffComp.politicaAplicada, "dinheiro_padrao_gerencial");
    assert.equal(dinheiroOffComp.recebimentosClassificados[0].tipoRecebimento, "nao_fiscal");
    await assert.rejects(
      () => xmlDaVenda(dinheiroOff.resultado.vendaId),
      (erro) => erro instanceof ErroNfce65 && erro.codigo === "COMPOSICAO_FISCAL_RECUSADA",
    );
    evidencias.cenario03 = { totalFiscal: "0.00", xml: "recusado" };

    await reporEstoqueParcial(client);
    const varios = await vender({
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Cartão de débito", valor: "4.00" },
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "10.00" },
      ],
    });
    const variosXml = await xmlDaVenda(varios.resultado.vendaId);
    conferirRecebimentos(variosXml.composicao);
    assert.equal(porForma(variosXml.composicao).PIX.valorFiscal, "6.00");
    assert.equal(porForma(variosXml.composicao)["Cartão de débito"].valorFiscal, "4.00");
    assert.equal(porForma(variosXml.composicao).Dinheiro.valorFiscal, "0.00");
    assert.deepEqual(xmlTags(variosXml.xml, "vPag").sort(), ["4.00", "6.00"]);
    evidencias.cenario04 = porForma(variosXml.composicao);

    const complemento = await vender({
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Dinheiro", valor: "4.00" },
      ],
    });
    const complementoXml = await xmlDaVenda(complemento.resultado.vendaId);
    conferirRecebimentos(complementoXml.composicao);
    assert.equal(complementoXml.composicao.parcelasComposicao[0].parcela.quantidadeFiscal, "1.0000");
    assert.equal(porForma(complementoXml.composicao).PIX.valorFiscal, "6.00");
    assert.equal(porForma(complementoXml.composicao).Dinheiro.valorFiscal, "4.00");
    assert.equal(xmlTag(complementoXml.xml, "qCom"), "1.0000");
    evidencias.cenario05 = { quantidadeFiscal: "1.0000", dinheiroFiscal: "4.00" };

    await reporEstoqueParcial(client);
    const marcado = await vender({
      classificarVendaComoFiscal: true,
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "2.00" },
        { formaPagamento: "PIX", valor: "18.00" },
      ],
    });
    const marcadoXml = await xmlDaVenda(marcado.resultado.vendaId);
    conferirRecebimentos(marcadoXml.composicao);
    assert.equal(marcadoXml.composicao.politicaAplicada, "checkbox_fiscal");
    assert.equal(porForma(marcadoXml.composicao).Dinheiro.valorFiscal, "10.00");
    assert.equal(porForma(marcadoXml.composicao).PIX.valorFiscal, "0.00");
    assert.equal(xmlTag(marcadoXml.xml, "tPag"), "01");
    evidencias.cenario06 = porForma(marcadoXml.composicao);

    await reporEstoqueParcial(client);
    const eletronicos = await vender({
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Cartão de débito", valor: "4.00" },
        { formaPagamento: "Cartão de crédito", valor: "20.00" },
      ],
    });
    const eletronicosXml = await xmlDaVenda(eletronicos.resultado.vendaId);
    conferirRecebimentos(eletronicosXml.composicao);
    assert.equal(eletronicosXml.composicao.totalFiscal, "10.00");
    assert.equal(porForma(eletronicosXml.composicao).PIX.valorFiscal, "6.00");
    assert.equal(porForma(eletronicosXml.composicao)["Cartão de débito"].valorFiscal, "4.00");
    assert.equal(porForma(eletronicosXml.composicao)["Cartão de crédito"].valorFiscal, "0.00");
    evidencias.cenario07 = porForma(eletronicosXml.composicao);

    await reporEstoqueParcial(client);
    const parciais = await vender({
      pagamentos: [
        { formaPagamento: "PIX", valor: "5.00" },
        { formaPagamento: "PIX", valor: "5.00" },
        { formaPagamento: "Dinheiro", valor: "10.00" },
        { formaPagamento: "Dinheiro", valor: "10.00" },
      ],
    });
    const parciaisXml = await xmlDaVenda(parciais.resultado.vendaId);
    conferirRecebimentos(parciaisXml.composicao);
    assert.equal(porForma(parciaisXml.composicao).PIX.valorFiscal, "10.00");
    assert.equal(porForma(parciaisXml.composicao).Dinheiro.valorFiscal, "0.00");
    evidencias.cenario08 = porForma(parciaisXml.composicao);

    const troco = await vender({
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "6.00" },
        { formaPagamento: "Dinheiro", valor: "4.00", valorEntregue: "10.00" },
      ],
    });
    const trocoXml = await xmlDaVenda(troco.resultado.vendaId);
    conferirRecebimentos(trocoXml.composicao);
    assert.equal(troco.resultado.total, "10.00");
    assert.equal(troco.resultado.troco, "6.00");
    const linhasTroco = await client.query(
      `SELECT valor::text AS valor, valor_recebido::text AS valor_recebido, troco::text AS troco
         FROM pagamentos_recebimentos WHERE venda_id = $1 ORDER BY ordem, id`,
      [troco.resultado.vendaId],
    );
    const soma = linhasTroco.rows.reduce((acc, row) => acc + Number(row.valor), 0);
    assert.equal(soma.toFixed(2), "10.00");
    assert.equal(linhasTroco.rows.at(-1).troco, "6.00");
    evidencias.cenario09 = { total: "10.00", troco: "6.00" };

    assert.equal(xmlTag(xmlOffEletronico.xml, "vNF"), "10.00");
    assert.doesNotMatch(xmlOffEletronico.xml, /30\.00/);
    evidencias.cenario10 = { vNF: "10.00", vPag: xmlTags(xmlOffEletronico.xml, "vPag") };

    await mkdir(saida, { recursive: true });
    await writeFile(resolve(saida, "evidencias.json"), `${JSON.stringify({
      banco: provisionado.nome,
      evidencias,
    }, null, 2)}\n`);
    t.diagnostic("evidências em docs/auditoria/nfce-composicao-fiscal-01/evidencias.json");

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
    assert.equal(oficialDepois.journal.at(-1), "0031_cg_pdv_pagamento_divisao_fiscal.sql");
  }
});
