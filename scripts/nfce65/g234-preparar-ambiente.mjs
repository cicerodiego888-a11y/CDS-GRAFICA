/**
 * G2.3.4 — cria PostgreSQL descartável, aplica schema só nesse banco e semeia o PDV.
 * Não escreve em cds_Grafica.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const saida = resolve(rootDir, "docs/auditoria/nfce65-g234");
const SENHA_FIXTURE = "G234teste";

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function hashSenha(senha) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(senha, salt, 64).toString("hex");
  return `${salt}:${hash}`;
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
    const vendas = await client.query("select count(*)::int as n from vendas");
    await client.query("ROLLBACK");
    return {
      banco: nomeBanco(officialUrl),
      journalCount: journal.rows.length,
      last: journal.rows.at(-1)?.migration_name ?? null,
      vendas: vendas.rows[0].n,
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
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 800)}`));
    });
  });
}

const oficialAntes = await snapshotOficial();
const adminUrl = urlAdminLocal();
if (!adminUrl) {
  console.error("Sem credencial local para criar banco PostgreSQL descartável.");
  process.exit(1);
}
const admin = new pg.Client({ connectionString: adminUrl });
await admin.connect();
const databaseName = `cds_nfce65g234_${randomBytes(6).toString("hex")}`;
if (databaseName === "cds_Grafica" || (officialUrl && databaseName === nomeBanco(officialUrl))) {
  throw new Error("nome descartável recusado");
}
await admin.query(`CREATE DATABASE "${databaseName}"`);
const testUrl = new URL(adminUrl);
testUrl.pathname = `/${databaseName}`;
const databaseUrl = testUrl.toString();
await admin.end();

await aplicarSchema(databaseUrl);

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  await client.query(`
    INSERT INTO empresas (
      razao_social, nome_fantasia, cnpj, inscricao_estadual, cep, endereco, numero,
      bairro, cidade, uf, codigo_municipio_ibge, regime_tributario, config
    ) VALUES (
      'CDS GRAFICA FIXTURE LTDA', 'CDS FIXTURE', '11222333000181', '123456789', '60000000',
      'RUA FIXTURE', '100', 'CENTRO', 'FORTALEZA', 'CE', '2304400', 'simples_nacional',
      '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":true}}'::jsonb
    )
  `);
  await client.query(
    `INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
     VALUES (1, 'Auditor G234', 'g234@local.test', $1, 'super_admin', true)`,
    [hashSenha(SENHA_FIXTURE)],
  );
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
      (1, 'G234-PAR', 'Parcial G234', true, 'produto', 'UN', 10.00, true, true, 99, '49111090', '5102', 'mercadoria', '102', '0')
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES (1, 'produto_acabado', 'fiscal', 1, 1.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES (1, 'produto_comercial', 1, 40.0000, 0, 1)
  `);
} finally {
  await client.end();
}

const oficialDepois = await snapshotOficial();
await mkdir(saida, { recursive: true });
const ambiente = {
  banco: databaseName,
  url: databaseUrl,
  email: "g234@local.test",
  senha: SENHA_FIXTURE,
  produto: "G234-PAR",
  preco: "10.00",
  estoqueFiscalInicial: "1.0000",
  estoqueGerencialInicial: "40.0000",
  f12Fixture: { controle: "ADMINISTRADOR", escopo: "TODOS", globalAtivo: true },
  oficialAntes,
  oficialDepois,
};
await writeFile(resolve(saida, "ambiente.json"), `${JSON.stringify({
  banco: databaseName,
  email: ambiente.email,
  produto: ambiente.produto,
  estoqueFiscalInicial: "1.0000",
  estoqueGerencialInicial: ambiente.estoqueGerencialInicial,
  f12Fixture: ambiente.f12Fixture,
  oficialAntes,
  oficialDepois,
}, null, 2)}\n`);
await writeFile(resolve(saida, ".database-url"), `${databaseUrl}\n`);
console.log(JSON.stringify({ ok: true, banco: databaseName, oficialAntes, oficialDepois }));
