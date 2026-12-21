/**
 * CG-DB-BOOTSTRAP-04 — backup pré-migration em PostgreSQL descartável.
 * Nunca escreve nem gera dump do banco oficial cds_Grafica.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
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
const migrationCount = readdirSync(resolve(root, "src/db/migrations"))
  .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).length;
config({ path: resolve(root, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;
const pgDumpReal = "C:\\Program Files\\PostgreSQL\\19\\bin\\pg_dump.exe";
const pgRestoreReal = "C:\\Program Files\\PostgreSQL\\19\\bin\\pg_restore.exe";
const fakePgDumpFail = resolve(root, "tests/helpers/fake-pg-dump-fail.mjs");
const fakePgRestoreFail = resolve(root, "tests/helpers/fake-pg-restore-fail.mjs");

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

function runBootstrapAsync(databaseUrl, args, extraEnv = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(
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
        windowsHide: true,
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", rejectPromise);
    child.on("close", (status, signal) => resolvePromise({ status, signal, stdout, stderr }));
  });
}

function sha256Arquivo(arquivo) {
  return createHash("sha256").update(readFileSync(arquivo)).digest("hex");
}

function criarDump(databaseUrl, arquivo) {
  const parsedUrl = new URL(databaseUrl);
  const env = { ...process.env };
  const senha = decodeURIComponent(parsedUrl.password || "");
  if (senha) env.PGPASSWORD = senha;
  else delete env.PGPASSWORD;
  const result = spawnSync(
    pgDumpReal,
    [
      "--format=custom",
      "--no-owner",
      "--file",
      arquivo,
      "--host",
      parsedUrl.hostname || "127.0.0.1",
      "--port",
      parsedUrl.port || "5432",
      "--username",
      decodeURIComponent(parsedUrl.username),
      "--dbname",
      decodeURIComponent(parsedUrl.pathname.replace(/^\//, "")),
    ],
    { env, encoding: "utf8", timeout: 120_000, windowsHide: true },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
}

function argsReutilizarBackup(database, arquivo, sha256, migration, migrationSha256) {
  return [
    "--apply",
    "--confirm-database",
    database,
    "--reuse-backup",
    arquivo,
    "--reuse-backup-sha256",
    sha256,
    "--confirm-reuse-backup",
    "--authorized-migration",
    migration,
    "--authorized-migration-sha256",
    migrationSha256,
  ];
}

async function prepararPendente0025(client) {
  await client.query("DROP TABLE requisicoes_reposicao_eventos");
  await client.query("DROP TABLE requisicoes_reposicao");
  await client.query("DELETE FROM cds_schema_migrations WHERE migration_name = $1", [
    "0025_cg_estoque_10_requisicoes_reposicao.sql",
  ]);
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
    assert.match(vazio.stdout, new RegExp(`bootstrap concluido com ${migrationCount} migrations`));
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
    assert.equal(journal.rows.at(-1).migration_name, "0025_cg_estoque_10_requisicoes_reposicao.sql");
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

test("reutilizacao explicita valida origem, migration e arquivo em PostgreSQL descartavel", async (t) => {
  const destino = await criarBancoDescartavel();
  if (!destino.ok) {
    t.diagnostic(`IMPEDIMENTO: ${destino.reason} O banco oficial não foi usado.`);
    assert.fail(destino.reason);
  }
  assertNaoOficial(destino.nome);

  let origem;
  let clienteDestino;
  let clienteOrigem;
  const backupDir = mkdtempSync(join(tmpdir(), "cds-boot04-reuse-"));
  const backupOrigemDir = mkdtempSync(join(tmpdir(), "cds-boot04-auto-"));
  const eventLog = join(backupDir, "eventos.jsonl");
  const origemEventLog = join(backupOrigemDir, "eventos.jsonl");
  try {
    origem = await criarBancoDescartavel();
    if (!origem.ok) {
      t.diagnostic(`IMPEDIMENTO: ${origem.reason} O banco oficial não foi usado.`);
      assert.fail(origem.reason);
    }
    assertNaoOficial(origem.nome);

    clienteDestino = new Client({ connectionString: destino.url });
    clienteOrigem = new Client({ connectionString: origem.url });
    await clienteDestino.connect();
    await clienteOrigem.connect();

    for (const banco of [destino, origem]) {
      const inicial = runBootstrap(banco.url, ["--apply", "--confirm-database", banco.nome]);
      assert.equal(inicial.status, 0, inicial.stderr || inicial.stdout);
    }
    await prepararPendente0025(clienteDestino);
    await prepararPendente0025(clienteOrigem);

    const backupDestino = join(backupDir, "backup-destino.dump");
    const backupOrigem = join(backupDir, "backup-outra-origem.dump");
    criarDump(destino.url, backupDestino);
    criarDump(origem.url, backupOrigem);
    const hashDestino = sha256Arquivo(backupDestino);
    const hashOrigem = sha256Arquivo(backupOrigem);
    const backupDestinoAntes = hashDestino;
    const migration = "0025_cg_estoque_10_requisicoes_reposicao.sql";
    const migrationSha256 = createHash("sha256")
      .update(readFileSync(resolve(root, "src/db/migrations", migration)))
      .digest("hex");
    const reuseArgs = argsReutilizarBackup(
      destino.nome,
      backupDestino,
      hashDestino.toUpperCase(),
      migration,
      migrationSha256,
    );
    const reuseEnv = {
      CDS_DB_BACKUP_DIR: backupDir,
      CDS_DB_BACKUP_EVENT_LOG: eventLog,
      CDS_PG_DUMP: fakePgDumpFail,
    };

    const listagemOrigem = spawnSync(pgRestoreReal, ["--list", backupDestino], {
      encoding: "utf8",
      windowsHide: true,
    });
    assert.equal(listagemOrigem.status, 0, listagemOrigem.stderr);
    assert.match(listagemOrigem.stdout, new RegExp(`^;\\s*dbname:\\s*${destino.nome}$`, "m"));

    await t.test("requer confirmacao explicita da reutilizacao", () => {
      const args = reuseArgs.filter((arg) => arg !== "--confirm-reuse-backup");
      const result = runBootstrap(destino.url, args, reuseEnv);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /--confirm-reuse-backup/);
    });

    await t.test("recusa banco de destino divergente", () => {
      const args = [...reuseArgs];
      args[args.indexOf("--confirm-database") + 1] = origem.nome;
      const result = runBootstrap(destino.url, args, reuseEnv);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /nao corresponde ao banco conectado/);
    });

    await t.test("recusa arquivo ausente e hash divergente", () => {
      const ausente = argsReutilizarBackup(
        destino.nome,
        join(backupDir, "ausente.dump"),
        hashDestino,
        migration,
        migrationSha256,
      );
      const arquivoAusente = runBootstrap(destino.url, ausente, reuseEnv);
      assert.notEqual(arquivoAusente.status, 0);
      assert.match(arquivoAusente.stderr, /nao existe/);

      const hashErrado = argsReutilizarBackup(
        destino.nome,
        backupDestino,
        "0".repeat(64),
        migration,
        migrationSha256,
      );
      const hashDivergente = runBootstrap(destino.url, hashErrado, reuseEnv);
      assert.notEqual(hashDivergente.status, 0);
      assert.match(hashDivergente.stderr, /SHA-256.*diverge/);
    });

    await t.test("recusa dump inválido e falha no pg_restore --list", () => {
      const backupInvalido = join(backupDir, "invalido.dump");
      writeFileSync(backupInvalido, "nao e um dump");
      const argsInvalidos = argsReutilizarBackup(
        destino.nome,
        backupInvalido,
        sha256Arquivo(backupInvalido),
        migration,
        migrationSha256,
      );
      const dumpInvalido = runBootstrap(destino.url, argsInvalidos, reuseEnv);
      assert.notEqual(dumpInvalido.status, 0);
      assert.match(dumpInvalido.stderr, /formato customizado/);

      const restoreFalho = runBootstrap(destino.url, reuseArgs, {
        ...reuseEnv,
        CDS_PG_RESTORE: fakePgRestoreFail,
      });
      assert.notEqual(restoreFalho.status, 0);
      assert.match(restoreFalho.stderr, /pg_restore --list recusou/);
    });

    await t.test("recusa origem e migration não autorizadas", () => {
      const outraOrigem = argsReutilizarBackup(
        destino.nome,
        backupOrigem,
        hashOrigem,
        migration,
        migrationSha256,
      );
      const origemDivergente = runBootstrap(destino.url, outraOrigem, reuseEnv);
      assert.notEqual(origemDivergente.status, 0);
      assert.match(origemDivergente.stderr, /Banco de origem do backup/);

      const migrationDivergente = argsReutilizarBackup(
        destino.nome,
        backupDestino,
        hashDestino,
        "0024_pagamento_recebido_troco_ordem.sql",
        "a".repeat(64),
      );
      const nomeDivergente = runBootstrap(destino.url, migrationDivergente, reuseEnv);
      assert.notEqual(nomeDivergente.status, 0);
      assert.match(nomeDivergente.stderr, /Migration pendente ou checksum diverge/);

      const checksumDivergente = argsReutilizarBackup(
        destino.nome,
        backupDestino,
        hashDestino,
        migration,
        "a".repeat(64),
      );
      const hashMigrationDivergente = runBootstrap(destino.url, checksumDivergente, reuseEnv);
      assert.notEqual(hashMigrationDivergente.status, 0);
      assert.match(hashMigrationDivergente.stderr, /Migration pendente ou checksum diverge/);
    });

    await t.test("modo normal continua criando backup e não reutiliza implicitamente", () => {
      const auto = runBootstrap(origem.url, ["--apply", "--confirm-database", origem.nome], {
        CDS_DB_BACKUP_DIR: backupOrigemDir,
        CDS_DB_BACKUP_EVENT_LOG: origemEventLog,
      });
      assert.equal(auto.status, 0, auto.stderr || auto.stdout);
      assert.match(auto.stdout, /Backup validado:/);
      assert.equal(dumpsValidos(backupOrigemDir).length, 1);
      const eventos = readFileSync(origemEventLog, "utf8")
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((linha) => JSON.parse(linha));
      assert.ok(eventos.some((evento) => evento.evento === "BACKUP_VALIDATED"));

      const semReutilizacao = runBootstrap(
        destino.url,
        ["--apply", "--confirm-database", destino.nome],
        reuseEnv,
      );
      assert.notEqual(semReutilizacao.status, 0);
      assert.match(semReutilizacao.stderr, /pg_dump falhou/);
      assert.equal(sha256Arquivo(backupDestino), backupDestinoAntes);
    });

    await t.test("falha transacional reverte migration e journal", async () => {
      await clienteDestino.query(`
        ALTER TABLE cds_schema_migrations
        ADD CONSTRAINT teste_bloqueia_journal_0025
        CHECK (migration_name <> '0025_cg_estoque_10_requisicoes_reposicao.sql')
      `);
      const falha = runBootstrap(destino.url, reuseArgs, reuseEnv);
      assert.notEqual(falha.status, 0);
      const estado = await clienteDestino.query(`
        SELECT
          to_regclass('public.requisicoes_reposicao') AS requisicoes,
          to_regclass('public.requisicoes_reposicao_eventos') AS eventos,
          (SELECT count(*)::int FROM cds_schema_migrations
           WHERE migration_name = '0025_cg_estoque_10_requisicoes_reposicao.sql') AS journal
      `);
      assert.equal(estado.rows[0].requisicoes, null);
      assert.equal(estado.rows[0].eventos, null);
      assert.equal(estado.rows[0].journal, 0);
      await clienteDestino.query(
        "ALTER TABLE cds_schema_migrations DROP CONSTRAINT teste_bloqueia_journal_0025",
      );
    });

    await t.test("reutiliza sem pg_dump, preserva arquivo e serializa concorrência", async () => {
      writeFileSync(eventLog, "");
      const results = await Promise.all([
        runBootstrapAsync(destino.url, reuseArgs, reuseEnv),
        runBootstrapAsync(destino.url, reuseArgs, reuseEnv),
      ]);
      assert.equal(results.filter((result) => result.status === 0).length, 1);
      assert.equal(results.filter((result) => result.status !== 0).length, 1);
      const journal = await clienteDestino.query(
        `SELECT migration_name, sha256 FROM cds_schema_migrations
         WHERE migration_name = $1`,
        [migration],
      );
      assert.equal(journal.rows.length, 1);
      assert.equal(journal.rows[0].sha256, migrationSha256);
      assert.equal(sha256Arquivo(backupDestino), backupDestinoAntes);
      assert.deepEqual(
        dumpsValidos(backupDir).sort(),
        ["backup-destino.dump", "backup-outra-origem.dump", "invalido.dump"].sort(),
      );
      const eventos = readFileSync(eventLog, "utf8")
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((linha) => JSON.parse(linha));
      assert.ok(eventos.some((evento) => evento.evento === "BACKUP_REUSED"));
      assert.equal(eventos.some((evento) => evento.evento === "BACKUP_START"), false);
      assert.match(results.find((result) => result.status === 0).stdout, /backup preexistente validado e reutilizado/i);
    });
  } finally {
    if (clienteDestino) await clienteDestino.end();
    if (clienteOrigem) await clienteOrigem.end();
    if (origem?.ok) await encerrarBancoDescartavel(origem.admin, origem.nome);
    await encerrarBancoDescartavel(destino.admin, destino.nome);
    rmSync(backupDir, { recursive: true, force: true });
    rmSync(backupOrigemDir, { recursive: true, force: true });
  }
});
