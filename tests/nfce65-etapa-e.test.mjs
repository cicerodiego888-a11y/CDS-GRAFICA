/**
 * CG-NFCE65-OFICIAL Etapa E — persistência em PostgreSQL descartável.
 * Não escreve em cds_Grafica, não aplica 0030 no banco oficial e não chama SEFAZ.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  ErroNfce65,
  criarRepositorioEmissaoNfce65,
  exigirBancoDescartavelNfce65,
} from "../src/lib/nfce65/index.ts";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0030 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.proposta.sql"), "utf8");
const sqlRollback = await readFile(resolve(rootDir, "docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.rollback.proposta.sql"), "utf8");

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
    const hostOk = host === "*" || host === "127.0.0.1" || host === "localhost";
    const portaOk = porta === "*" || porta === "5432";
    const dbOk = db === "*" || db === "postgres" || db === "cds_Grafica";
    const userOk = usuario === "*" || usuario === user;
    if (hostOk && portaOk && dbOk && userOk) return senha;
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
  const parsed = new URL(adminUrl);
  assert.ok(["127.0.0.1", "localhost", "::1"].includes(parsed.hostname));
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const databaseName = `cds_nfce65e_${randomBytes(6).toString("hex")}`;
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

async function semear(pool) {
  const empresa = await pool.query("select id from empresas order by id limit 1");
  let empresaId = empresa.rows[0]?.id;
  if (!empresaId) {
    const criada = await pool.query(
      "insert into empresas (razao_social, cnpj, uf) values ('CDS FIXTURE ETAPA E', '11222333000181', 'CE') returning id",
    );
    empresaId = criada.rows[0].id;
  }
  const cliente = await pool.query(
    "insert into clientes (empresa_id, nome) values ($1, 'CONSUMIDOR FIXTURE') returning id",
    [empresaId],
  );
  const vendas = [];
  for (let i = 1; i <= 4; i += 1) {
    const venda = await pool.query(
      `insert into vendas (
          empresa_id, numero, cliente_id, origem, pedido_numero_snapshot, pedido_origem_snapshot,
          pedido_status_snapshot, cliente_nome_snapshot, chave_importacao
       ) values ($1,$2,$3,'pdv',$2,'pdv','confirmada','CONSUMIDOR FIXTURE',$4)
       returning id`,
      [empresaId, i, cliente.rows[0].id, `fixture-etapa-e-${i}-${randomBytes(3).toString("hex")}`],
    );
    vendas.push(venda.rows[0].id);
  }
  return { empresaId, vendaIds: vendas };
}

const xmlAssinado = "<NFe><infNFe Id=\"NFe1\"></infNFe><Signature>FIXTURE</Signature></NFe>";
const chave = "23261211222333000181650010000000071123456783";
const chaveRejeicao = "23261211222333000181650010000000081123456784";
const chaveIncerto = "23261211222333000181650010000000091123456785";

test("Etapa E persiste numeração, tentativas e reconciliação só em PostgreSQL descartável", async (t) => {
  const oficialAntes = await snapshotOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.deepEqual([...oficialAntes.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
  }
  assert.throws(
    () => exigirBancoDescartavelNfce65(officialUrl || "postgresql://local/cds_Grafica"),
    (error) => error instanceof ErroNfce65,
  );

  const banco = await criarBancoDescartavel();
  await aplicarSchema(banco.url);
  const adminDb = new pg.Client({ connectionString: banco.url });
  await adminDb.connect();
  await adminDb.query(sql0030);
  await adminDb.end();

  const pool = new pg.Pool({ connectionString: banco.url });
  t.after(async () => {
    await pool.end();
    await removerBanco(banco);
  });
  const repo = criarRepositorioEmissaoNfce65(pool);
  const fixture = await semear(pool);

  const reservaA = repo.reservarNumeracao({
    empresaId: fixture.empresaId,
    vendaId: fixture.vendaIds[0],
    ambiente: "homologacao",
    serie: "1",
  });
  const reservaB = repo.reservarNumeracao({
    empresaId: fixture.empresaId,
    vendaId: fixture.vendaIds[1],
    ambiente: "homologacao",
    serie: "1",
  });
  const [caixa1, caixa2] = await Promise.all([reservaA, reservaB]);
  assert.notEqual(caixa1.numero, caixa2.numero);
  assert.deepEqual([caixa1.numero, caixa2.numero].sort((a, b) => a - b), [1, 2]);

  const repetida = await repo.reservarNumeracao({
    empresaId: fixture.empresaId,
    vendaId: fixture.vendaIds[0],
    ambiente: "homologacao",
    serie: "1",
  });
  assert.equal(repetida.documentoId, caixa1.documentoId);
  assert.equal(repetida.numero, caixa1.numero);
  assert.equal(repetida.idempotenciaChave, `nfce65:${fixture.empresaId}:${fixture.vendaIds[0]}:homologacao`);

  const tentativa = await repo.persistirTentativa({
    documentoId: caixa1.documentoId,
    xmlAssinado,
    chaveAcesso: chave,
  });
  assert.equal(tentativa.xmlEnviado, xmlAssinado);
  assert.equal(tentativa.estado, "tentativa_persistida");
  await repo.marcarEnviada(caixa1.documentoId);
  const recibo = await repo.registrarRecibo({
    documentoId: caixa1.documentoId,
    nRec: "232000000000001",
    cStat: "103",
    xMotivo: "Lote recebido com sucesso",
  });
  assert.equal(recibo.nRec, "232000000000001");
  assert.equal(recibo.nProt, null);
  const autorizado = await repo.registrarAutorizacao({
    documentoId: caixa1.documentoId,
    nProt: "223260000000001",
    cStat: "100",
    xMotivo: "Autorizado o uso da NF-e",
    xmlAutorizado: `${xmlAssinado}<protNFe/>`,
  });
  assert.equal(autorizado.nProt, "223260000000001");
  assert.equal(autorizado.nRec, "232000000000001");
  assert.notEqual(autorizado.nRec, autorizado.nProt);
  assert.equal(autorizado.xmlEnviado, xmlAssinado);

  await assert.rejects(
    () => repo.persistirTentativa({ documentoId: caixa1.documentoId, xmlAssinado, chaveAcesso: chave }),
    (error) => error instanceof ErroNfce65 && error.codigo === "RETRANSMISSAO_SEM_CONSULTA",
  );

  const poolReinicio = new pg.Pool({ connectionString: banco.url });
  const repoReinicio = criarRepositorioEmissaoNfce65(poolReinicio);
  const recuperado = await repoReinicio.recuperarAposReinicio(caixa1.documentoId);
  assert.equal(recuperado.estado, "autorizada");
  assert.equal(recuperado.nProt, "223260000000001");
  assert.equal(recuperado.xmlEnviado, xmlAssinado);
  await poolReinicio.end();

  const rejeicaoReserva = await repo.reservarNumeracao({
    empresaId: fixture.empresaId,
    vendaId: fixture.vendaIds[2],
    ambiente: "homologacao",
    serie: "1",
  });
  await repo.persistirTentativa({
    documentoId: rejeicaoReserva.documentoId,
    xmlAssinado,
    chaveAcesso: chaveRejeicao,
  });
  await repo.marcarEnviada(rejeicaoReserva.documentoId);
  const rejeitado = await repo.registrarRejeicao({
    documentoId: rejeicaoReserva.documentoId,
    cStat: "215",
    xMotivo: "Rejeicao: Falha no schema XML",
  });
  assert.equal(rejeitado.estado, "rejeitada");
  assert.equal(rejeitado.numero, rejeicaoReserva.numero);
  const reprocessado = await repo.persistirTentativa({
    documentoId: rejeicaoReserva.documentoId,
    xmlAssinado: `${xmlAssinado} `,
    chaveAcesso: chaveRejeicao,
  });
  assert.equal(reprocessado.id, rejeicaoReserva.documentoId);
  assert.equal(reprocessado.numero, rejeicaoReserva.numero);
  assert.equal(reprocessado.tentativas, 2);
  const historico = await repo.listarHistorico(rejeicaoReserva.documentoId);
  assert.ok(historico.some((item) => item.evento === "rejeicao"));
  assert.ok(historico.filter((item) => item.evento === "tentativa_persistida").length >= 2);

  const incertoReserva = await repo.reservarNumeracao({
    empresaId: fixture.empresaId,
    vendaId: fixture.vendaIds[3],
    ambiente: "homologacao",
    serie: "1",
  });
  await repo.persistirTentativa({
    documentoId: incertoReserva.documentoId,
    xmlAssinado,
    chaveAcesso: chaveIncerto,
  });
  await repo.marcarEnviada(incertoReserva.documentoId);
  const incerto = await repo.registrarTimeout(incertoReserva.documentoId);
  assert.equal(incerto.estado, "reconciliacao");
  assert.equal(incerto.numero, incertoReserva.numero);
  await assert.rejects(
    () => repo.persistirTentativa({ documentoId: incertoReserva.documentoId, xmlAssinado, chaveAcesso: chaveIncerto }),
    (error) => error instanceof ErroNfce65 && error.codigo === "RETRANSMISSAO_SEM_CONSULTA",
  );
  await repo.registrarReconciliacao({
    documentoId: incertoReserva.documentoId,
    consulta: { consultaConcluida: true, cStat: "217", protocolo: null, situacao: "nao_encontrada" },
  });
  await repo.exigirPodeRetransmitir(incertoReserva.documentoId, {
    consultaConcluida: true,
    cStat: "217",
    protocolo: null,
    situacao: "nao_encontrada",
  });

  await assert.rejects(
    () => repo.recusarRollbackSeHouverMaterial(),
    (error) => error instanceof ErroNfce65 && error.codigo === "ROLLBACK_APAGARIA_DOCUMENTO",
  );
  const rollbackClient = new pg.Client({ connectionString: banco.url });
  await rollbackClient.connect();
  await assert.rejects(() => rollbackClient.query(sqlRollback), /Rollback 0030 recusado/);
  const aindaExiste = await rollbackClient.query(
    "select xml_enviado, n_recibo, n_prot from documentos_fiscais where id = $1",
    [caixa1.documentoId],
  );
  assert.equal(aindaExiste.rows[0].xml_enviado, xmlAssinado);
  assert.equal(aindaExiste.rows[0].n_prot, "223260000000001");
  await rollbackClient.end();

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
