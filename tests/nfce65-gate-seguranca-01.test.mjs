/**
 * CG-NFCE-GATE-SEGURANCA-01 — finalização PDV não comunica com gate fechado.
 * PostgreSQL descartável. Sem cds_Grafica, sem SEFAZ/SVRS e sem endpoint real.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import dns from "node:dns";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  CATALOGO_SVRS_NFCE65,
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  assinarXmlNfce65,
  autorizarNfce65Soap,
  avaliarGateHomologacaoNfce65,
  consultarProtocoloNfce65Soap,
  consultarReciboNfce65Soap,
  emitirNfce65Oficial,
  exigirAutorizacaoComunicacaoExternaNfce65,
  exigirDestinoTransporteNfce65,
  gateAutorizaComunicacaoExternaNfce65,
  gerarXmlNfce65,
  limparTentativasSoapNfce65,
  montarQrCodeNfce65,
  postSoapNfce65,
  statusServicoNfce65Soap,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";
import { a1FixtureValido } from "./fixtures/nfce65-etapa-c-a1.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const mapaFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-25",
  fonteAprovacao: "fixture-gate-seguranca-01-nao-oficial",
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
    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    await client.query("ROLLBACK");
    return {
      vendas: vendas.rows[0].n,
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
    const databaseName = `cds_nfce_gate_${randomBytes(6).toString("hex")}`;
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
    VALUES (1, 'Operador', 'gate01@local.test', 'hash', 'operador', true)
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
      (1, 'GS-UN', 'Unidade', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0')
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

function hostDePedido(args) {
  const primeiro = args[0];
  if (typeof primeiro === "string") {
    try { return new URL(primeiro).hostname; } catch { return primeiro; }
  }
  if (primeiro && typeof primeiro === "object") {
    if (primeiro.hostname) return String(primeiro.hostname);
    if (primeiro.host) return String(primeiro.host).split(":")[0];
    if (primeiro.href) {
      try { return new URL(primeiro.href).hostname; } catch { return String(primeiro.href); }
    }
  }
  return "";
}

function instalarEspiaRede() {
  const chamadas = [];
  const originalHttpsRequest = https.request;
  const originalHttpsGet = https.get;
  const originalHttpRequest = http.request;
  const originalHttpGet = http.get;
  const originalFetch = globalThis.fetch;
  const originalLookup = dns.lookup;
  const registrar = (tipo, args) => {
    const host = hostDePedido(args).toLowerCase();
    chamadas.push({ tipo, host });
  };
  https.request = function patchedHttpsRequest(...args) {
    registrar("https.request", args);
    return originalHttpsRequest.apply(this, args);
  };
  https.get = function patchedHttpsGet(...args) {
    registrar("https.get", args);
    return originalHttpsGet.apply(this, args);
  };
  http.request = function patchedHttpRequest(...args) {
    registrar("http.request", args);
    return originalHttpRequest.apply(this, args);
  };
  http.get = function patchedHttpGet(...args) {
    registrar("http.get", args);
    return originalHttpGet.apply(this, args);
  };
  globalThis.fetch = async function patchedFetch(...args) {
    registrar("fetch", args);
    return originalFetch.apply(this, args);
  };
  dns.lookup = function patchedLookup(hostname, ...rest) {
    chamadas.push({ tipo: "dns.lookup", host: String(hostname).toLowerCase() });
    return originalLookup.call(this, hostname, ...rest);
  };
  return {
    chamadas,
    externas() {
      return chamadas.filter((item) => /svrs|sefaz|fazenda/.test(item.host));
    },
    restaurar() {
      https.request = originalHttpsRequest;
      https.get = originalHttpsGet;
      http.request = originalHttpRequest;
      http.get = originalHttpGet;
      globalThis.fetch = originalFetch;
      dns.lookup = originalLookup;
    },
  };
}

function tlsFixture() {
  const a1 = a1FixtureValido();
  return { pfx: Buffer.from(a1.pkcs12), senha: a1.senha };
}

function xmlAssinadoFixture() {
  const a1 = a1FixtureValido();
  const comQr = montarQrCodeNfce65({
    xml: gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao).xml,
    ambiente: "homologacao",
    ambienteCsc: "homologacao",
    identificadorCsc: "000001",
    csc: "CSCFIXTUREETAPAC01",
  });
  return assinarXmlNfce65(comQr.xmlComSupl, {
    pkcs12: a1.pkcs12,
    senha: a1.senha,
    cnpjEmitente: a1.cnpj,
  });
}

test("gate oficial permanece fechado e a autorização exige as três condições", () => {
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.cadastrarEndpointsReais, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.equal(gateAutorizaComunicacaoExternaNfce65(), false);
  assert.throws(
    () => exigirAutorizacaoComunicacaoExternaNfce65(),
    (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
  );
  assert.equal(gateAutorizaComunicacaoExternaNfce65({
    comunicacaoHomologacaoLiberada: true,
    cadastrarEndpointsReais: false,
    transmitir: true,
  }), false);
  assert.equal(gateAutorizaComunicacaoExternaNfce65({
    comunicacaoHomologacaoLiberada: true,
    cadastrarEndpointsReais: true,
    transmitir: false,
  }), false);
  assert.equal(gateAutorizaComunicacaoExternaNfce65({
    comunicacaoHomologacaoLiberada: false,
    cadastrarEndpointsReais: true,
    transmitir: true,
  }), false);
  assert.equal(gateAutorizaComunicacaoExternaNfce65({
    comunicacaoHomologacaoLiberada: true,
    cadastrarEndpointsReais: true,
    transmitir: true,
  }), true);
});

test("6. gate aberto só em avaliação isolada exige host, ambiente e flags, sem requisição", () => {
  const espia = instalarEspiaRede();
  try {
    const abertoHomologacao = avaliarGateHomologacaoNfce65({
      ambiente: "homologacao",
      url: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
      comunicacaoHomologacaoLiberada: true,
    });
    assert.equal(abertoHomologacao.permitido, true);
    const producao = avaliarGateHomologacaoNfce65({
      ambiente: "homologacao",
      url: CATALOGO_SVRS_NFCE65.producao.autorizacao,
      comunicacaoHomologacaoLiberada: true,
    });
    assert.equal(producao.permitido, false);
    assert.equal(producao.motivo, "PRODUCAO_BLOQUEADA");
    const hostErrado = avaliarGateHomologacaoNfce65({
      ambiente: "homologacao",
      url: "https://exemplo.invalido/ws",
      comunicacaoHomologacaoLiberada: true,
    });
    assert.equal(hostErrado.permitido, false);
    assert.equal(hostErrado.motivo, "HOST_NAO_AUTORIZADO");
    const ambienteInvalido = avaliarGateHomologacaoNfce65({
      ambiente: "producao",
      url: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
      comunicacaoHomologacaoLiberada: true,
    });
    assert.equal(ambienteInvalido.permitido, false);
    assert.throws(
      () => exigirDestinoTransporteNfce65(
        CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
        "homologacao",
        { comunicacaoHomologacaoLiberada: true },
      ),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    assert.equal(espia.chamadas.length, 0);
    assert.equal(espia.externas().length, 0);
  } finally {
    espia.restaurar();
  }
});

test("5. XML local válido é montado com gate fechado e a transmissão permanece bloqueada", async () => {
  const espia = instalarEspiaRede();
  try {
    const xml = gerarXmlNfce65(pedidoXmlFixture({ mapaPagamentos: mapaFixture }), reservaHomologacao).xml;
    assert.match(xml, /<infNFe/);
    assert.throws(
      () => emitirNfce65Oficial(pedidoXmlFixture({ mapaPagamentos: mapaFixture })),
      (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
    );
    await assert.rejects(
      () => postSoapNfce65({
        url: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
        ambiente: "homologacao",
        servico: "autorizacao",
        envelope: "<soap/>",
        tls: tlsFixture(),
        timeoutMs: 50,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    assert.equal(espia.externas().length, 0);
    assert.equal(espia.chamadas.length, 0);
  } finally {
    espia.restaurar();
  }
});

test("3 e 7. timeout, consulta, status e retry não saem com gate fechado", async () => {
  const espia = instalarEspiaRede();
  limparTentativasSoapNfce65();
  const tls = tlsFixture();
  const xmlAssinado = xmlAssinadoFixture();
  try {
    await assert.rejects(
      () => postSoapNfce65({
        url: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
        ambiente: "homologacao",
        servico: "autorizacao",
        envelope: "<soap/>",
        tls,
        timeoutMs: 1,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    await assert.rejects(
      () => autorizarNfce65Soap({
        url: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
        ambiente: "homologacao",
        empresaId: 1,
        vendaId: 20,
        idLote: "1",
        xmlAssinado,
        tls,
        timeoutMs: 1,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    await assert.rejects(
      () => autorizarNfce65Soap({
        url: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
        ambiente: "homologacao",
        empresaId: 1,
        vendaId: 20,
        idLote: "1",
        xmlAssinado,
        tls,
        timeoutMs: 1,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    await assert.rejects(
      () => consultarReciboNfce65Soap({
        url: CATALOGO_SVRS_NFCE65.homologacao.retAutorizacao,
        ambiente: "homologacao",
        nRec: "123",
        tls,
        timeoutMs: 1,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    await assert.rejects(
      () => consultarProtocoloNfce65Soap({
        url: CATALOGO_SVRS_NFCE65.homologacao.consultaProtocolo,
        ambiente: "homologacao",
        chaveAcesso: "23261211222333000181650010000000071000000070",
        tls,
        timeoutMs: 1,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    await assert.rejects(
      () => statusServicoNfce65Soap({
        url: CATALOGO_SVRS_NFCE65.homologacao.statusServico,
        ambiente: "homologacao",
        tls,
        timeoutMs: 1,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
    );
    await assert.rejects(
      () => postSoapNfce65({
        url: CATALOGO_SVRS_NFCE65.producao.autorizacao,
        ambiente: "homologacao",
        servico: "autorizacao",
        envelope: "<soap/>",
        tls,
        timeoutMs: 1,
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "PRODUCAO_BLOQUEADA",
    );
    assert.equal(espia.externas().length, 0);
    assert.equal(espia.chamadas.length, 0);
  } finally {
    espia.restaurar();
  }
});

test("1, 2 e 4. finalização PDV com gate fechado não faz requisição externa", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok) {
    assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${provisionado.reason} Não declarar PASS.`);
  }
  assertNaoOficial(provisionado.nome);
  const client = new pg.Client({ connectionString: provisionado.url });
  const espia = instalarEspiaRede();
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
    const { transmitirParteFiscalAposPagamentoPdv } = await import("../src/lib/pdv-transmissao-fiscal.ts");
    const { comporPedidoXmlDaVendaNfce65 } = await import("../src/lib/nfce65/composicao-venda.ts");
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
      idempotencyKey: "gate01-venda",
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
      ...extra,
    });

    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "gate01-falha",
        pagamentos: [{ formaPagamento: "PIX", valor: "1.00" }],
      })),
      (error) => error instanceof ErroPdvFinalizacao && error.codigo === "PAGAMENTOS_DIVERGENTES",
    );
    const vendasAposFalha = await client.query("select count(*)::int as n from vendas");
    assert.equal(vendasAposFalha.rows[0].n, 0);
    const eventosAposFalha = await client.query(
      "select count(*)::int as n from venda_eventos where tipo = 'transmissao_fiscal_pendente'",
    );
    assert.equal(eventosAposFalha.rows[0].n, 0);

    const venda = await finalizarVendaPdv(deps, entrada());
    assert.equal(venda.idempotente, false);
    assert.equal(venda.resultado.fiscalStatus, "pendente");
    const transmissao = await transmitirParteFiscalAposPagamentoPdv({
      empresaId: 1,
      vendaId: venda.resultado.vendaId,
      operadorId: 1,
      fiscalStatus: venda.resultado.fiscalStatus,
    });
    assert.equal(transmissao.tentou, true);
    assert.equal(transmissao.transmitido, false);
    assert.ok(transmissao.pendencia);

    const repetida = await finalizarVendaPdv(deps, entrada());
    assert.equal(repetida.idempotente, true);
    const transmissaoRepetida = await transmitirParteFiscalAposPagamentoPdv({
      empresaId: 1,
      vendaId: repetida.resultado.vendaId,
      operadorId: 1,
      fiscalStatus: repetida.resultado.fiscalStatus,
    });
    assert.equal(transmissaoRepetida.transmitido, false);

    const composicao = await comporPedidoXmlDaVendaNfce65({
      databaseUrl: provisionado.url,
      pool,
      empresaId: 1,
      vendaId: venda.resultado.vendaId,
      mapaPagamentos: mapaFixture,
      crt: "1",
    });
    const xml = gerarXmlNfce65(composicao.pedido, {
      empresaId: 1,
      ambiente: "homologacao",
      serie: "1",
      numero: venda.resultado.vendaId,
      vendaId: venda.resultado.vendaId,
      documentoId: venda.resultado.vendaId,
      reservadoEm: "2026-12-25T04:00:00.000Z",
    }).xml;
    assert.match(xml, /<infNFe/);
    assert.throws(
      () => emitirNfce65Oficial(composicao.pedido),
      (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
    );

    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    assert.equal(docs.rows[0].n, 0);
    assert.equal(espia.externas().length, 0);
    assert.equal(espia.chamadas.filter((item) => item.tipo.startsWith("https") || item.tipo === "fetch").length, 0);
    t.diagnostic(`chamadas de rede interceptadas: ${espia.chamadas.length}; externas: ${espia.externas().length}`);

    await pool.end();
    const dbmod = await import("../src/db/index.ts");
    await dbmod.pool.end();
    poolEncerrado = true;
  } finally {
    espia.restaurar();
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
