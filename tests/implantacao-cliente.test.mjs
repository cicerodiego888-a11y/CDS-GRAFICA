import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { config } from "dotenv";
import pg from "pg";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
config({ path: resolve(root, ".env.local"), quiet: true });

const migrationEsperada = "0011_estoque_contrato_operacional.sql";
const tabelasEstoque = [
  "estoque_saldos",
  "estoque_reservas",
  "estoque_movimentos",
  "estoque_autorizacoes_produto_acabado",
];

function urlOficial() {
  const valor = process.env.DATABASE_URL;
  assert.ok(valor, "DATABASE_URL ausente");
  const url = new URL(valor);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/app_db");
  assert.ok(url.password.length > 0);
  return url;
}

function runBootstrap(databaseUrl, args) {
  const alvo = new URL(databaseUrl);
  assert.equal(alvo.hostname, "127.0.0.1");
  assert.notEqual(alvo.pathname, "/app_db");
  assert.match(alvo.pathname, /^\/sprint2g_[a-f0-9]+$/);
  return spawnSync(
    process.execPath,
    [resolve(root, "scripts/db/bootstrap.mjs"), ...args],
    {
      cwd: root,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
}

async function fotoOficial(url) {
  const pool = new pg.Pool({ connectionString: url.href, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET TRANSACTION READ ONLY");
    const foto = await client.query(`
      SELECT current_database() AS banco,
             (SELECT count(*)::int FROM information_schema.tables
              WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tabelas,
             (SELECT count(*)::int FROM public.cds_schema_migrations) AS journal,
             (SELECT count(*)::int FROM public.cds_schema_migrations
              WHERE migration_name = $1) AS migration_0011
    `, [migrationEsperada]);
    return foto.rows[0];
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
}

test("o bootstrap descobre a 0011 na sequencia oficial", async () => {
  const nomes = (await readdir(resolve(root, "src/db/migrations")))
    .filter((nome) => /^\d{4}_[a-z0-9_]+\.sql$/.test(nome))
    .sort();
  assert.equal(nomes[0], "0000_initial_schema.sql");
  nomes.forEach((nome, indice) => assert.equal(Number(nome.slice(0, 4)), indice));
  assert.equal(nomes.at(-1), migrationEsperada);
  assert.equal(nomes.length, 12);
});

let bancoTemporario = "";
let poolTemporario;
let antes;

test("implantacao de cliente novo aplica a 0011 somente no banco temporario", async () => {
  const oficial = urlOficial();
  antes = await fotoOficial(oficial);
  assert.equal(antes.banco, "app_db");
  assert.equal(antes.migration_0011, 0);

  const adminUrl = new URL(oficial.href);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Pool({ connectionString: adminUrl.href, max: 1 });
  bancoTemporario = `sprint2g_${randomBytes(4).toString("hex")}`;
  await admin.query(`CREATE DATABASE ${bancoTemporario}`);
  await admin.end();

  const temporaria = new URL(oficial.href);
  temporaria.pathname = `/${bancoTemporario}`;
  const primeira = runBootstrap(temporaria.href, ["--apply", "--confirm-database", bancoTemporario]);
  assert.equal(primeira.status, 0, primeira.stderr || primeira.stdout);
  assert.match(primeira.stdout, /bootstrap concluido com 12 migrations/);

  poolTemporario = new pg.Pool({ connectionString: temporaria.href, max: 1 });
  const banco = await poolTemporario.query("SELECT current_database() AS banco");
  assert.equal(banco.rows[0].banco, bancoTemporario);

  const journal = await poolTemporario.query(`
    SELECT migration_name, sha256
    FROM public.cds_schema_migrations
    ORDER BY migration_name
  `);
  const nomes = journal.rows.map((linha) => linha.migration_name);
  assert.deepEqual(nomes, [
    "0000_initial_schema.sql",
    "0001_endereco_empresa.sql",
    "0002_exigir_limite_credito.sql",
    "0003_venda_importacao.sql",
    "0004_recebimentos_transacionais.sql",
    "0005_recebimentos_integridade.sql",
    "0006_catalogo_produtos_papelaria.sql",
    "0007_estoque_produtos_papelaria.sql",
    "0008_central_entradas_nfe.sql",
    "0009_nfe_itens_revisao.sql",
    "0010_nfe_associacao_empresa_segura.sql",
    migrationEsperada,
  ]);
  const arquivo = await readFile(resolve(root, "src/db/migrations", migrationEsperada));
  const sha256 = createHash("sha256").update(arquivo).digest("hex");
  assert.equal(journal.rows.at(-1).sha256, sha256);

  for (const tabela of tabelasEstoque) {
    const presente = await poolTemporario.query("SELECT to_regclass($1) AS nome", [`public.${tabela}`]);
    assert.equal(presente.rows[0].nome, tabela);
  }

  const checagem = runBootstrap(temporaria.href, ["--check"]);
  assert.equal(checagem.status, 0, checagem.stderr || checagem.stdout);
  assert.match(checagem.stdout, /pendentes=0/);

  const repeticao = runBootstrap(temporaria.href, ["--apply", "--confirm-database", bancoTemporario]);
  assert.equal(repeticao.status, 0, repeticao.stderr || repeticao.stdout);
  assert.match(repeticao.stdout, /nenhuma migration reaplicada/);
  const deNovo = await poolTemporario.query("SELECT count(*)::int AS total FROM public.cds_schema_migrations");
  assert.equal(deNovo.rows[0].total, 12);

  const depois = await fotoOficial(oficial);
  assert.deepEqual(depois, antes);
});

after(async () => {
  if (poolTemporario) await poolTemporario.end();
  if (!bancoTemporario) return;
  const oficial = urlOficial();
  const adminUrl = new URL(oficial.href);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Pool({ connectionString: adminUrl.href, max: 1 });
  await admin.query(`DROP DATABASE IF EXISTS ${bancoTemporario} WITH (FORCE)`);
  await admin.end();
  if (antes) {
    const depois = await fotoOficial(oficial);
    assert.deepEqual(depois, antes);
  }
});
