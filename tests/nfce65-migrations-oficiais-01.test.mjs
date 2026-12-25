/**
 * CG-NFCE-MIGRATIONS-OFICIAIS-01
 * Persistência e integridade em PostgreSQL descartável.
 * No oficial, somente leitura. Sem SEFAZ/SVRS.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import { criarRepositorioEmissaoNfce65 } from "../src/lib/nfce65/index.ts";
import { GATE_HOMOLOGACAO_NFCE65_ETAPA_A } from "../src/lib/nfce65/gate-homologacao.ts";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0032 = await readFile(resolve(rootDir, "src/db/migrations/0032_cg_nfce65_oficial.sql"), "utf8");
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
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    const vendas = await client.query("select count(*)::int as n from vendas");
    const docs = await client.query(`
      select count(*)::int as n,
             count(*) filter (where xml_enviado is not null or n_prot is not null or protocolo is not null)::int as transmitidos
      from documentos_fiscais
    `);
    const cliente = await client.query(`
      select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'documentos_fiscais' and column_name = 'cliente_id'
    `);
    await client.query("ROLLBACK");
    return {
      banco: db.rows[0].n,
      journal: journal.rows.map((row) => row.migration_name),
      vendas: vendas.rows[0].n,
      documentos: docs.rows[0].n,
      transmitidos: docs.rows[0].transmitidos,
      clienteIdNulo: cliente.rows[0]?.is_nullable ?? null,
    };
  } finally {
    await client.end();
  }
}

test("migrations oficiais 0032 e 0033 estão no diretório e o gate permanece fechado", () => {
  const names = readdirSync(resolve(rootDir, "src/db/migrations"))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  assert.equal(names.at(-2), "0032_cg_nfce65_oficial.sql");
  assert.equal(names.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
  assert.match(sql0032, /venda_id integer NOT NULL REFERENCES vendas\(id\)/);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.cadastrarEndpointsReais, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
});

test("bootstrap oficial no descartável persiste NFC-e e recusa tentativa divergente", { timeout: 180000 }, async (t) => {
  const oficialAntes = await snapshotOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.banco, "cds_Grafica");
    assert.equal(oficialAntes.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.equal(oficialAntes.clienteIdNulo, "YES");
    assert.equal(oficialAntes.documentos, 0);
    assert.equal(oficialAntes.transmitidos, 0);
  }

  const adminUrl = urlAdminLocal();
  if (!adminUrl) assert.fail("IMPEDIMENTO: PostgreSQL isolado indisponível.");
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const databaseName = `cds_nfce_ofic_${randomBytes(6).toString("hex")}`;
  assertNaoOficial(databaseName);
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${databaseName}`;

  await new Promise((resolvePromise, reject) => {
    const child = spawn(
      process.execPath,
      ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", databaseName],
      { cwd: rootDir, env: { ...process.env, DATABASE_URL: testUrl.toString() }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 800)}`));
    });
  });

  const client = new pg.Client({ connectionString: testUrl.toString() });
  const pool = new pg.Pool({ connectionString: testUrl.toString() });
  try {
    await client.connect();
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    assert.equal(journal.rows.at(-1).migration_name, "0033_cg_nfce_cliente_id_anulavel.sql");
    const cliente = await client.query(`
      select is_nullable from information_schema.columns
      where table_name = 'documentos_fiscais' and column_name = 'cliente_id'
    `);
    assert.equal(cliente.rows[0].is_nullable, "YES");

    await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS FIXTURE OFIC', '11222333000181', 'CE')`);
    await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS OUTRA OFIC', '00000000000191', 'CE')`);
    await client.query(`
      INSERT INTO vendas (
        empresa_id, numero, cliente_id, origem, status, pedido_numero_snapshot,
        pedido_origem_snapshot, pedido_status_snapshot, cliente_nome_snapshot, chave_importacao
      ) VALUES
        (1, 1, NULL, 'pdv', 'confirmada', 1, 'pdv', 'n/a', 'Consumidor final', 'ofic-1'),
        (2, 1, NULL, 'pdv', 'confirmada', 1, 'pdv', 'n/a', 'Consumidor final', 'ofic-outra')
    `);

    const repo = criarRepositorioEmissaoNfce65(pool);
    const reserva = await repo.reservarNumeracao({ empresaId: 1, vendaId: 1, ambiente: "homologacao", serie: "1" });
    const doc = await client.query("select cliente_id, venda_id from documentos_fiscais where id = $1", [reserva.documentoId]);
    assert.equal(doc.rows[0].cliente_id, null);
    assert.equal(doc.rows[0].venda_id, 1);

    await repo.persistirTentativa({
      documentoId: reserva.documentoId,
      xmlAssinado,
      chaveAcesso: "23261211222333000181650010000000071123456783",
    });
    const tentativa = await client.query(
      "select empresa_id, venda_id from nfce_emissao_tentativas where documento_id = $1",
      [reserva.documentoId],
    );
    assert.equal(tentativa.rows[0].empresa_id, 1);
    assert.equal(tentativa.rows[0].venda_id, 1);

    await assert.rejects(
      () => client.query(`
        INSERT INTO nfce_emissao_tentativas (
          documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
        ) VALUES ($1, 1, NULL, 'homologacao', '1', 1, $2, 'pendente')
      `, [reserva.documentoId, xmlAssinado]),
      (error) => /venda_id|não-nulo|not-null|null value/i.test(String(error.message)),
    );
    await assert.rejects(
      () => client.query(`
        INSERT INTO nfce_emissao_tentativas (
          documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
        ) VALUES ($1, 1, 2, 'homologacao', '1', 1, $2, 'pendente')
      `, [reserva.documentoId, xmlAssinado]),
      (error) => /foreign key|chave estrangeira|nfce_emissao_tentativas_/i.test(String(error.message)),
    );
    t.diagnostic(`banco descartável ${databaseName}: bootstrap oficial, persistência e integridade validadas`);
  } finally {
    await pool.end();
    try { await client.end(); } catch { /* ignore */ }
    await admin.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [databaseName],
    );
    await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
    await admin.end();
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
    assert.equal(oficialDepois.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.equal(oficialDepois.documentos, 0);
    assert.equal(oficialDepois.transmitidos, 0);
  }
});
