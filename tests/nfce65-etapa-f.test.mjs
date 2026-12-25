/**
 * CG-NFCE65-OFICIAL Etapa F — fluxo integrado em PostgreSQL descartável e simulador local.
 * Não usa cds_Grafica, A1/CSC reais nem SVRS/SEFAZ.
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
  consultarReciboFluxoTesteNfce65,
  criarRepositorioEmissaoNfce65,
  emitirFluxoTesteNfce65,
  emitirNfce65Oficial,
  limparTentativasSoapNfce65,
  reconciliarFluxoTesteNfce65,
  recuperarFluxoTesteNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture } from "./fixtures/nfce65-etapa-b.mjs";
import { a1FixtureExpirado, a1FixtureValido } from "./fixtures/nfce65-etapa-c-a1.mjs";
import { iniciarSimuladorNfce65 } from "./fixtures/nfce65-etapa-d-simulador.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0030 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.proposta.sql"), "utf8");
const sql0033 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-sem-cliente-persistencia-02/0033_cg_nfce_cliente_id_anulavel.sql"), "utf8");
const saida = resolve(rootDir, "docs/auditoria/nfce65-etapa-f");
const cscFixture = { ambiente: "homologacao", identificadorCsc: "000001", csc: "CSCFIXTUREETAPAC01" };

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
  const databaseName = `cds_nfce65f_${randomBytes(6).toString("hex")}`;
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

test("Etapa F integra emissão, SOAP local, persistência e recuperação", { timeout: 180000 }, async (t) => {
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
      "insert into empresas (razao_social, cnpj, uf) values ('CDS FIXTURE ETAPA F', '11222333000181', 'CE') returning id",
    )).rows[0].id;
  }
  const clienteId = (await pool.query(
    "insert into clientes (empresa_id, nome) values ($1, 'CONSUMIDOR FIXTURE') returning id",
    [empresaId],
  )).rows[0].id;

  async function criarVenda(numero, comCliente = true) {
    if (!comCliente) {
      await pool.query("alter table vendas alter column cliente_id drop not null");
    }
    const venda = await pool.query(
      `insert into vendas (
          empresa_id, numero, cliente_id, origem, pedido_numero_snapshot, pedido_origem_snapshot,
          pedido_status_snapshot, cliente_nome_snapshot, chave_importacao
       ) values ($1,$2,$3,'pdv',$2,'pdv','confirmada','CONSUMIDOR FIXTURE',$4)
       returning id`,
      [empresaId, numero, comCliente ? clienteId : null, `fixture-etapa-f-${numero}-${randomBytes(3).toString("hex")}`],
    );
    return venda.rows[0].id;
  }

  const a1 = a1FixtureValido();
  const tls = { pfx: a1.pkcs12, senha: a1.senha, ca: sim.ca };
  const repo = criarRepositorioEmissaoNfce65(pool);

  function pedidoDe(vendaId, extra = {}) {
    return pedidoXmlFixture({
      empresaId,
      vendaId,
      codigoNumerico: String(10000000 + vendaId).slice(-8),
      ...extra,
    });
  }

  function fluxoDe(vendaId, extra = {}) {
    return {
      databaseUrl: banco.url,
      pool,
      pedido: pedidoDe(vendaId),
      serie: "1",
      a1: { pkcs12: a1.pkcs12, senha: a1.senha, cnpjEmitente: a1.cnpj },
      csc: cscFixture,
      soapUrl: sim.url,
      tls,
      ...extra,
    };
  }

  limparTentativasSoapNfce65();
  const vendaAuth = await criarVenda(1);
  const autorizado = await emitirFluxoTesteNfce65(fluxoDe(vendaAuth));
  assert.equal(autorizado.httpStatus, 200);
  assert.equal(autorizado.documento.estado, "autorizada");
  assert.ok(autorizado.documento.nProt);
  assert.equal(autorizado.documento.nRec, null);
  assert.match(autorizado.xmlAssinado ?? "", /<Signature/);
  await gravar("autorizacao.xml", autorizado.xmlAssinado);
  await gravar("autorizacao-soap-req.xml", sim.estado.ultimoPedido ?? "");
  await gravar("historico-autorizacao.json", JSON.stringify(await repo.listarHistorico(autorizado.documento.id), null, 2));

  const jaAutorizado = await emitirFluxoTesteNfce65(fluxoDe(vendaAuth));
  assert.equal(jaAutorizado.documento.id, autorizado.documento.id);
  assert.equal(jaAutorizado.httpStatus, null);

  limparTentativasSoapNfce65();
  sim.definirModo("rejeicao");
  const vendaRej = await criarVenda(2);
  const rejeitado = await emitirFluxoTesteNfce65(fluxoDe(vendaRej));
  assert.equal(rejeitado.documento.estado, "rejeitada");
  const numeroRej = rejeitado.documento.numero;
  sim.definirModo("autorizacao");
  limparTentativasSoapNfce65();
  const reprocessado = await emitirFluxoTesteNfce65(fluxoDe(vendaRej));
  assert.equal(reprocessado.documento.id, rejeitado.documento.id);
  assert.equal(reprocessado.documento.numero, numeroRej);
  assert.equal(reprocessado.documento.estado, "autorizada");
  const tentativasRej = await repo.listarTentativas(rejeitado.documento.id);
  assert.equal(tentativasRej.length, 2);
  await gravar("historico-rejeicao.json", JSON.stringify({
    tentativas: tentativasRej,
    historico: await repo.listarHistorico(rejeitado.documento.id),
  }, null, 2));

  limparTentativasSoapNfce65();
  sim.definirModo("recibo");
  const vendaRec = await criarVenda(3);
  const recibo = await emitirFluxoTesteNfce65(fluxoDe(vendaRec));
  assert.equal(recibo.httpStatus, 200);
  assert.equal(recibo.documento.estado, "aguardando_recibo");
  assert.ok(recibo.documento.nRec);
  assert.equal(recibo.documento.nProt, null);
  const aposRecibo = await consultarReciboFluxoTesteNfce65({ ...fluxoDe(vendaRec), documentoId: recibo.documento.id });
  assert.equal(aposRecibo.documento.estado, "autorizada");
  assert.ok(aposRecibo.documento.nProt);
  assert.notEqual(aposRecibo.documento.nRec, aposRecibo.documento.nProt);
  await gravar("recibo-soap-req.xml", sim.estado.ultimoPedido ?? "");

  limparTentativasSoapNfce65();
  sim.definirModo("autorizacao", 400);
  const vendaTimeout = await criarVenda(4);
  const timeout = await emitirFluxoTesteNfce65({ ...fluxoDe(vendaTimeout), timeoutMs: 80 });
  assert.equal(timeout.documento.estado, "reconciliacao");
  await assert.rejects(
    () => emitirFluxoTesteNfce65(fluxoDe(vendaTimeout)),
    (error) => error instanceof ErroNfce65 && error.codigo === "RETRANSMISSAO_SEM_CONSULTA",
  );

  const poolReinicio = new pg.Pool({ connectionString: banco.url });
  const recuperado = await recuperarFluxoTesteNfce65({
    databaseUrl: banco.url,
    pool: poolReinicio,
    documentoId: timeout.documento.id,
  });
  assert.equal(recuperado.estado, "reconciliacao");
  assert.equal(recuperado.xmlEnviado, timeout.xmlAssinado);
  await poolReinicio.end();

  sim.definirModo("consulta_nao_encontrada");
  const consulta = await reconciliarFluxoTesteNfce65({ ...fluxoDe(vendaTimeout), documentoId: timeout.documento.id });
  assert.equal(consulta.consulta.situacao, "nao_encontrada");
  assert.equal(consulta.documento.estado, "reconciliacao");

  limparTentativasSoapNfce65();
  sim.definirModo("autorizacao");
  const vendaCaixaA = await criarVenda(5);
  const vendaCaixaB = await criarVenda(6);
  const [caixaA, caixaB] = await Promise.all([
    emitirFluxoTesteNfce65(fluxoDe(vendaCaixaA)),
    emitirFluxoTesteNfce65(fluxoDe(vendaCaixaB)),
  ]);
  assert.notEqual(caixaA.documento.numero, caixaB.documento.numero);
  assert.equal(caixaA.documento.estado, "autorizada");
  assert.equal(caixaB.documento.estado, "autorizada");

  const vendaSemCliente = await criarVenda(7, false);
  const emitidaSemCliente = await emitirFluxoTesteNfce65(fluxoDe(vendaSemCliente));
  assert.equal(emitidaSemCliente.documento.estado, "autorizada");
  const docSemCliente = await pool.query(
    "select cliente_id from documentos_fiscais where id = $1",
    [emitidaSemCliente.documento.id],
  );
  assert.equal(docSemCliente.rows[0].cliente_id, null);

  const vendaAssinatura = await criarVenda(8);
  const a1Ruim = a1FixtureExpirado();
  await assert.rejects(
    () => emitirFluxoTesteNfce65({
      ...fluxoDe(vendaAssinatura),
      a1: { pkcs12: a1Ruim.pkcs12, senha: a1Ruim.senha, cnpjEmitente: a1Ruim.cnpj },
    }),
    (error) => error instanceof ErroNfce65 && (error.codigo === "CERTIFICADO_EXPIRADO" || error.codigo === "ASSINATURA_INVALIDA"),
  );

  const vendaXsd = await criarVenda(9);
  await assert.rejects(
    () => emitirFluxoTesteNfce65({
      ...fluxoDe(vendaXsd),
      validarXsd: () => ({ ok: false, erros: ["XSD fixture invalido"] }),
    }),
    (error) => error instanceof ErroNfce65 && error.codigo === "XSD_INVALIDO",
  );

  const vendaPersistAntes = await criarVenda(10);
  const pedidosAntes = sim.estado.pedidos;
  const repoFalhoAntes = {
    ...repo,
    persistirTentativa: async () => {
      throw new ErroNfce65("TENTATIVA_NAO_PERSISTIDA", "Falha injetada antes do envio.");
    },
  };
  await assert.rejects(
    () => emitirFluxoTesteNfce65({ ...fluxoDe(vendaPersistAntes), repositorio: repoFalhoAntes }),
    (error) => error instanceof ErroNfce65 && error.codigo === "TENTATIVA_NAO_PERSISTIDA",
  );
  assert.equal(sim.estado.pedidos, pedidosAntes);

  limparTentativasSoapNfce65();
  const vendaPersistDepois = await criarVenda(11);
  const repoFalhoDepois = {
    ...repo,
    registrarAutorizacao: async () => {
      throw new Error("falha injetada depois do envio");
    },
  };
  await assert.rejects(
    () => emitirFluxoTesteNfce65({ ...fluxoDe(vendaPersistDepois), repositorio: repoFalhoDepois }),
  );
  const depois = await repo.recuperarPorVenda({ empresaId, vendaId: vendaPersistDepois, ambiente: "homologacao" });
  assert.equal(depois?.estado, "reconciliacao");
  await assert.rejects(
    () => emitirFluxoTesteNfce65(fluxoDe(vendaPersistDepois)),
    (error) => error instanceof ErroNfce65 && error.codigo === "RETRANSMISSAO_SEM_CONSULTA",
  );

  const evidencia = await pool.query(`
    select id, venda_id, status, serie, numero, n_recibo, n_prot, tentativas
    from documentos_fiscais
    where natureza_emissao = 'oficial'
    order by id
  `);
  await gravar("banco-descartavel.json", JSON.stringify({
    banco: banco.nome,
    documentos: evidencia.rows,
  }, null, 2));

  assert.throws(
    () => emitirNfce65Oficial(pedidoXmlFixture()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) assert.deepEqual(oficialDepois, oficialAntes);
});
