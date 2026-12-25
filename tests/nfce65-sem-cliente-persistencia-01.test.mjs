/**
 * CG-NFCE-SEM-CLIENTE-PERSISTENCIA-01 — proposta de cliente_id anulável.
 * PostgreSQL descartável. Sem cds_Grafica, sem 0032, sem SEFAZ e sem migration oficial.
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
  destinatarioNfce65DeDocumento,
  gerarXmlNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sqlProposta = await readFile(
  resolve(rootDir, "docs/auditoria/nfce65-sem-cliente-persistencia-01/0033_cg_nfce_cliente_id_anulavel.proposta.sql"),
  "utf8",
);
const sqlRollback = await readFile(
  resolve(rootDir, "docs/auditoria/nfce65-sem-cliente-persistencia-01/0033_cg_nfce_cliente_id_anulavel.rollback.proposta.sql"),
  "utf8",
);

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
    const db = await client.query("select current_database() as n");
    const col = await client.query(`
      select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'documentos_fiscais' and column_name = 'cliente_id'
    `);
    const vendas = await client.query("select count(*)::int as n from vendas");
    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    await client.query("ROLLBACK");
    return {
      banco: db.rows[0].n,
      clienteIdNulo: col.rows[0]?.is_nullable ?? null,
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
    const databaseName = `cds_nfce_semcli_${randomBytes(6).toString("hex")}`;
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

async function inserirVenda(client, { empresaId, numero, clienteId, nome, documento }) {
  const venda = await client.query(
    `INSERT INTO vendas (
        empresa_id, numero, cliente_id, origem, status, pedido_numero_snapshot,
        pedido_origem_snapshot, pedido_status_snapshot, cliente_nome_snapshot,
        cliente_documento_snapshot, chave_importacao
     ) VALUES ($1,$2,$3,'pdv','confirmada',$2,'pdv','n/a',$4,$5,$6)
     RETURNING id, cliente_id, cliente_nome_snapshot, cliente_documento_snapshot`,
    [empresaId, numero, clienteId, nome, documento, `semcli-${numero}-${randomBytes(3).toString("hex")}`],
  );
  return venda.rows[0];
}

async function inserirDocumento(client, { empresaId, vendaId, clienteId, numero, xml }) {
  const doc = await client.query(
    `INSERT INTO documentos_fiscais (
        empresa_id, tipo, venda_id, cliente_id, serie, numero, ambiente, status,
        xml, idempotencia_chave, valor_total
     ) VALUES ($1,'nfce',$2,$3,'1',$4,'homologacao','rascunho',$5,$6,10.00)
     RETURNING id, venda_id, cliente_id`,
    [empresaId, vendaId, clienteId, numero, xml, `nfce-semcli-${vendaId}-${numero}`],
  );
  return doc.rows[0];
}

test("proposta 0033 persiste NFC-e sem cliente só em banco descartável", async (t) => {
  const oficialAntes = await snapshotOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.banco, "cds_Grafica");
    assert.equal(oficialAntes.clienteIdNulo, "YES");
    assert.equal(oficialAntes.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.equal(oficialAntes.journal.includes("0032_cg_nfce65_oficial.sql"), true);
    assert.equal(oficialAntes.journal.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
  }

  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok) {
    assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${provisionado.reason} Não declarar PASS.`);
  }
  assertNaoOficial(provisionado.nome);
  const client = new pg.Client({ connectionString: provisionado.url });

  try {
    await aplicarSchema(provisionado.url);
    await client.connect();
    assert.equal((await client.query("SELECT current_database() AS name")).rows[0].name, provisionado.nome);

    const colunaAntes = await client.query(`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_name = 'documentos_fiscais' AND column_name = 'cliente_id'
    `);
    assert.equal(colunaAntes.rows[0].is_nullable, "YES");

    await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS FIXTURE SEMCLI', '11222333000181', 'CE')`);
    const cpf = await client.query(
      `INSERT INTO clientes (empresa_id, nome, documento, tipo_pessoa) VALUES (1, 'CONSUMIDOR CPF', '39053344705', 'PF') RETURNING id`,
    );
    const cnpj = await client.query(
      `INSERT INTO clientes (empresa_id, nome, documento, tipo_pessoa) VALUES (1, 'EMPRESA CNPJ', '11222333000181', 'PJ') RETURNING id`,
    );

    const vendaSemCliente = await inserirVenda(client, {
      empresaId: 1,
      numero: 1,
      clienteId: null,
      nome: "Consumidor final",
      documento: null,
    });
    const vendaCpf = await inserirVenda(client, {
      empresaId: 1,
      numero: 2,
      clienteId: cpf.rows[0].id,
      nome: "CONSUMIDOR CPF",
      documento: "39053344705",
    });
    const vendaCnpj = await inserirVenda(client, {
      empresaId: 1,
      numero: 3,
      clienteId: cnpj.rows[0].id,
      nome: "EMPRESA CNPJ",
      documento: "11222333000181",
    });
    assert.equal(vendaSemCliente.cliente_id, null);
    assert.equal(vendaCpf.cliente_id, cpf.rows[0].id);
    assert.equal(vendaCnpj.cliente_id, cnpj.rows[0].id);

    await client.query(sqlProposta);
    const colunaDepois = await client.query(`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_name = 'documentos_fiscais' AND column_name = 'cliente_id'
    `);
    assert.equal(colunaDepois.rows[0].is_nullable, "YES");

    const xmlSemDest = gerarXmlNfce65(pedidoXmlFixture({ destinatario: null }), reservaHomologacao).xml;
    const xmlCpf = gerarXmlNfce65(pedidoXmlFixture({
      destinatario: { documento: "39053344705", nome: "CONSUMIDOR CPF", indIEDest: "9" },
    }), reservaHomologacao).xml;
    const xmlCnpj = gerarXmlNfce65(pedidoXmlFixture({
      destinatario: { documento: "11222333000181", nome: "EMPRESA CNPJ", indIEDest: "9" },
    }), reservaHomologacao).xml;
    assert.equal(xmlSemDest.includes("<dest>"), false);
    assert.match(xmlCpf, /<CPF>39053344705<\/CPF>/);
    assert.match(xmlCnpj, /<CNPJ>11222333000181<\/CNPJ>/);
    assert.equal(destinatarioNfce65DeDocumento(null), null);
    assert.equal(destinatarioNfce65DeDocumento("39053344705")?.documento, "39053344705");
    assert.equal(destinatarioNfce65DeDocumento("11222333000181")?.documento, "11222333000181");

    const docSemCliente = await inserirDocumento(client, {
      empresaId: 1,
      vendaId: vendaSemCliente.id,
      clienteId: null,
      numero: 1,
      xml: xmlSemDest,
    });
    const docCpf = await inserirDocumento(client, {
      empresaId: 1,
      vendaId: vendaCpf.id,
      clienteId: cpf.rows[0].id,
      numero: 2,
      xml: xmlCpf,
    });
    const docCnpj = await inserirDocumento(client, {
      empresaId: 1,
      vendaId: vendaCnpj.id,
      clienteId: cnpj.rows[0].id,
      numero: 3,
      xml: xmlCnpj,
    });
    assert.equal(docSemCliente.cliente_id, null);
    assert.equal(docCpf.cliente_id, cpf.rows[0].id);
    assert.equal(docCnpj.cliente_id, cnpj.rows[0].id);

    await assert.rejects(
      () => inserirDocumento(client, {
        empresaId: 1,
        vendaId: vendaCpf.id,
        clienteId: 999999,
        numero: 9,
        xml: xmlCpf,
      }),
      (error) => /documentos_fiscais_cliente_id_clientes_id_fk|foreign key|chave estrangeira/i.test(String(error.message)),
    );

    const historico = await client.query(`
      SELECT d.id, d.venda_id, d.cliente_id, v.cliente_id AS venda_cliente_id, c.nome, c.documento
      FROM documentos_fiscais d
      JOIN vendas v ON v.id = d.venda_id
      LEFT JOIN clientes c ON c.id = d.cliente_id
      ORDER BY d.id
    `);
    assert.equal(historico.rows.length, 3);
    assert.equal(historico.rows[0].cliente_id, null);
    assert.equal(historico.rows[0].venda_cliente_id, null);
    assert.equal(historico.rows[1].documento, "39053344705");
    assert.equal(historico.rows[2].documento, "11222333000181");

    const innerJoinAtual = await client.query(`
      SELECT d.id FROM documentos_fiscais d
      INNER JOIN clientes c ON c.id = d.cliente_id
      ORDER BY d.id
    `);
    assert.equal(innerJoinAtual.rows.length, 2);
    const leftJoinProposto = await client.query(`
      SELECT d.id, c.nome FROM documentos_fiscais d
      LEFT JOIN clientes c ON c.id = d.cliente_id
      ORDER BY d.id
    `);
    assert.equal(leftJoinProposto.rows.length, 3);
    assert.equal(leftJoinProposto.rows[0].nome, null);

    const vendasPreservadas = await client.query(`
      SELECT id, cliente_id FROM vendas WHERE id IN ($1, $2) ORDER BY id
    `, [vendaCpf.id, vendaCnpj.id]);
    assert.equal(vendasPreservadas.rows[0].cliente_id, cpf.rows[0].id);
    assert.equal(vendasPreservadas.rows[1].cliente_id, cnpj.rows[0].id);

    const fk = await client.query(`
      SELECT COUNT(*)::int AS n
      FROM documentos_fiscais d
      LEFT JOIN clientes c ON c.id = d.cliente_id
      WHERE d.cliente_id IS NOT NULL AND c.id IS NULL
    `);
    assert.equal(fk.rows[0].n, 0);

    await assert.rejects(
      () => client.query(sqlRollback),
      (error) => /Rollback 0033 recusado/i.test(String(error.message)),
    );

    await client.query("DELETE FROM documentos_fiscais WHERE cliente_id IS NULL");
    await client.query(sqlRollback);
    const colunaRollback = await client.query(`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_name = 'documentos_fiscais' AND column_name = 'cliente_id'
    `);
    assert.equal(colunaRollback.rows[0].is_nullable, "NO");
    const docsRestantes = await client.query("SELECT cliente_id FROM documentos_fiscais ORDER BY id");
    assert.equal(docsRestantes.rows.length, 2);
    assert.equal(docsRestantes.rows[0].cliente_id, cpf.rows[0].id);
    assert.equal(docsRestantes.rows[1].cliente_id, cnpj.rows[0].id);

    t.diagnostic(`banco descartável ${provisionado.nome}: proposta validada e rollback exercido só no isolado`);
  } finally {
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
    assert.equal(oficialDepois.clienteIdNulo, "YES");
    assert.equal(oficialDepois.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
  }
});
