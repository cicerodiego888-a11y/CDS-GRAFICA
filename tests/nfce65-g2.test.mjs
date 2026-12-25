/**
 * CG-NFCE65 G2 — composição fiscal/gerencial e política do dinheiro.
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
  classificarComposicaoVendaNfce65,
  comporPedidoXmlDaVendaNfce65,
  emitirFluxoTesteDaVendaNfce65,
  emitirNfce65Oficial,
  faixaFiscalPermitidaG2,
  limparTentativasSoapNfce65,
  validarXsdOficialNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture } from "./fixtures/nfce65-etapa-b.mjs";
import { a1FixtureValido } from "./fixtures/nfce65-etapa-c-a1.mjs";
import { iniciarSimuladorNfce65 } from "./fixtures/nfce65-etapa-d-simulador.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0030 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.proposta.sql"), "utf8");
const saida = resolve(rootDir, "docs/auditoria/nfce65-g2");
const cscFixture = { ambiente: "homologacao", identificadorCsc: "000001", csc: "CSCFIXTUREETAPAC01" };
const mapaFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-23",
  fonteAprovacao: "fixture-g2-nao-oficial",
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
  const databaseName = `cds_nfce65g2_${randomBytes(6).toString("hex")}`;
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

test("G2 aplica política do dinheiro e preserva composição fiscal/gerencial", { timeout: 300000 }, async (t) => {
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
  await adminDb.query(`
    create table g2_recebimentos_classificados (
      id serial primary key,
      venda_id integer not null,
      forma_pagamento text not null,
      valor numeric(14,2) not null,
      valor_fiscal numeric(14,2) not null,
      valor_nao_fiscal numeric(14,2) not null,
      tipo_recebimento text not null
    )
  `);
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
      "insert into empresas (razao_social, cnpj, uf) values ('CDS FIXTURE G2', '11222333000181', 'CE') returning id",
    )).rows[0].id;
  }
  const clienteId = (await pool.query(
    "insert into clientes (empresa_id, nome) values ($1, 'CONSUMIDOR FIXTURE') returning id",
    [empresaId],
  )).rows[0].id;
  const usuarioId = (await pool.query(
    `insert into usuarios (empresa_id, nome, email, senha_hash, perfil)
     values ($1, 'OPERADOR FIXTURE G2', $2, 'fixture', 'operador') returning id`,
    [empresaId, `operador-g2-${randomBytes(3).toString("hex")}@fixture.local`],
  )).rows[0].id;

  async function criarItem(codigo, unidade, preco) {
    return (await pool.query(
      `insert into itens (
          empresa_id, codigo, nome, tipo, unidade_comercial, preco_venda, regra_preco,
          natureza_fiscal, ncm, cfop, csosn, origem_mercadoria
       ) values ($1, $2, $3, 'produto', $4, $5, '{"modalidade":"unidade"}',
          'mercadoria', '49111090', '5102', '102', '0') returning id`,
      [empresaId, codigo, codigo, unidade, preco],
    )).rows[0].id;
  }

  const itemUn = await criarItem("SKU-G2-UN", "UN", 10);
  const itemKg = await criarItem("SKU-G2-KG", "KG", 10);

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

  async function criarVenda(opcoes) {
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
        clienteId,
        `fixture-g2-${opcoes.numero}-${randomBytes(3).toString("hex")}`,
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
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'49111090','5102','mercadoria','102','0')`,
      [
        vendaId,
        opcoes.itemId ?? itemUn,
        opcoes.codigo ?? "SKU-G2-UN",
        opcoes.descricao ?? "ITEM G2",
        opcoes.quantidade,
        opcoes.unidade ?? "UN",
        opcoes.precoUnitario,
        opcoes.totalComercial,
        JSON.stringify({ parcelaVenda: opcoes.parcela }),
      ],
    );
    const pagamentos = opcoes.pagamentos ?? [{ formaPagamento: "Dinheiro", valor: opcoes.totalComercial }];
    for (let i = 0; i < pagamentos.length; i += 1) {
      await pool.query(
        `insert into pagamentos_recebimentos (
            empresa_id, venda_id, valor, forma_pagamento, ordem, status, chave_idempotencia, usuario_id, origem
         ) values ($1,$2,$3,$4,$5,'CONFIRMADO',$6,$7,'pdv')`,
        [
          empresaId,
          vendaId,
          pagamentos[i].valor,
          pagamentos[i].formaPagamento,
          i + 1,
          `pag-g2-${vendaId}-${i}-${randomBytes(3).toString("hex")}`,
          usuarioId,
        ],
      );
    }
    return vendaId;
  }

  async function persistirRecebimentos(vendaId, classificados) {
    for (const rec of classificados) {
      await pool.query(
        `insert into g2_recebimentos_classificados
          (venda_id, forma_pagamento, valor, valor_fiscal, valor_nao_fiscal, tipo_recebimento)
         values ($1,$2,$3,$4,$5,$6)`,
        [vendaId, rec.formaPagamento, rec.valor, rec.valorFiscal, rec.valorNaoFiscal, rec.tipoRecebimento],
      );
    }
  }

  const a1 = a1FixtureValido();
  const tls = { pfx: a1.pkcs12, senha: a1.senha, ca: sim.ca };

  function fluxoVenda(vendaId, extra = {}) {
    return {
      databaseUrl: banco.url,
      pool,
      empresaId,
      vendaId,
      mapaPagamentos: mapaFixture,
      crt: "1",
      serie: "1",
      a1: { pkcs12: a1.pkcs12, senha: a1.senha, cnpjEmitente: a1.cnpj },
      csc: cscFixture,
      soapUrl: sim.url,
      tls,
      ...extra,
    };
  }

  const parcelaFiscalUn = {
    quantidadeFiscal: "1.0000",
    quantidadeNaoFiscal: "0.0000",
    valorFiscal: "10.00",
    valorNaoFiscal: "0.00",
  };
  const parcelaMistaUn = {
    quantidadeFiscal: "1.0000",
    quantidadeNaoFiscal: "2.0000",
    valorFiscal: "10.00",
    valorNaoFiscal: "20.00",
  };
  const parcelaGerencialUn = {
    quantidadeFiscal: "0.0000",
    quantidadeNaoFiscal: "1.0000",
    valorFiscal: "0.00",
    valorNaoFiscal: "10.00",
  };
  const parcelaKg = {
    quantidadeFiscal: "0.5000",
    quantidadeNaoFiscal: "0.2500",
    valorFiscal: "5.00",
    valorNaoFiscal: "2.50",
  };

  const evidencias = {};

  const vendaDinheiroOff = await criarVenda({
    numero: 1,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
  });
  const dinheiroOff = await classificarComposicaoVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaDinheiroOff,
    classificarVendaComoFiscal: false,
  });
  assert.equal(dinheiroOff.politicaAplicada, "dinheiro_padrao_gerencial");
  assert.equal(dinheiroOff.totalComercial, "10.00");
  assert.equal(dinheiroOff.totalFiscal, "0.00");
  assert.equal(dinheiroOff.totalGerencial, "10.00");
  assert.equal(dinheiroOff.recebimentosClassificados[0].tipoRecebimento, "nao_fiscal");
  await persistirRecebimentos(vendaDinheiroOff, dinheiroOff.recebimentosClassificados);
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaDinheiroOff, { classificarVendaComoFiscal: false })),
    (error) => error instanceof ErroNfce65 && error.codigo === "COMPOSICAO_FISCAL_RECUSADA",
  );
  evidencias.dinheiroOff = {
    totalComercial: dinheiroOff.totalComercial,
    totalFiscal: dinheiroOff.totalFiscal,
    totalGerencial: dinheiroOff.totalGerencial,
    xml: "recusado",
  };

  limparTentativasSoapNfce65();
  const vendaDinheiroOn = await criarVenda({
    numero: 2,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
  });
  const dinheiroOn = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaDinheiroOn, { classificarVendaComoFiscal: true }));
  assert.equal(dinheiroOn.documento.estado, "autorizada");
  assert.equal(dinheiroOn.composicao.totalFiscal, "10.00");
  assert.equal(xmlTag(dinheiroOn.xmlAssinado, "vNF"), "10.00");
  assert.equal(xmlTag(dinheiroOn.xmlAssinado, "qCom"), "1.0000");
  assert.equal(validarXsdOficialNfce65(dinheiroOn.xmlAssinado).ok, true);
  await persistirRecebimentos(vendaDinheiroOn, dinheiroOn.composicao.recebimentosClassificados);
  await gravar("dinheiro-marcado.xml", dinheiroOn.xmlAssinado);
  evidencias.dinheiroOn = { totalFiscal: dinheiroOn.composicao.totalFiscal, xml: "autorizada-teste" };

  const vendaMistaOn = await criarVenda({
    numero: 3,
    f12Ativo: true,
    quantidade: "3.0000",
    precoUnitario: "10.00",
    totalComercial: "30.00",
    parcela: parcelaMistaUn,
    pagamentos: [
      { formaPagamento: "Dinheiro", valor: "12.00" },
      { formaPagamento: "PIX", valor: "18.00" },
    ],
  });
  const faixaMista = faixaFiscalPermitidaG2("3.0000", "1.0000", "10.0000");
  assert.equal(faixaMista.quantidadeFiscalMax, "1.0000");
  limparTentativasSoapNfce65();
  const mistaOn = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaMistaOn, { classificarVendaComoFiscal: true }));
  assert.equal(mistaOn.composicao.totalComercial, "30.00");
  assert.equal(mistaOn.composicao.totalFiscal, "10.00");
  assert.equal(mistaOn.composicao.totalGerencial, "20.00");
  assert.equal(xmlTag(mistaOn.xmlAssinado, "vNF"), "10.00");
  assert.equal(xmlTag(mistaOn.xmlAssinado, "qCom"), "1.0000");
  assert.doesNotMatch(mistaOn.xmlAssinado, /20\.00/);
  assert.doesNotMatch(mistaOn.xmlAssinado, /30\.00/);
  assert.doesNotMatch(mistaOn.xmlAssinado, /3\.0000/);
  assert.equal(validarXsdOficialNfce65(mistaOn.xmlAssinado).ok, true);
  await persistirRecebimentos(vendaMistaOn, mistaOn.composicao.recebimentosClassificados);
  await gravar("misto-marcado.xml", mistaOn.xmlAssinado);
  evidencias.mistaOn = {
    totalComercial: mistaOn.composicao.totalComercial,
    totalFiscal: mistaOn.composicao.totalFiscal,
    recebimentos: mistaOn.composicao.recebimentosClassificados,
  };

  const vendaMistaOff = await criarVenda({
    numero: 4,
    f12Ativo: true,
    quantidade: "3.0000",
    precoUnitario: "10.00",
    totalComercial: "30.00",
    parcela: parcelaMistaUn,
    pagamentos: [
      { formaPagamento: "Dinheiro", valor: "12.00" },
      { formaPagamento: "PIX", valor: "18.00" },
    ],
  });
  const mistaOff = await classificarComposicaoVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaMistaOff,
    classificarVendaComoFiscal: false,
  });
  assert.equal(mistaOff.lacunaMistoDesmarcado, true);
  assert.equal(mistaOff.politicaAplicada, "parcela_persistida");
  assert.equal(mistaOff.totalFiscal, "10.00");
  assert.equal(mistaOff.totalGerencial, "20.00");
  evidencias.mistaOff = {
    comportamentoAtual: "parcela persistida da baixa, independente do pagamento",
    lacunaPo: "PO ainda não aprovou regra de classificação para misto desmarcado",
    totalFiscalAtual: mistaOff.totalFiscal,
    totalGerencialAtual: mistaOff.totalGerencial,
  };

  const vendaF12Off = await criarVenda({
    numero: 5,
    f12Ativo: false,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  });
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaF12Off, { classificarVendaComoFiscal: true })),
    (error) => error instanceof ErroNfce65 && error.codigo === "COMPOSICAO_FISCAL_RECUSADA",
  );

  limparTentativasSoapNfce65();
  const vendaPix = await criarVenda({
    numero: 6,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  });
  const pix = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaPix));
  assert.equal(pix.composicao.totalFiscal, "10.00");
  assert.equal(xmlTag(pix.xmlAssinado, "tPag") !== null || /<tPag>/.test(pix.xmlAssinado), true);

  const vendaDebito = await criarVenda({
    numero: 7,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
    pagamentos: [{ formaPagamento: "Cartão de débito", valor: "10.00" }],
  });
  const debito = await comporPedidoXmlDaVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaDebito,
    mapaPagamentos: mapaFixture,
    crt: "1",
  });
  assert.equal(debito.pagamentosFiscais[0].formaPagamento, "Cartão de débito");

  const vendaCredito = await criarVenda({
    numero: 8,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
    pagamentos: [{ formaPagamento: "Cartão de crédito", valor: "10.00" }],
  });
  const credito = await comporPedidoXmlDaVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaCredito,
    mapaPagamentos: mapaFixture,
    crt: "1",
  });
  assert.equal(credito.pagamentosFiscais[0].formaPagamento, "Cartão de crédito");

  const vendaInsuficiente = await criarVenda({
    numero: 9,
    f12Ativo: true,
    quantidade: "3.0000",
    precoUnitario: "10.00",
    totalComercial: "30.00",
    parcela: parcelaMistaUn,
    pagamentos: [{ formaPagamento: "PIX", valor: "30.00" }],
  });
  const insuficiente = await classificarComposicaoVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaInsuficiente,
  });
  assert.equal(insuficiente.parcelasComposicao[0].parcela.quantidadeFiscal, "1.0000");
  assert.equal(insuficiente.totalFiscal, "10.00");
  assert.equal(faixaFiscalPermitidaG2("3.0000", "1.0000", "2.0000").quantidadeFiscalMax, "1.0000");

  const vendaSoGerencial = await criarVenda({
    numero: 10,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaGerencialUn,
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  });
  await assert.rejects(
    () => emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaSoGerencial)),
    (error) => error instanceof ErroNfce65 && error.codigo === "COMPOSICAO_FISCAL_RECUSADA",
  );

  const vendaKg = await criarVenda({
    numero: 11,
    f12Ativo: true,
    quantidade: "0.7500",
    precoUnitario: "10.00",
    totalComercial: "7.50",
    parcela: parcelaKg,
    unidade: "KG",
    itemId: itemKg,
    codigo: "SKU-G2-KG",
    pagamentos: [{ formaPagamento: "PIX", valor: "7.50" }],
  });
  const kg = await comporPedidoXmlDaVendaNfce65({
    databaseUrl: banco.url,
    pool,
    empresaId,
    vendaId: vendaKg,
    mapaPagamentos: mapaFixture,
    crt: "1",
  });
  assert.equal(kg.pedido.itens[0].quantidade, "0.5000");
  assert.equal(kg.totalFiscal, "5.00");
  assert.equal(kg.totalGerencial, "2.50");
  assert.equal(kg.totalComercial, "7.50");

  const vendaFracaoUn = await criarVenda({
    numero: 12,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: {
      quantidadeFiscal: "0.5000",
      quantidadeNaoFiscal: "0.5000",
      valorFiscal: "5.00",
      valorNaoFiscal: "5.00",
    },
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  });
  await assert.rejects(
    () => classificarComposicaoVendaNfce65({
      databaseUrl: banco.url,
      pool,
      empresaId,
      vendaId: vendaFracaoUn,
    }),
    (error) => error instanceof ErroNfce65 && error.codigo === "COMPOSICAO_FISCAL_RECUSADA",
  );

  limparTentativasSoapNfce65();
  const vendaConcA = await criarVenda({
    numero: 13,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  });
  const vendaConcB = await criarVenda({
    numero: 14,
    f12Ativo: true,
    quantidade: "1.0000",
    precoUnitario: "10.00",
    totalComercial: "10.00",
    parcela: parcelaFiscalUn,
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  });
  const [concA, concB] = await Promise.all([
    emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaConcA)),
    emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaConcB)),
  ]);
  assert.notEqual(concA.documento.numero, concB.documento.numero);
  const repetida = await emitirFluxoTesteDaVendaNfce65(fluxoVenda(vendaConcA));
  assert.equal(repetida.documento.id, concA.documento.id);
  assert.equal(repetida.documento.numero, concA.documento.numero);

  const recs = await pool.query(
    "select venda_id, tipo_recebimento, valor, valor_fiscal, valor_nao_fiscal from g2_recebimentos_classificados order by id",
  );
  const comercialDinheiroOff = await pool.query("select total_snapshot from vendas where id = $1", [vendaDinheiroOff]);
  assert.equal(comercialDinheiroOff.rows[0].total_snapshot, "10.00");
  await gravar("evidencias.json", JSON.stringify({
    banco: banco.nome,
    evidencias,
    recebimentosClassificadosDescartaveis: recs.rows,
    concorrencia: { numeros: [concA.documento.numero, concB.documento.numero] },
    idempotencia: { documentoId: repetida.documento.id, numero: repetida.documento.numero },
  }, null, 2));

  assert.throws(
    () => emitirNfce65Oficial(pedidoXmlFixture()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) assert.deepEqual(oficialDepois, oficialAntes);
});
