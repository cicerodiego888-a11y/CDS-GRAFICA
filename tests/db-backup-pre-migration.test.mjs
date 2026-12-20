/**
 * CG-DB-BOOTSTRAP-04 — backup pré-migration em PostgreSQL descartável.
 * Nunca escreve nem gera dump do banco oficial cds_Grafica.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { test } from "node:test";
import { validarArquivoBackup } from "../scripts/db/backup-pre-migration.mjs";

const { Client } = pg;
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
config({ path: resolve(root, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;
const pgRestoreReal = "C:\\Program Files\\PostgreSQL\\19\\bin\\pg_restore.exe";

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

function dumpsValidos(diretorio) {
  if (!existsSync(diretorio)) return [];
  return readdirSync(diretorio).filter((nome) => nome.endsWith(".dump") && !nome.endsWith(".partial"));
}

function runBootstrap(databaseUrl, args, extraEnv = {}) {
  const result = spawnSync(
    process.execPath,
    [resolve(root, "scripts/db/bootstrap.mjs"), ...args],
    {
      cwd: root,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        CDS_DB_BACKUP_DIR: extraEnv.CDS_DB_BACKUP_DIR,
        ...extraEnv,
      },
      encoding: "utf8",
      timeout: 180_000,
    },
  );
  assert.ifError(result.error);
  return result;
}

async function estadoOficial() {
  if (!officialUrl) return null;
  assert.equal(nomeBanco(officialUrl), "cds_Grafica");
  const client = new Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const db = await client.query(
      "SELECT current_database() AS db, current_setting('transaction_read_only') AS ro",
    );
    assert.equal(db.rows[0].db, "cds_Grafica");
    assert.equal(db.rows[0].ro, "on");
    const journal = await client.query(
      "SELECT migration_name, sha256 FROM cds_schema_migrations ORDER BY migration_name",
    );
    const vendas = await client.query("SELECT count(*)::int AS n FROM vendas");
    await client.query("ROLLBACK");
    return { journal: journal.rows, vendas: vendas.rows[0].n };
  } finally {
    await client.end();
  }
}

async function criarBancoDescartavel() {
  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return { ok: false, reason: "Sem credencial local CREATEDB para banco descartável." };
  }
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado." };
  }
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const priv = await admin.query(
    "SELECT current_database() AS db, rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user",
  );
  if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
    await admin.end();
    return { ok: false, reason: "role admin sem CREATEDB/superuser." };
  }
  assert.equal(priv.rows[0].db, "postgres");
  const databaseName = `cds_boot04_${randomBytes(6).toString("hex")}`;
  assertNaoOficial(databaseName);
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${databaseName}`;
  return { ok: true, url: testUrl.toString(), nome: databaseName, admin };
}

async function encerrarBancoDescartavel(admin, databaseName) {
  if (!admin || !databaseName) return;
  assertNaoOficial(databaseName);
  await admin.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
    [databaseName],
  );
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
  await admin.end();
}

async function prepararPendente0024(client) {
  await client.query("DELETE FROM cds_schema_migrations WHERE migration_name = $1", [
    "0024_pagamento_recebido_troco_ordem.sql",
  ]);
  await client.query("ALTER TABLE pagamentos_recebimentos DROP COLUMN IF EXISTS valor_recebido");
  await client.query("ALTER TABLE pagamentos_recebimentos DROP COLUMN IF EXISTS troco");
  await client.query("ALTER TABLE pagamentos_recebimentos DROP COLUMN IF EXISTS ordem");
}

function assertSemSegredo(result, databaseUrl) {
  const texto = `${result.stdout || ""}\n${result.stderr || ""}`;
  assert.doesNotMatch(texto, /postgresql:\/\//i);
  const senha = decodeURIComponent(new URL(databaseUrl).password || "");
  if (senha) assert.equal(texto.includes(senha), false);
}

test("backup pre-migration protege banco inicializado e preserva o oficial", async (t) => {
  const oficialAntes = await estadoOficial();
  const criado = await criarBancoDescartavel();
  if (!criado.ok) {
    t.diagnostic(`IMPEDIMENTO: ${criado.reason} O banco oficial não foi usado.`);
    assert.fail(criado.reason);
  }
  assertNaoOficial(criado.nome);
  if (officialUrl) assert.notEqual(criado.url, officialUrl);

  const backupDir = mkdtempSync(join(tmpdir(), "cds-boot04-bak-"));
  const eventLog = join(backupDir, "eventos.jsonl");
  const client = new Client({ connectionString: criado.url });
  await client.connect();
  try {
    const identidade = await client.query("SELECT current_database() AS db");
    assert.equal(identidade.rows[0].db, criado.nome);
    assertNaoOficial(identidade.rows[0].db);
    t.diagnostic(`Descartável ${criado.nome}; backupDir=${backupDir}; oficial cds_Grafica preservado.`);

    const vazio = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
      CDS_DB_BACKUP_EVENT_LOG: eventLog,
    });
    assert.equal(vazio.status, 0, vazio.stderr || vazio.stdout);
    assert.match(vazio.stdout, /Banco vazio comprovado/);
    assert.match(vazio.stdout, /bootstrap concluido com 25 migrations/);
    assert.equal(dumpsValidos(backupDir).length, 0);
    assertSemSegredo(vazio, criado.url);

    const semPendencia = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
    });
    assert.equal(semPendencia.status, 0, semPendencia.stderr || semPendencia.stdout);
    assert.match(semPendencia.stdout, /Nenhuma migration pendente; backup pre-migration nao gerado/);
    assert.match(semPendencia.stdout, /nenhuma migration reaplicada/);
    assert.equal(dumpsValidos(backupDir).length, 0);

    await prepararPendente0024(client);
    const semConfirmacao = runBootstrap(criado.url, ["--apply"], {
      CDS_DB_BACKUP_DIR: backupDir,
    });
    assert.notEqual(semConfirmacao.status, 0);
    assert.match(semConfirmacao.stderr, /Confirmacao do banco de destino obrigatoria/);
    const journalSemConfirmacao = await client.query(
      "SELECT count(*)::int AS n FROM cds_schema_migrations WHERE migration_name = $1",
      ["0024_pagamento_recebido_troco_ordem.sql"],
    );
    assert.equal(journalSemConfirmacao.rows[0].n, 0);
    assert.equal(dumpsValidos(backupDir).length, 0);

    const keepPath = join(backupDir, `${criado.nome}_preexistente.dump`);
    writeFileSync(keepPath, "KEEP-BACKUP-ANTERIOR");
    const keepAntes = readFileSync(keepPath);

    writeFileSync(eventLog, "");
    const pendente = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
      CDS_DB_BACKUP_EVENT_LOG: eventLog,
    });
    assert.equal(pendente.status, 0, pendente.stderr || pendente.stdout);
    assert.match(pendente.stdout, /Backup validado:/);
    assert.match(pendente.stdout, /pg_restore_list=ok/);
    assert.match(pendente.stdout, /aplicadas 0024_pagamento_recebido_troco_ordem\.sql/);
    assertSemSegredo(pendente, criado.url);

    const dumps = dumpsValidos(backupDir).filter((nome) => nome !== `${criado.nome}_preexistente.dump`);
    assert.equal(dumps.length, 1);
    assert.match(dumps[0], new RegExp(`^${criado.nome}_pre_migration_`));
    const dumpPath = join(backupDir, dumps[0]);
    const validacao = validarArquivoBackup(dumpPath, pgRestoreReal);
    assert.equal(validacao.listagem, "ok");
    assert.ok(validacao.tamanho > 0);
    const lista = spawnSync(pgRestoreReal, ["--list", dumpPath], { encoding: "utf8" });
    assert.equal(lista.status, 0, lista.stderr);
    assert.match(lista.stdout, /cds_schema_migrations|pagamentos_recebimentos/);
    assert.deepEqual(readFileSync(keepPath), keepAntes);

    const eventos = readFileSync(eventLog, "utf8")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((linha) => JSON.parse(linha));
    const idxBackup = eventos.findIndex((item) => item.evento === "BACKUP_VALIDATED");
    const idxMigration = eventos.findIndex((item) => item.evento === "MIGRATION_SQL");
    assert.ok(idxBackup >= 0);
    assert.ok(idxMigration >= 0);
    assert.ok(idxBackup < idxMigration);
    assert.equal(JSON.stringify(eventos).includes(decodeURIComponent(new URL(criado.url).password || "___")), false);

    const journal = await client.query(
      "SELECT migration_name FROM cds_schema_migrations ORDER BY migration_name",
    );
    assert.equal(journal.rows.at(-1).migration_name, "0024_pagamento_recebido_troco_ordem.sql");
    const check = runBootstrap(criado.url, ["--check"], { CDS_DB_BACKUP_DIR: backupDir });
    assert.equal(check.status, 0, check.stderr || check.stdout);
    assert.match(check.stdout, /pendentes=0/);
    assert.match(check.stdout, /estrutura=ok/);
  } finally {
    await client.end();
    await encerrarBancoDescartavel(criado.admin, criado.nome);
    rmSync(backupDir, { recursive: true, force: true });
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});

test("falhas de backup bloqueiam migration pendente em banco descartavel", async (t) => {
  const oficialAntes = await estadoOficial();
  const criado = await criarBancoDescartavel();
  if (!criado.ok) {
    t.diagnostic(`IMPEDIMENTO: ${criado.reason} O banco oficial não foi usado.`);
    assert.fail(criado.reason);
  }
  assertNaoOficial(criado.nome);

  const backupDir = mkdtempSync(join(tmpdir(), "cds-boot04-fail-"));
  const client = new Client({ connectionString: criado.url });
  await client.connect();
  try {
    const identidade = await client.query("SELECT current_database() AS db");
    assert.equal(identidade.rows[0].db, criado.nome);
    assertNaoOficial(identidade.rows[0].db);

    const inicial = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
    });
    assert.equal(inicial.status, 0, inicial.stderr || inicial.stdout);

    async function assertPendenteIntacta() {
      const journal = await client.query(
        "SELECT count(*)::int AS n FROM cds_schema_migrations WHERE migration_name = $1",
        ["0024_pagamento_recebido_troco_ordem.sql"],
      );
      assert.equal(journal.rows[0].n, 0);
      const coluna = await client.query(`
        SELECT count(*)::int AS n FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'pagamentos_recebimentos' AND column_name = 'troco'
      `);
      assert.equal(coluna.rows[0].n, 0);
    }

    await prepararPendente0024(client);
    const dumpAusente = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
      CDS_PG_DUMP: join(backupDir, "pg_dump_inexistente.exe"),
    });
    assert.notEqual(dumpAusente.status, 0);
    assert.match(dumpAusente.stderr, /pg_dump ausente/);
    await assertPendenteIntacta();

    const dumpFalho = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
      CDS_PG_DUMP: resolve(root, "tests/helpers/fake-pg-dump-fail.mjs"),
    });
    assert.notEqual(dumpFalho.status, 0);
    assert.match(dumpFalho.stderr, /pg_dump falhou/);
    await assertPendenteIntacta();

    const dumpVazio = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
      CDS_PG_DUMP: resolve(root, "tests/helpers/fake-pg-dump-empty.mjs"),
    });
    assert.notEqual(dumpVazio.status, 0);
    assert.match(dumpVazio.stderr, /backup vazio/);
    await assertPendenteIntacta();

    const restoreFalho = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: backupDir,
      CDS_PG_RESTORE: resolve(root, "tests/helpers/fake-pg-restore-fail.mjs"),
    });
    assert.notEqual(restoreFalho.status, 0);
    assert.match(restoreFalho.stderr, /pg_restore --list recusou/);
    await assertPendenteIntacta();

    const arquivoComoDir = join(backupDir, "nao-e-diretorio");
    writeFileSync(arquivoComoDir, "bloqueio");
    const semPermissao = runBootstrap(criado.url, ["--apply", "--confirm-database", criado.nome], {
      CDS_DB_BACKUP_DIR: arquivoComoDir,
    });
    assert.notEqual(semPermissao.status, 0);
    assert.match(semPermissao.stderr, /Falha de permissao no diretorio de backup/);
    await assertPendenteIntacta();

    const vazio = join(backupDir, "vazio.dump");
    writeFileSync(vazio, "");
    assert.throws(() => validarArquivoBackup(vazio, pgRestoreReal), /vazio/);
  } finally {
    await client.end();
    await encerrarBancoDescartavel(criado.admin, criado.nome);
    rmSync(backupDir, { recursive: true, force: true });
    const oficialDepois = await estadoOficial();
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
