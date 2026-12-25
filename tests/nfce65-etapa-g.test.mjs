/**
 * CG-NFCE65-OFICIAL Etapa G — composição fiscal da venda no fluxo de teste.
 * PostgreSQL descartável, simulador local, A1/CSC fixture. Sem cds_Grafica e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  ErroNfce65,
  comporPedidoXmlDaVendaNfce65,
  criarRepositorioEmissaoNfce65,
  emitirFluxoTesteDaVendaNfce65,
  emitirNfce65Oficial,
  limparTentativasSoapNfce65,
  recuperarFluxoTesteNfce65,
  validarXsdOficialNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture } from "./fixtures/nfce65-etapa-b.mjs";
import { a1FixtureValido } from "./fixtures/nfce65-etapa-c-a1.mjs";
import { iniciarSimuladorNfce65 } from "./fixtures/nfce65-etapa-d-simulador.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0030 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.proposta.sql"), "utf8");
const sql0033 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-sem-cliente-persistencia-02/0033_cg_nfce_cliente_id_anulavel.sql"), "utf8");
const saida = resolve(rootDir, "docs/auditoria/nfce65-etapa-g");
const cscFixture = { ambiente: "homologacao", identificadorCsc: "000001", csc: "CSCFIXTUREETAPAC01" };
const mapaFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-23",
  fonteAprovacao: "fixture-etapa-g-nao-oficial",
  codigos: { Dinheiro: "01", PIX: "17" },
};

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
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
    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    const tabelas = await client.query(`
      select table_name from information_schema.tables
      where table_schema = 'public'
        and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
    `);
    await client.query("ROLLBACK");
    return {
      journal: journal.rows.map((row) => row.migration_name),
      docs: docs.rows[0].n,
      tabelasNfce: tabelas.rows.map((row) => row.table_name),
    };
  } finally {
    await client.end();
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
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 800)}`));
    });
  });
}

async function criarBancoDescartavel() {
  const adminUrl = urlAdminLocal();
  assert.ok(adminUrl, "Sem URL administrativa local para PostgreSQL descartável.");
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const databaseName = `cds_nfce65g_${randomBytes(6).toString("hex")}`;
  assert.notEqual(databaseName, "cds_Grafica");
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${databaseName}`;
  return { admin, nome: databaseName, url: testUrl.toString() };
}

async function removerBanco(banco) {
  try {
    await banco.admin.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [banco.nome],
    );
    await banco.admin.query(`DROP DATABASE IF EXISTS "${banco.nome}"`);
  } finally {
    await banco.admin.end();
  }
}

async function gravar(nome, conteudo) {
  await mkdir(saida, { recursive: true });
  await writeFile(resolve(saida, nome), conteudo, "utf8");
}

function xmlTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return match?.[1] ?? null;
}

function somaTags(xml, tag) {
  return [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))]
    .reduce((acc, match) => acc + Number(match[1]), 0);
}

test("Etapa G compõe só a parcela fiscal e emite no fluxo de teste", { timeout: 240000 }, async (t) => {
  const oficialAntes = await snapshotOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.deepEqual([...oficialAntes.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
  }

  const banco = await criarBancoDescartavel();
  await aplicarSchema(banco.url);
  const adminDb = new pg.Client({ connectionString: banco.url });
  await adminDb.connect();
  await adminDb.query(sql0030);
  await adminDb.query(sql0033);
  await adminDb.end();

  const pool = new pg.Pool({ connectionString: banco.url });
  const sim = await iniciarSimuladorNfce65({ modo: "autorizacao" });
  t.after(async () => {
    await sim.fechar();
    await pool.end();
    await removerBanco(banco);
  });

  const empresa = await pool.query("select id from empresas order by id limit 1");
  let empresaId = empresa.rows[0]?.id;
  if (!empresaId) {
    empresaId = (await pool.query(
      "insert into empresas (razao_social, cnpj, uf) values ('CDS FIXTURE ETAPA G', '11222333000181', 'CE') returning id",
    )).rows[0].id;
  }
  const clienteId = (await pool.query(
    "insert into clientes (empresa_id, nome) values ($1, 'CONSUMIDOR FIXTURE') returning id",
    [empresaId],
  )).rows[0].id;
  const usuarioId = (await pool.query(
    `insert into usuarios (empresa_id, nome, email, senha_hash, perfil)
     values ($1, 'OPERADOR FIXTURE G', $2, 'fixture', 'operador') returning id`,
    [empresaId, `operador-g-${randomBytes(3).toString("hex")}@fixture.local`],
  )).rows[0].id;
  const itemId = (await pool.query(
    `insert into itens (
        empresa_id, codigo, nome, tipo, unidade_comercial, preco_venda, regra_preco,
        natureza_fiscal, ncm, cfop, csosn, origem_mercadoria
     ) values ($1, 'SKU-G-10', 'CARTAO FIXTURE G', 'produto', 'UN', 10, '{"modalidade":"unidade"}',
        'mercadoria', '49111090', '5102', '102', '0') returning id`,
    [empresaId],
  )).rows[0].id;

  const emitenteSql = {
    razao: "CDS GRAFICA FIXTURE LTDA",
    fantasia: "CDS FIXTURE",
    cnpj: "11222333000181",
    ie: "123456789",
    cep: "60000000",
    endereco: "RUA FIXTURE",
    numero: "100",
    bairro: "CENTRO",
    cidade: "FORTALEZA",
    uf: "CE",
    ibge: "2304400",
    regime: "simples_nacional",
  };

  async function criarVendaComposta(opcoes) {
    if (opcoes.comCliente === false) {
      await pool.query("alter table vendas alter column cliente_id drop not null");
    }
    const venda = await pool.query(
      `insert into vendas (
          empresa_id, numero, cliente_id, origem, status, pedido_numero_snapshot, pedido_origem_snapshot,
          pedido_status_snapshot, cliente_nome_snapshot, chave_importacao, subtotal_snapshot, total_snapshot,
          total_pago_snapshot, f12_ativo_snapshot, fiscal_status, regime_tributario_snapshot,
          emitente_razao_social_snapshot, emitente_nome_fantasia_snapshot, emitente_cnpj_snapshot,
          emitente_inscricao_estadual_snapshot, emitente_cep_snapshot, emitente_endereco_snapshot,
          emitente_numero_snapshot, emitente_bairro_snapshot, emitente_cidade_snapshot, emitente_uf_snapshot,
          emitente_codigo_municipio_ibge_snapshot
       ) values (
          $1,$2,$3,'pdv','confirmada',$2,'pdv','confirmada','CONSUMIDOR FIXTURE',$4,$5,$5,$5,$6,$7,$8,
          $9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19
       ) returning id`,
      [
        empresaId,
        opcoes.numero,
        opcoes.comCliente === false ? null : clienteId,
        `fixture-etapa-g-${opcoes.numero}-${randomBytes(3).toString("hex")}`,
        opcoes.totalComercial,
        opcoes.f12Ativo,
        opcoes.f12Ativo ? "pendente" : "nao_emitido",
        emitenteSql.regime,
        emitenteSql.razao,
        emitenteSql.fantasia,
        emitenteSql.cnpj,
        emitenteSql.ie,
        emitenteSql.cep,
        emitenteSql.endereco,
        emitenteSql.numero,
        emitenteSql.bairro,
        emitenteSql.cidade,
        emitenteSql.uf,
        emitenteSql.ibge,
      ],
    );
    const vendaId = venda.rows[0].id;
    await pool.query(
      `insert into venda_itens (
          venda_id, item_id, codigo_snapshot, descricao_snapshot, quantidade_snapshot, unidade_comercial_snapshot,
          preco_unitario_snapshot, total_snapshot, detalhe_calculo_snapshot, ncm_snapshot, cfop_snapshot,
          natureza_fiscal_snapshot, csosn_snapshot, origem_mercadoria_snapshot
       ) values ($1,$2,$3,$4,$5,'UN',$6,$7,$8::jsonb,$9,'5102','mercadoria',$10,'0')`,
      [
        vendaId,
        itemId,
        opcoes.codigo ?? "SKU-G-10",
        opcoes.descricao ?? "CARTAO FIXTURE G",
        opcoes.quantidade,
        opcoes.precoUnitario,
        opcoes.totalComercial,
        JSON.stringify({ parcelaVenda: opcoes.parcela }),
        opcoes.ncm === undefined ? "49111090" : opcoes.ncm,
        opcoes.csosn === undefined ? "102" : opcoes.csosn,
      ],
    );
    await pool.query(
      `insert into pagamentos_recebimentos (
          empresa_id, venda_id, valor, forma_pagamento, ordem, status, chave_idempotencia, usuario_id, origem
       ) values ($1,$2,$3,$4,1,'CONFIRMADO',$5,$6,'pdv')`,
      [
        empresaId,
        vendaId,
        opcoes.totalComercial,
        opcoes.formaPagamento ?? "Dinheiro",
        `pag-g-${vendaId}-${randomBytes(3).toString("hex")}`,
        usuarioId,
      ],
    );
    return vendaId;
  }

  const a1 = a1FixtureValido();
  const tls = { pfx: a1.pkcs12, senha: a1.senha, ca: sim.ca };
  const repo = criarRepositorioEmissaoNfce65(pool);

  function fluxoVenda(vendaId, extra = {}) {
    return {
      databaseUrl: banco.url,
      pool,
      empresaId,
      vendaId,
      mapaPagamentos: mapaFixture,
      crt: "1",
      classificarVendaComoFiscal: extra.classificarVendaComoFiscal ?? true,
      serie: "1",
      a1: { pkcs12: a1.pkcs12, senha: a1.senha, cnpjEmitente: a1.cnpj },
      csc: cscFixture,
      soapUrl: sim.url,
      tls,
      ...extra,
    };
  }

  const parcelaFiscal = {
    quantidadeFiscal: "1.0000",
    quantidadeNaoFiscal: "0.0000",
    valorFiscal: "10.00",
    valorNaoFiscal: "0.00",
  };
  const parcelaGerencial = {
    quantidadeFiscal: "0.0000",
    quantidadeNaoFiscal: "1.0000",
    valorFiscal: "0.00",
    valorNaoFiscal: "10.00",
  };
  const parcelaMista = {
    quantidadeFiscal: "1.0000",
    quantidadeNaoFiscal: "2.0000",
    valorFiscal: "10.00",
    valorNaoFiscal: "20.00",
  };

  limparTentativasSoapNfce65();
  const vendaFiscal = await criarVendaComposta({
    numero: 1,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscal,
  });
  const fiscal = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaFiscal));
  assert.equal(fiscal.documento.estado, "autorizada");
  assert.equal(fiscal.composicao.totalComercial, "10.00");
  assert.equal(fiscal.composicao.totalFiscal, "10.00");
  assert.equal(fiscal.composicao.totalGerencial, "0.00");
  assert.equal(xmlTag(fiscal.xmlAssinado, "vNF"), "10.00");
  assert.equal(xmlTag(fiscal.xmlAssinado, "qCom"), "1.0000");
  assert.equal(validarXsdOficialNfce65(fiscal.xmlAssinado).ok, true);
  await gravar("venda-100-fiscal.xml", fiscal.xmlAssinado);
  await gravar("composicao-100-fiscal.json", JSON.stringify(fiscal.composicao, null, 2));

  const vendaGerencial = await criarVendaComposta({
    numero: 2,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaGerencial,
    codigo: "SKU-G-GER",
    descricao: "ITEM GERENCIAL FIXTURE",
  });
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaGerencial)),
    (error) => error instanceof ErroNfce65 && error.codigo === "COMPOSICAO_FISCAL_RECUSADA",
  );
  const docsGerencial = await pool.query("select count(*)::int as n from documentos_fiscais where venda_id = $1", [vendaGerencial]);
  assert.equal(docsGerencial.rows[0].n, 0);

  limparTentativasSoapNfce65();
  const vendaMista = await criarVendaComposta({
    numero: 3,
    f12Ativo: true,
    quantidade: "3.0000",
    precoUnitario: "10.00",
    totalComercial: "30.00",
    parcela: parcelaMista,
    codigo: "SKU-G-MIX",
    descricao: "ITEM MISTO FIXTURE",
  });
  const mista = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaMista));
  assert.equal(mista.documento.estado, "autorizada");
  assert.equal(mista.composicao.totalComercial, "30.00");
  assert.equal(mista.composicao.totalFiscal, "10.00");
  assert.equal(mista.composicao.totalGerencial, "20.00");
  assert.notEqual(mista.composicao.totalComercial, mista.composicao.totalFiscal);
  assert.equal(mista.composicao.pagamentosOriginais[0].valor, "30.00");
  assert.equal(mista.composicao.pagamentosFiscais[0].valor, "10.00");
  assert.equal(xmlTag(mista.xmlAssinado, "vNF"), "10.00");
  assert.equal(xmlTag(mista.xmlAssinado, "vProd"), "10.00");
  assert.equal(xmlTag(mista.xmlAssinado, "vPag"), "10.00");
  assert.equal(xmlTag(mista.xmlAssinado, "qCom"), "1.0000");
  assert.equal(somaTags(mista.xmlAssinado, "vPag"), 10);
  assert.doesNotMatch(mista.xmlAssinado, /20\.00/);
  assert.doesNotMatch(mista.xmlAssinado, /30\.00/);
  assert.doesNotMatch(mista.xmlAssinado, /3\.0000/);
  assert.equal(validarXsdOficialNfce65(mista.xmlAssinado).ok, true);
  const pagamentoMisto = await pool.query(
    "select forma_pagamento, valor from pagamentos_recebimentos where venda_id = $1",
    [vendaMista],
  );
  assert.equal(pagamentoMisto.rows[0].valor, "30.00");
  assert.equal(pagamentoMisto.rows[0].forma_pagamento, "Dinheiro");
  await gravar("venda-mista.xml", mista.xmlAssinado);
  await gravar("composicao-mista.json", JSON.stringify({
    composicao: mista.composicao,
    pagamentoOriginalPreservado: pagamentoMisto.rows[0],
    xml: {
      vNF: xmlTag(mista.xmlAssinado, "vNF"),
      vProd: xmlTag(mista.xmlAssinado, "vProd"),
      vPag: xmlTag(mista.xmlAssinado, "vPag"),
      qCom: xmlTag(mista.xmlAssinado, "qCom"),
    },
  }, null, 2));

  const vendaF12Off = await criarVendaComposta({
    numero: 4,
    f12Ativo: false,
    quantidade: "3.0000",
    precoUnitario: "10.00",
    totalComercial: "30.00",
    parcela: parcelaMista,
  });
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaF12Off)),
    (error) => error instanceof ErroNfce65 && error.codigo === "COMPOSICAO_FISCAL_RECUSADA",
  );

  const vendaF12On = await criarVendaComposta({
    numero: 5,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscal,
  });
  const f12On = await comporPedidoXmlDaVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaF12On,
    mapaPagamentos: mapaFixture,
    classificarVendaComoFiscal: true,
    crt: "1",
  });
  assert.equal(f12On.f12Ativo, true);
  assert.equal(f12On.pedido.itens.length, 1);

  const vendaSemMapa = await criarVendaComposta({
    numero: 6,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscal,
  });
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaSemMapa, { mapaPagamentos: null })),
    (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_AUSENTE",
  );

  const vendaPagamentoNaoClassificado = await criarVendaComposta({
    numero: 7,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscal,
    formaPagamento: "CartaoCredito",
  });
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaPagamentoNaoClassificado)),
    (error) => error instanceof ErroNfce65 && error.codigo === "FORMA_PAGAMENTO_SEM_CODIGO",
  );

  const vendaClassificacaoIncompleta = await criarVendaComposta({
    numero: 8,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscal,
    ncm: null,
  });
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaClassificacaoIncompleta)),
    (error) => error instanceof ErroNfce65 && error.codigo === "CLASSIFICACAO_FISCAL_INCOMPLETA",
  );

  const vendaSemCliente = await criarVendaComposta({
    numero: 9,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscal,
    comCliente: false,
  });
  const compostaSemCliente = await comporPedidoXmlDaVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaSemCliente,
    mapaPagamentos: mapaFixture,
    classificarVendaComoFiscal: true,
    crt: "1",
  });
  assert.equal(compostaSemCliente.pedido.destinatario, null);
  const emitidaSemCliente = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaSemCliente));
  assert.equal(emitidaSemCliente.documento.estado, "autorizada");
  const docSemCliente = await pool.query(
    "select cliente_id, xml_enviado from documentos_fiscais where id = $1",
    [emitidaSemCliente.documento.id],
  );
  assert.equal(docSemCliente.rows[0].cliente_id, null);
  assert.equal(String(docSemCliente.rows[0].xml_enviado ?? "").includes("<dest>"), false);

  limparTentativasSoapNfce65();
  sim.definirModo("rejeicao");
  const vendaRej = await criarVendaComposta({
    numero: 10,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscal,
  });
  const rejeitado = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaRej));
  assert.equal(rejeitado.documento.estado, "rejeitada");
  const numeroRej = rejeitado.documento.numero;
  sim.definirModo("autorizacao");
  limparTentativasSoapNfce65();
  const reprocessado = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaRej));
  assert.equal(reprocessado.documento.id, rejeitado.documento.id);
  assert.equal(reprocessado.documento.numero, numeroRej);
  assert.equal(reprocessado.documento.estado, "autorizada");
  await gravar("historico-rejeicao.json", JSON.stringify({
    tentativas: await repo.listarTentativas(rejeitado.documento.id),
    historico: await repo.listarHistorico(rejeitado.documento.id),
  }, null, 2));

  const poolReinicio = new pg.Pool({ connectionString: banco.url });
  const recuperado = await recuperarFluxoTesteNfce65({
    databaseUrl: banco.url,
    pool: poolReinicio,
    documentoId: mista.documento.id,
  });
  assert.equal(recuperado.estado, "autorizada");
  assert.equal(recuperado.xmlEnviado, mista.xmlAssinado);
  await poolReinicio.end();

  const evidencia = await pool.query(`
    select d.id, d.venda_id, d.status, d.serie, d.numero, d.n_prot, v.total_snapshot, v.f12_ativo_snapshot
    from documentos_fiscais d
    join vendas v on v.id = d.venda_id
    where d.natureza_emissao = 'oficial'
    order by d.id
  `);
  await gravar("banco-descartavel.json", JSON.stringify({
    banco: banco.nome,
    documentos: evidencia.rows,
  }, null, 2));
  await gravar("exclusao-gerencial.json", JSON.stringify({
    vendaMista: {
      totalComercial: "30.00",
      totalFiscal: "10.00",
      totalGerencialExcluido: "20.00",
      pagamentoOriginal: "30.00",
      pagamentoFiscalXml: "10.00",
      xmlContem20: /20\.00/.test(mista.xmlAssinado),
      xmlContem30: /30\.00/.test(mista.xmlAssinado),
    },
    vendaGerencial: { documentoCriado: false },
    f12Off: { emissao: "recusada", politica: "nao_emitido" },
  }, null, 2));

  assert.throws(
    () => emitirNfce65Oficial(pedidoXmlFixture()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) assert.deepEqual(oficialDepois, oficialAntes);
});
