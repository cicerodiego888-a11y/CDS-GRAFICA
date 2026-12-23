/**
 * CG-ERP-CAIXA-04 — estrutura de vinculo da estacao em PostgreSQL descartavel.
 * Nunca escreve no banco oficial cds_Grafica.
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

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;
const migrationName = "0028_cg_erp_caixa_04_estacao_terminal.sql";

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function assertNaoOficial(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) assert.notEqual(databaseName, nomeBanco(officialUrl));
}

function lerSenhaPgpass(user, database) {
  const caminho = process.env.APPDATA
    ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf")
    : null;
  if (!caminho || !existsSync(caminho)) return null;
  for (const linha of readFileSync(caminho, "utf8").split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const hostOk = partes[0] === "*" || partes[0] === "127.0.0.1" || partes[0] === "localhost";
    const portaOk = partes[1] === "*" || partes[1] === "5432";
    const dbOk = partes[2] === "*" || partes[2] === database || partes[2] === "cds_Grafica";
    const userOk = partes[3] === "*" || partes[3] === user;
    if (hostOk && portaOk && dbOk && userOk) return partes.slice(4).join(":");
  }
  return null;
}

function urlAdminLocal() {
  if (process.env.INSTALACAO02_ADMIN_URL) return process.env.INSTALACAO02_ADMIN_URL;
  if (process.env.PDV10_ADMIN_URL) return process.env.PDV10_ADMIN_URL;
  const senha = lerSenhaPgpass("postgres", "postgres");
  if (!senha) return null;
  return `postgresql://postgres:${encodeURIComponent(senha)}@127.0.0.1:5432/postgres`;
}

async function criarBancoDescartavel() {
  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return { ok: false, reason: "Sem URL administrativa local para CREATE DATABASE." };
  }
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host nao local — CREATE DATABASE recusado." };
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  try {
    await admin.connect();
    const priv = await admin.query(
      "SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
    );
    if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
      await admin.end();
      return { ok: false, reason: "role admin sem CREATEDB/superuser." };
    }
    const databaseName = `cds_caixa04_${randomBytes(6).toString("hex")}`;
    assertNaoOficial(databaseName);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { ok: true, url: testUrl.toString(), nome: databaseName, admin };
  } catch (error) {
    try {
      await admin.end();
    } catch {
      /* ignore */
    }
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

function aplicarSchema(databaseUrl) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      process.execPath,
      ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nomeBanco(databaseUrl)],
      {
        cwd: rootDir,
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl,
          CDS_DB_BACKUP_DIR: resolve(rootDir, "backups", "db-test"),
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 500)}`));
    });
  });
}

async function snapshotOficial() {
  if (!officialUrl) return null;
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    const db = await client.query("select current_database() as n");
    assert.equal(db.rows[0].n, "cds_Grafica");
    const counts = await client.query(`
      SELECT
        (SELECT count(*)::int FROM pdv_terminais) AS terminais,
        (SELECT count(*)::int FROM pdv_caixa_sessoes) AS sessoes
    `);
    const journal = await client.query(
      "SELECT count(*)::int AS n FROM cds_schema_migrations WHERE migration_name = $1",
      [migrationName],
    );
    return { ...counts.rows[0], journal0028: journal.rows[0].n };
  } finally {
    await client.end();
  }
}

test("estrutura de estacao valida unicidade parcial sem tocar o banco oficial", async (t) => {
  const oficialAntes = await snapshotOficial();
  const banco = await criarBancoDescartavel();
  if (!banco.ok) {
    t.skip(banco.reason);
    return;
  }

  const client = new pg.Client({ connectionString: banco.url });
  try {
    await aplicarSchema(banco.url);
    await client.connect();
    assertNaoOficial(banco.nome);

    const colunas = await client.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'pdv_terminais'
        AND column_name IN ('estacao_id', 'estacao_segredo_hash')
      ORDER BY column_name
    `);
    assert.deepEqual(colunas.rows, [
      { column_name: "estacao_id", data_type: "text", is_nullable: "YES" },
      { column_name: "estacao_segredo_hash", data_type: "text", is_nullable: "YES" },
    ]);

    const indice = await client.query(`
      SELECT indexdef
      FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = 'pdv_terminais_empresa_estacao_uidx'
    `);
    assert.equal(indice.rowCount, 1);
    assert.match(indice.rows[0].indexdef, /UNIQUE INDEX pdv_terminais_empresa_estacao_uidx/);
    assert.match(indice.rows[0].indexdef, /\(empresa_id, estacao_id\)/);
    assert.match(indice.rows[0].indexdef, /WHERE \(estacao_id IS NOT NULL\)/);

    await client.query(`
      INSERT INTO empresas (id, razao_social) VALUES
        (1, 'Empresa A'),
        (2, 'Empresa B')
    `);
    await client.query(`
      INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo) VALUES
        (1, 'CX-01', 'Caixa 1', true),
        (1, 'CX-02', 'Caixa 2', true),
        (2, 'CX-01', 'Caixa B', true)
    `);

    const nulos = await client.query(`
      SELECT count(*)::int AS n
      FROM pdv_terminais
      WHERE estacao_id IS NULL AND estacao_segredo_hash IS NULL
    `);
    assert.equal(nulos.rows[0].n, 3);

    await client.query(`
      UPDATE pdv_terminais
      SET estacao_id = 'estacao-a', estacao_segredo_hash = 'hash-a'
      WHERE empresa_id = 1 AND codigo = 'CX-01'
    `);

    await assert.rejects(
      () => client.query(`
        UPDATE pdv_terminais
        SET estacao_id = 'estacao-a', estacao_segredo_hash = 'hash-b'
        WHERE empresa_id = 1 AND codigo = 'CX-02'
      `),
      /pdv_terminais_empresa_estacao_uidx|duplicate key/i,
    );

    await client.query(`
      UPDATE pdv_terminais
      SET estacao_id = 'estacao-a', estacao_segredo_hash = 'hash-b'
      WHERE empresa_id = 2 AND codigo = 'CX-01'
    `);

    const vinculados = await client.query(`
      SELECT empresa_id, codigo, estacao_id
      FROM pdv_terminais
      WHERE estacao_id = 'estacao-a'
      ORDER BY empresa_id
    `);
    assert.deepEqual(vinculados.rows, [
      { empresa_id: 1, codigo: "CX-01", estacao_id: "estacao-a" },
      { empresa_id: 2, codigo: "CX-01", estacao_id: "estacao-a" },
    ]);

    const livres = await client.query(`
      SELECT count(*)::int AS n FROM pdv_terminais WHERE estacao_id IS NULL
    `);
    assert.equal(livres.rows[0].n, 1);

    const sql = await readFile(resolve(rootDir, "src/db/migrations", migrationName), "utf8");
    await client.query(sql);

    const repeticao = await client.query(`
      SELECT codigo, nome, ativo, estacao_id, estacao_segredo_hash
      FROM pdv_terminais
      WHERE empresa_id = 1 AND codigo = 'CX-01'
    `);
    assert.deepEqual(repeticao.rows[0], {
      codigo: "CX-01",
      nome: "Caixa 1",
      ativo: true,
      estacao_id: "estacao-a",
      estacao_segredo_hash: "hash-a",
    });
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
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

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
