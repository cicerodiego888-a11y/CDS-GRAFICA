/**
 * CG-ERP-CAIXA-07 — solicitação de PDV em PostgreSQL descartável.
 * Valida a migration 0029 e o fluxo aprovar/rejeitar contra constraints reais.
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
  ErroPdvEstacao,
} from "../src/lib/pdv-estacao.ts";
import { resetarMemoriaEstacaoParaTeste } from "../src/lib/pdv-estacao-memoria.ts";
import { criarProvaEstacao } from "../src/lib/pdv-estacao-prova.ts";
import {
  consultarSituacaoEstacao,
  decidirSolicitacaoEstacao,
  listarSolicitacoesEstacao,
  solicitarIdentificacaoEstacao,
} from "../src/lib/pdv-estacao-solicitacao.ts";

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
    const databaseName = `cds_caixa07_${randomBytes(6).toString("hex")}`;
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

function mapTerminal(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    codigo: row.codigo,
    nome: row.nome,
    ativo: row.ativo,
    estacaoId: row.estacao_id,
    estacaoSegredoHash: row.estacao_segredo_hash,
  };
}

function mapSolicitacao(row) {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    estacaoId: row.estacao_id,
    nomeSolicitado: row.nome_solicitado,
    status: row.status,
    terminalId: row.terminal_id,
    decididoPor: row.decidido_por,
    decididoEm: row.decidido_em,
    motivo: row.motivo,
    criadoEm: row.criado_em,
    estacaoSegredoHash: row.estacao_segredo_hash,
  };
}

const SELECT_SOL = `SELECT id, empresa_id, estacao_id, nome_solicitado, status, terminal_id,
  decidido_por, decidido_em, motivo, criado_em, estacao_segredo_hash
  FROM pdv_estacao_solicitacoes`;

function repos(client) {
  const estacaoRepo = {
    async buscarPorId(empresaId, id) {
      const r = await client.query(
        `SELECT id, empresa_id, codigo, nome, ativo, estacao_id, estacao_segredo_hash
         FROM pdv_terminais WHERE empresa_id = $1 AND id = $2`,
        [empresaId, id],
      );
      return r.rows[0] ? mapTerminal(r.rows[0]) : null;
    },
    async buscarPorEstacaoId(empresaId, estacaoId) {
      const r = await client.query(
        `SELECT id, empresa_id, codigo, nome, ativo, estacao_id, estacao_segredo_hash
         FROM pdv_terminais WHERE empresa_id = $1 AND estacao_id = $2`,
        [empresaId, estacaoId],
      );
      return r.rows[0] ? mapTerminal(r.rows[0]) : null;
    },
    async vincular() { return null; },
    async renovarHash() { return null; },
    async revogar() { return null; },
    async atualizarNome() { return null; },
  };

  const solicitacaoRepo = {
    async buscarPendente(empresaId, estacaoId) {
      const r = await client.query(
        `${SELECT_SOL} WHERE empresa_id = $1 AND estacao_id = $2 AND status = 'pendente' LIMIT 1`,
        [empresaId, estacaoId],
      );
      return r.rows[0] ? mapSolicitacao(r.rows[0]) : null;
    },
    async buscarUltima(empresaId, estacaoId) {
      const r = await client.query(
        `${SELECT_SOL} WHERE empresa_id = $1 AND estacao_id = $2 ORDER BY id DESC LIMIT 1`,
        [empresaId, estacaoId],
      );
      return r.rows[0] ? mapSolicitacao(r.rows[0]) : null;
    },
    async buscarPorId(empresaId, id) {
      const r = await client.query(
        `${SELECT_SOL} WHERE empresa_id = $1 AND id = $2 LIMIT 1`,
        [empresaId, id],
      );
      return r.rows[0] ? mapSolicitacao(r.rows[0]) : null;
    },
    async inserir(entrada) {
      const r = await client.query(
        `INSERT INTO pdv_estacao_solicitacoes (empresa_id, estacao_id, nome_solicitado, estacao_segredo_hash)
         VALUES ($1, $2, $3, $4) RETURNING id, empresa_id, estacao_id, nome_solicitado, status,
           terminal_id, decidido_por, decidido_em, motivo, criado_em, estacao_segredo_hash`,
        [entrada.empresaId, entrada.estacaoId, entrada.nomeSolicitado, entrada.estacaoSegredoHash],
      );
      return mapSolicitacao(r.rows[0]);
    },
    async listar(empresaId) {
      const r = await client.query(
        `${SELECT_SOL} WHERE empresa_id = $1 ORDER BY id DESC LIMIT 200`,
        [empresaId],
      );
      return r.rows.map(mapSolicitacao);
    },
    async codigoEmUso(empresaId, codigo) {
      const r = await client.query(
        `SELECT id FROM pdv_terminais WHERE empresa_id = $1 AND codigo = $2 LIMIT 1`,
        [empresaId, codigo],
      );
      return Boolean(r.rows[0]);
    },
    async aprovar(entrada) {
      await client.query("BEGIN");
      try {
        const sol = await client.query(
          `SELECT id, estacao_id, estacao_segredo_hash FROM pdv_estacao_solicitacoes
           WHERE id = $1 AND empresa_id = $2 AND status = 'pendente' LIMIT 1`,
          [entrada.solicitacaoId, entrada.empresaId],
        );
        if (!sol.rows[0]) {
          await client.query("ROLLBACK");
          return null;
        }
        const terminal = await client.query(
          `INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo, estacao_id, estacao_segredo_hash)
           VALUES ($1, $2, $3, true, $4, $5) RETURNING id`,
          [entrada.empresaId, entrada.codigo, entrada.nome, sol.rows[0].estacao_id, sol.rows[0].estacao_segredo_hash],
        );
        const atualizada = await client.query(
          `UPDATE pdv_estacao_solicitacoes
           SET status = 'aprovada', terminal_id = $1, decidido_por = $2, decidido_em = now()
           WHERE id = $3 AND status = 'pendente' RETURNING id`,
          [terminal.rows[0].id, entrada.usuarioId, entrada.solicitacaoId],
        );
        if (!atualizada.rows[0]) throw new Error("concorrencia_na_aprovacao");
        await client.query("COMMIT");
        const completa = await client.query(`${SELECT_SOL} WHERE id = $1`, [entrada.solicitacaoId]);
        return { solicitacao: mapSolicitacao(completa.rows[0]), terminalId: terminal.rows[0].id };
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    },
    async rejeitar(entrada) {
      const r = await client.query(
        `UPDATE pdv_estacao_solicitacoes
         SET status = 'rejeitada', decidido_por = $1, decidido_em = now(), motivo = $2
         WHERE id = $3 AND empresa_id = $4 AND status = 'pendente'
         RETURNING id, empresa_id, estacao_id, nome_solicitado, status, terminal_id,
           decidido_por, decidido_em, motivo, criado_em, estacao_segredo_hash`,
        [entrada.usuarioId, entrada.motivo, entrada.solicitacaoId, entrada.empresaId],
      );
      return r.rows[0] ? mapSolicitacao(r.rows[0]) : null;
    },
  };

  return { estacaoRepo, solicitacaoRepo };
}

function entradaEstacao(empresaId, usuarioId, estacaoId, segredo, operacao, extra = {}) {
  const desafio = criarDesafioEstacao({ usuarioId, empresaId });
  return {
    empresaId,
    usuarioId,
    estacaoId,
    segredo,
    desafio: desafio.desafio,
    prova: criarProvaEstacao(segredo, estacaoId, operacao, desafio.desafio),
    ...extra,
  };
}

test("fluxo solicitar → pendente → aprovar → autenticada em PostgreSQL descartável", async (t) => {
  const banco = await criarBancoDescartavel();
  if (!banco.ok) {
    t.skip(banco.reason);
    return;
  }

  const client = new pg.Client({ connectionString: banco.url });
  try {
    await aplicarSchema(banco.url);
    await client.connect();

    const tabela = await client.query(
      `SELECT to_regclass('public.pdv_estacao_solicitacoes') AS t`,
    );
    assert.equal(tabela.rows[0].t, "pdv_estacao_solicitacoes", "migration 0029 deve criar a tabela");

    const indice = await client.query(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'pdv_estacao_solicitacoes'`,
    );
    assert.ok(indice.rows.some((r) => r.indexname === "pdv_estacao_solicitacoes_pendente_uidx"));

    await client.query(`INSERT INTO empresas (id, razao_social) VALUES (1, 'Empresa A'), (2, 'Empresa B')`);
    await client.query(
      `INSERT INTO usuarios (id, empresa_id, nome, email, senha_hash, perfil, ativo)
       VALUES (1, 1, 'Admin', 'admin@teste.local', 'x', 'super_admin', true)`,
    );
    const { estacaoRepo, solicitacaoRepo } = repos(client);
    resetarMemoriaEstacaoParaTeste();

    const estacaoId = "11111111-1111-4111-8111-111111111111";
    const segredo = "d".repeat(64);

    const sol = await solicitarIdentificacaoEstacao(estacaoRepo, solicitacaoRepo, {
      ...entradaEstacao(1, 5, estacaoId, segredo, "solicitar", { nome: "PDV-01" }),
    });
    assert.equal(sol.solicitacao.status, "pendente");

    const totalAntes = await client.query(`SELECT count(*)::int AS n FROM pdv_terminais`);
    assert.equal(totalAntes.rows[0].n, 0, "solicitação não cria terminal");

    await assert.rejects(
      () => autenticarEstacaoTerminal(estacaoRepo, entradaEstacao(1, 5, estacaoId, segredo, "autenticar")),
      (error) => error instanceof ErroPdvEstacao && error.codigo === "ESTACAO_NAO_VINCULADA",
    );

    const decisao = await decidirSolicitacaoEstacao(estacaoRepo, solicitacaoRepo, {
      empresaId: 1,
      usuarioId: 1,
      perfil: "super_admin",
      solicitacaoId: sol.solicitacao.id,
      acao: "aprovar",
      codigo: "PDV-01",
    });
    assert.equal(decisao.terminal.codigo, "PDV-01");
    assert.equal(decisao.terminal.nome, "PDV-01", "nome padrão vem do nome solicitado");

    const terminal = await client.query(
      `SELECT ativo, estacao_id, estacao_segredo_hash FROM pdv_terminais WHERE id = $1`,
      [decisao.terminal.id],
    );
    assert.equal(terminal.rows[0].ativo, true);
    assert.equal(terminal.rows[0].estacao_id, estacaoId);
    assert.ok(terminal.rows[0].estacao_segredo_hash);

    const autenticada = await autenticarEstacaoTerminal(estacaoRepo, entradaEstacao(1, 5, estacaoId, segredo, "autenticar"));
    assert.equal(autenticada.terminal.codigo, "PDV-01");

    const lista = await listarSolicitacoesEstacao(solicitacaoRepo, { empresaId: 1, perfil: "super_admin" });
    assert.equal(lista.length, 1);
    assert.equal(lista[0].status, "aprovada");
    assert.equal(lista[0].terminalId, decisao.terminal.id);

    await assert.rejects(
      () => listarSolicitacoesEstacao(solicitacaoRepo, { empresaId: 1, perfil: "operador" }),
      (error) => error instanceof ErroPdvEstacao && error.codigo === "SUPER_ADMIN_OBRIGATORIO",
    );

    const sol2 = await solicitarIdentificacaoEstacao(estacaoRepo, solicitacaoRepo, {
      ...entradaEstacao(2, 5, "22222222-2222-4222-8222-222222222222", "e".repeat(64), "solicitar", { nome: "PDV-B" }),
    });
    await decidirSolicitacaoEstacao(estacaoRepo, solicitacaoRepo, {
      empresaId: 2, usuarioId: 1, perfil: "super_admin",
      solicitacaoId: sol2.solicitacao.id, acao: "rejeitar", motivo: "Fora do escopo.",
    });
    const consulta2 = await consultarSituacaoEstacao(estacaoRepo, solicitacaoRepo, {
      ...entradaEstacao(2, 5, "22222222-2222-4222-8222-222222222222", "e".repeat(64), "consultar"),
    });
    assert.equal(consulta2.situacao, "rejeitada");
    assert.equal(consulta2.motivo, "Fora do escopo.");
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
});
