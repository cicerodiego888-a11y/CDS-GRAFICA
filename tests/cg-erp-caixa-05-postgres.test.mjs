/**
 * CG-ERP-CAIXA-05 — vínculo da estação em PostgreSQL descartável.
 * Nunca escreve no banco oficial cds_Grafica.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  autenticarEstacaoTerminal,
  criarDesafioEstacao,
  revogarEstacaoTerminal,
  vincularEstacaoTerminal,
} from "../src/lib/pdv-estacao.ts";
import { resetarMemoriaEstacaoParaTeste } from "../src/lib/pdv-estacao-memoria.ts";
import { criarProvaEstacao } from "../src/lib/pdv-estacao-prova.ts";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function assertNaoOficial(databaseName) {
  assert.notEqual(databaseName, "cds_Grafica");
  if (officialUrl) assert.notEqual(databaseName, nomeBanco(officialUrl));
}

function lerSenhaPgpass(user, database) {
  const caminho = process.env.APPDATA ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf") : null;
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
  if (!adminUrl) return { ok: false, reason: "Sem URL administrativa local para CREATE DATABASE." };
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host nao local — CREATE DATABASE recusado." };
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  try {
    await admin.connect();
    const priv = await admin.query("SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user");
    if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
      await admin.end();
      return { ok: false, reason: "role admin sem CREATEDB/superuser." };
    }
    const databaseName = `cds_caixa05_${randomBytes(6).toString("hex")}`;
    assertNaoOficial(databaseName);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { ok: true, url: testUrl.toString(), nome: databaseName, admin };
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
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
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
        (SELECT count(*)::int FROM pdv_caixa_sessoes) AS sessoes,
        (SELECT count(*)::int FROM pdv_terminais WHERE estacao_id IS NOT NULL) AS vinculos
    `);
    return counts.rows[0];
  } finally {
    await client.end();
  }
}

test("vínculo PostgreSQL recusa duplicidade e preserva o banco oficial", async (t) => {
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
    await client.query(`INSERT INTO empresas (id, razao_social) VALUES (1, 'Empresa A'), (2, 'Empresa B')`);
    await client.query(`
      INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
      VALUES (1, 'CX-01', 'Caixa 1', true), (1, 'CX-02', 'Caixa 2', true), (2, 'CX-01', 'Caixa B', true)
    `);

    const repo = {
      async buscarPorId(empresaId, id) {
        const r = await client.query(
          `SELECT id, empresa_id, codigo, nome, ativo, estacao_id, estacao_segredo_hash
           FROM pdv_terminais WHERE empresa_id = $1 AND id = $2`,
          [empresaId, id],
        );
        const row = r.rows[0];
        return row ? {
          id: row.id, empresaId: row.empresa_id, codigo: row.codigo, nome: row.nome, ativo: row.ativo,
          estacaoId: row.estacao_id, estacaoSegredoHash: row.estacao_segredo_hash,
        } : null;
      },
      async buscarPorEstacaoId(empresaId, estacaoId) {
        const r = await client.query(
          `SELECT id, empresa_id, codigo, nome, ativo, estacao_id, estacao_segredo_hash
           FROM pdv_terminais WHERE empresa_id = $1 AND estacao_id = $2`,
          [empresaId, estacaoId],
        );
        const row = r.rows[0];
        return row ? {
          id: row.id, empresaId: row.empresa_id, codigo: row.codigo, nome: row.nome, ativo: row.ativo,
          estacaoId: row.estacao_id, estacaoSegredoHash: row.estacao_segredo_hash,
        } : null;
      },
      async vincular(entrada) {
        const r = await client.query(
          `UPDATE pdv_terminais SET estacao_id = $1, estacao_segredo_hash = $2
           WHERE id = $3 AND empresa_id = $4 AND estacao_id IS NULL
           RETURNING id, empresa_id, codigo, nome, ativo, estacao_id, estacao_segredo_hash`,
          [entrada.estacaoId, entrada.estacaoSegredoHash, entrada.terminalId, entrada.empresaId],
        );
        const row = r.rows[0];
        return row ? {
          id: row.id, empresaId: row.empresa_id, codigo: row.codigo, nome: row.nome, ativo: row.ativo,
          estacaoId: row.estacao_id, estacaoSegredoHash: row.estacao_segredo_hash,
        } : null;
      },
      async renovarHash() { return null; },
      async revogar(entrada) {
        const r = await client.query(
          `UPDATE pdv_terminais SET estacao_id = NULL, estacao_segredo_hash = NULL
           WHERE id = $1 AND empresa_id = $2 AND estacao_id = $3
           RETURNING id, empresa_id, codigo, nome, ativo, estacao_id, estacao_segredo_hash`,
          [entrada.terminalId, entrada.empresaId, entrada.estacaoId],
        );
        const row = r.rows[0];
        return row ? {
          id: row.id, empresaId: row.empresa_id, codigo: row.codigo, nome: row.nome, ativo: row.ativo,
          estacaoId: row.estacao_id, estacaoSegredoHash: row.estacao_segredo_hash,
        } : null;
      },
    };

    resetarMemoriaEstacaoParaTeste();
    const estacaoId = "11111111-1111-4111-8111-111111111111";
    const segredo = "c".repeat(64);
    const desafio = criarDesafioEstacao({ usuarioId: 1, empresaId: 1 });
    await vincularEstacaoTerminal(repo, {
      empresaId: 1,
      usuarioId: 1,
      perfil: "super_admin",
      terminalId: 1,
      estacaoId,
      segredo,
      desafio: desafio.desafio,
      prova: criarProvaEstacao(segredo, estacaoId, "vincular", desafio.desafio),
    });

    const desafioDup = criarDesafioEstacao({ usuarioId: 1, empresaId: 1 });
    await assert.rejects(
      () => vincularEstacaoTerminal(repo, {
        empresaId: 1,
        usuarioId: 1,
        perfil: "super_admin",
        terminalId: 2,
        estacaoId,
        segredo,
        desafio: desafioDup.desafio,
        prova: criarProvaEstacao(segredo, estacaoId, "vincular", desafioDup.desafio),
      }),
      /VINCULO_DUPLICADO|já está vinculada/,
    );

    const hashes = await client.query(`SELECT estacao_segredo_hash FROM pdv_terminais WHERE id = 1`);
    assert.equal(String(hashes.rows[0].estacao_segredo_hash).includes(segredo), false);

    const desafioAuth = criarDesafioEstacao({ usuarioId: 1, empresaId: 1 });
    const autenticada = await autenticarEstacaoTerminal(repo, {
      empresaId: 1,
      usuarioId: 1,
      estacaoId,
      segredo,
      desafio: desafioAuth.desafio,
      prova: criarProvaEstacao(segredo, estacaoId, "autenticar", desafioAuth.desafio),
    });
    assert.equal(autenticada.terminal.codigo, "CX-01");

    const desafioRev = criarDesafioEstacao({ usuarioId: 1, empresaId: 1 });
    await revogarEstacaoTerminal(repo, {
      empresaId: 1,
      usuarioId: 1,
      perfil: "super_admin",
      estacaoId,
      segredo,
      desafio: desafioRev.desafio,
      prova: criarProvaEstacao(segredo, estacaoId, "revogar", desafioRev.desafio),
    });

    const sessoes = await client.query(`SELECT count(*)::int AS n FROM pdv_caixa_sessoes`);
    assert.equal(sessoes.rows[0].n, 0);
  } finally {
    try { await client.end(); } catch { /* ignore */ }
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
  if (oficialAntes && oficialDepois) assert.deepEqual(oficialDepois, oficialAntes);
});
