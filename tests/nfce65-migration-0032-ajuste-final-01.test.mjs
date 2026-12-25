/**
 * CG-NFCE-MIGRATION-0032-AJUSTE-FINAL-01
 * PostgreSQL descartável. Sem cds_Grafica, sem src/db/migrations e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import { criarRepositorioEmissaoNfce65 } from "../src/lib/nfce65/index.ts";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0032 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-migration-0032-ajuste-final-01/0032_cg_nfce65_oficial.sql"), "utf8");
const sqlRollback0032 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-migration-0032-ajuste-final-01/0032_cg_nfce65_oficial.rollback.sql"), "utf8");
const sql0033 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-sem-cliente-persistencia-02/0033_cg_nfce_cliente_id_anulavel.sql"), "utf8");
const evidenciasPath = resolve(rootDir, "docs/auditoria/nfce65-migration-0032-ajuste-final-01/evidencias.json");
const xmlAssinado = "<NFe><infNFe Id=\"NFe1\"></infNFe><Signature>FIXTURE</Signature></NFe>";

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
    const vendas = await client.query("select count(*)::int as n from vendas");
    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    const tabelas = await client.query(`
      select table_name from information_schema.tables
      where table_schema = 'public'
        and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
    `);
    await client.query("ROLLBACK");
    return {
      banco: db.rows[0].n,
      vendas: vendas.rows[0].n,
      documentos: docs.rows[0].n,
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
    const databaseName = `cds_nfce_0032fn_${randomBytes(6).toString("hex")}`;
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

async function removerBanco(provisionado) {
  if (!provisionado?.criado || !provisionado.admin) return;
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

async function semear(client) {
  await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS FIXTURE 0032F', '11222333000181', 'CE')`);
  await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS OUTRA 0032F', '00000000000191', 'CE')`);
  const cliente = await client.query(
    `INSERT INTO clientes (empresa_id, nome, documento, tipo_pessoa) VALUES (1, 'CONSUMIDOR CPF', '39053344705', 'PF') RETURNING id`,
  );
  await client.query(`
    INSERT INTO vendas (
      empresa_id, numero, cliente_id, origem, status, pedido_numero_snapshot,
      pedido_origem_snapshot, pedido_status_snapshot, cliente_nome_snapshot,
      cliente_documento_snapshot, chave_importacao
    ) VALUES
      (1, 1, $1, 'pdv', 'confirmada', 1, 'pdv', 'n/a', 'CONSUMIDOR CPF', '39053344705', 'fin0032-1'),
      (1, 2, NULL, 'pdv', 'confirmada', 2, 'pdv', 'n/a', 'Consumidor final', NULL, 'fin0032-2')
  `, [cliente.rows[0].id]);
  await client.query(`
    INSERT INTO vendas (
      empresa_id, numero, cliente_id, origem, status, pedido_numero_snapshot,
      pedido_origem_snapshot, pedido_status_snapshot, cliente_nome_snapshot,
      chave_importacao
    ) VALUES (2, 1, NULL, 'pdv', 'confirmada', 1, 'pdv', 'n/a', 'Consumidor final', 'fin0032-outra')
  `);
}

test("diretório oficial contém 0032 final e 0033", () => {
  const names = readdirSync(resolve(rootDir, "src/db/migrations"))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  assert.equal(names.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
  assert.equal(names.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.match(sql0032, /venda_id integer NOT NULL REFERENCES vendas\(id\)/);
});

test("0032 final exige venda correspondente e aceita 0033", { timeout: 180000 }, async (t) => {
  const oficialAntes = await snapshotOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.banco, "cds_Grafica");
    assert.equal(oficialAntes.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.equal(oficialAntes.journal.includes("0032_cg_nfce65_oficial.sql"), true);
    assert.equal(oficialAntes.journal.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
    assert.deepEqual([...oficialAntes.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
  }

  const banco = await criarBancoDescartavel();
  if (!banco.ok) assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${banco.reason}`);
  const client = new pg.Client({ connectionString: banco.url });
  let pool;
  const evidencias = { oficialAntes };

  try {
    await aplicarSchema(banco.url);
    await client.connect();
    assertNaoOficial((await client.query("select current_database() as n")).rows[0].n);

    await client.query("BEGIN");
    await client.query(sql0032);
    await client.query("COMMIT");
    await client.query(sqlRollback0032);
    const tabelasAposRollbackLimpo = await client.query(`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
    `);
    assert.equal(tabelasAposRollbackLimpo.rows.length, 0);

    await client.query("BEGIN");
    await client.query(sql0032);
    await client.query("COMMIT");
    await client.query(sql0033);

    const vendaNula = await client.query(`
      select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'nfce_emissao_tentativas' and column_name = 'venda_id'
    `);
    assert.equal(vendaNula.rows[0].is_nullable, "NO");
    evidencias.vendaIdNotNull = true;

    await semear(client);
    pool = new pg.Pool({ connectionString: banco.url });
    const repo = criarRepositorioEmissaoNfce65(pool);
    const reserva = await repo.reservarNumeracao({ empresaId: 1, vendaId: 1, ambiente: "homologacao", serie: "1" });
    const tentativaRepo = await repo.persistirTentativa({
      documentoId: reserva.documentoId,
      xmlAssinado,
      chaveAcesso: "23261211222333000181650010000000071123456783",
    });
    const tentativaLegitima = await client.query(
      "select documento_id, empresa_id, venda_id from nfce_emissao_tentativas where documento_id = $1",
      [reserva.documentoId],
    );
    assert.equal(tentativaLegitima.rows.length, 1);
    assert.equal(tentativaLegitima.rows[0].empresa_id, 1);
    assert.equal(tentativaLegitima.rows[0].venda_id, 1);
    evidencias.tentativaCorrespondenteAceita = tentativaLegitima.rows[0];
    assert.equal(tentativaRepo.vendaId, 1);

    await assert.rejects(
      () => client.query(`
        INSERT INTO nfce_emissao_tentativas (
          documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
        ) VALUES ($1, 1, NULL, 'homologacao', '1', 1, $2, 'pendente')
      `, [reserva.documentoId, xmlAssinado]),
      (error) => /venda_id|não-nulo|not-null|null value/i.test(String(error.message)),
    );
    evidencias.tentativaSemVendaRecusada = true;

    await assert.rejects(
      () => client.query(`
        INSERT INTO nfce_emissao_tentativas (
          documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
        ) VALUES ($1, 1, 3, 'homologacao', '1', 1, $2, 'pendente')
      `, [reserva.documentoId, xmlAssinado]),
      (error) => /nfce_emissao_tentativas_documento_venda_fk|nfce_emissao_tentativas_venda_empresa_fk|foreign key|chave estrangeira/i.test(String(error.message)),
    );
    evidencias.tentativaVendaOutraEmpresaRecusada = true;

    const correspondente = await client.query(`
      INSERT INTO nfce_emissao_tentativas (
        documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
      ) VALUES ($1, 1, 1, 'homologacao', '1', 1, $2, 'pendente')
      RETURNING id, documento_id, empresa_id, venda_id
    `, [reserva.documentoId, xmlAssinado]);
    evidencias.insertCorrespondenteAceito = correspondente.rows[0];

    const semCliente = await repo.reservarNumeracao({ empresaId: 1, vendaId: 2, ambiente: "homologacao", serie: "1" });
    const docSemCliente = await client.query(
      "select cliente_id, venda_id from documentos_fiscais where id = $1",
      [semCliente.documentoId],
    );
    assert.equal(docSemCliente.rows[0].cliente_id, null);
    assert.equal(docSemCliente.rows[0].venda_id, 2);
    evidencias.nfceSemClienteApos0033 = docSemCliente.rows[0];

    const docsAntes = await client.query("select count(*)::int as n from documentos_fiscais");
    await assert.rejects(
      () => client.query(sqlRollback0032),
      (error) => /Rollback 0032 recusado/i.test(String(error.message)),
    );
    const docsDepois = await client.query("select count(*)::int as n from documentos_fiscais");
    assert.equal(docsDepois.rows[0].n, docsAntes.rows[0].n);
    evidencias.rollbackComMaterial = {
      recusado: true,
      documentosAntes: docsAntes.rows[0].n,
      documentosDepois: docsDepois.rows[0].n,
    };

    await mkdir(resolve(rootDir, "docs/auditoria/nfce65-migration-0032-ajuste-final-01"), { recursive: true });
    await writeFile(evidenciasPath, `${JSON.stringify(evidencias, null, 2)}\n`);
    t.diagnostic(`banco descartável ${banco.nome}: 0032 final validada`);
  } finally {
    if (pool) await pool.end();
    try { await client.end(); } catch { /* ignore */ }
    await removerBanco(banco);
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.equal(oficialDepois.banco, "cds_Grafica");
    assert.deepEqual(oficialDepois.journal, oficialAntes.journal);
    assert.equal(oficialDepois.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.equal(oficialDepois.vendas, oficialAntes.vendas);
    assert.equal(oficialDepois.documentos, oficialAntes.documentos);
    assert.deepEqual([...oficialDepois.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
  }
});
