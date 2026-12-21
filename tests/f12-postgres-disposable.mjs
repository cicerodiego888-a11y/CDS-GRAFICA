import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

export function assertNaoOficial(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) assert.notEqual(databaseName, nomeBanco(officialUrl));
}

function lerSenhaPgpass(user, database) {
  const caminho = process.env.APPDATA
    ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf")
    : null;
  if (!caminho || !existsSync(caminho)) return null;
  const linhas = readFileSync(caminho, "utf8").split(/\r?\n/);
  for (const linha of linhas) {
    const partes = linha.trim().split(":");
    if (partes.length < 5 || !partes[0] || partes[0].startsWith("#")) continue;
    const [host, porta, db, usuario, ...resto] = partes;
    const hostOk = host === "*" || host === "127.0.0.1" || host === "localhost";
    const portaOk = porta === "*" || porta === "5432";
    const dbOk = db === "*" || db === database || db === "cds_Grafica";
    const usuarioOk = usuario === "*" || usuario === user;
    if (hostOk && portaOk && dbOk && usuarioOk) return resto.join(":");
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

export async function criarBancoDescartavel(prefixo) {
  assert.match(prefixo, /^cds_f12_[a-z0-9_]+$/);
  const adminUrl = urlAdminLocal();
  assert.ok(adminUrl, "Sem URL administrativa local para criar PostgreSQL descartavel.");
  const parsed = new URL(adminUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname),
    "Host remoto recusado; o teste exige PostgreSQL local descartavel.",
  );
  assert.ok(
    !["cds_Grafica", ...(officialUrl ? [nomeBanco(officialUrl)] : [])].includes(nomeBanco(adminUrl)),
    "Conexao administrativa aponta para banco protegido; teste interrompido.",
  );

  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  let databaseName;
  try {
    const priv = await admin.query(
      "SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
    );
    assert.ok(priv.rows[0]?.rolcreatedb || priv.rows[0]?.rolsuper, "Role local sem CREATEDB.");
    databaseName = `${prefixo}_${randomBytes(6).toString("hex")}`;
    assertNaoOficial(databaseName);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { admin, nome: databaseName, url: testUrl.toString() };
  } catch (error) {
    if (databaseName) {
      try {
        await admin.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
          [databaseName],
        );
        await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      } catch {
        await admin.end();
        throw error;
      }
    }
    await admin.end();
    throw error;
  }
}

export async function removerBancoDescartavel(banco) {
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
