/**
 * F12-02 — prova em PostgreSQL isolado. Nunca escreve em cds_Grafica.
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
  const caminho = process.env.APPDATA
    ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf")
    : null;
  if (!caminho || !existsSync(caminho)) return null;
  const linhas = readFileSync(caminho, "utf8").split(/\r?\n/);
  for (const linha of linhas) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const host = partes[0];
    const porta = partes[1];
    const db = partes[2];
    const usuario = partes[3];
    const senha = partes.slice(4).join(":");
    const hostOk = host === "*" || host === "127.0.0.1" || host === "localhost";
    const portaOk = porta === "*" || porta === "5432";
    const dbOk = db === "*" || db === database || db === "cds_Grafica";
    const userOk = usuario === "*" || usuario === user;
    if (hostOk && portaOk && dbOk && userOk) return senha;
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
    return {
      ok: false,
      reason: "Sem INSTALACAO02_ADMIN_URL, PDV10_ADMIN_URL ou credencial local CREATEDB.",
    };
  }
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado." };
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
    const databaseName = `cds_f12_02_${randomBytes(6).toString("hex")}`;
    assertNaoOficial(databaseName);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { ok: true, url: testUrl.toString(), nome: databaseName, admin, criado: true };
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
    const child = spawn(process.execPath, ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nomeBanco(databaseUrl)], {
      cwd: rootDir,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: ["ignore", "pipe", "pipe"],
    });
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
    assert.equal(db.rows[0].n, nomeBanco(officialUrl));
    const colSessao = await client.query(
      `select count(*)::int as n from information_schema.columns
       where table_schema = 'public' and table_name = 'pdv_caixa_sessoes' and column_name = 'f12_ativo'`,
    );
    const colVenda = await client.query(
      `select count(*)::int as n from information_schema.columns
       where table_schema = 'public' and table_name = 'vendas' and column_name = 'f12_ativo_snapshot'`,
    );
    let journal0019 = 0;
    const journal = await client.query(`select to_regclass('public.cds_schema_migrations') as r`);
    if (journal.rows[0].r) {
      const mig = await client.query(
        `select count(*)::int as n from cds_schema_migrations where migration_name = '0019_f12_sessao_caixa.sql'`,
      );
      journal0019 = mig.rows[0].n;
    }
    return {
      f12Sessao: colSessao.rows[0].n,
      f12Venda: colVenda.rows[0].n,
      journal0019,
    };
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('F12 Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Gestor', 'f12@local.test', 'hash', 'admin', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, codigo_barras, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta, saldo_estoque,
      fiscal_para_pdv
    ) VALUES
      (1, 'PAP-1', '7891000000011', 'Caneta', true, 'produto', 'un', 2.50, true, true, 99, false)
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo, f12_ativo)
    VALUES (1, 'T1', 'Terminal 1', true, false), (1, 'T2', 'Terminal 2', true, false)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0), (1, 2, 1, 'aberta', 0)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES (1, 'produto_comercial', 1, 40.0000, 0, 0)
  `);
}

test("F12-02 PostgreSQL isolado: sessão, snapshot, bloqueio ON e banco oficial intacto", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok) {
    t.diagnostic(`IMPEDIMENTO PostgreSQL isolado: ${provisionado.reason}`);
    assert.fail(`IMPEDIMENTO: prova PostgreSQL real isolada indisponível. ${provisionado.reason}`);
  }

  const connectionString = provisionado.url;
  assertNaoOficial(provisionado.nome);
  const client = new pg.Client({ connectionString });

  try {
    await aplicarSchema(connectionString);
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, provisionado.nome);

    const cols = await client.query(
      `select column_name, column_default, is_nullable
       from information_schema.columns
       where table_name = 'pdv_caixa_sessoes' and column_name in ('f12_ativo','f12_alterado_em','f12_alterado_por')
       order by column_name`,
    );
    assert.equal(cols.rows.length, 3);
    const snap = await client.query(
      `select column_default from information_schema.columns
       where table_name = 'vendas' and column_name = 'f12_ativo_snapshot'`,
    );
    assert.equal(snap.rows.length, 1);

    await seed(client);

    const iniciais = await client.query(
      `select id, f12_ativo from pdv_caixa_sessoes order by id`,
    );
    assert.deepEqual(iniciais.rows.map((r) => r.f12_ativo), [false, false]);

    process.env.DATABASE_URL = connectionString;
    const { alterarEstadoF12, consultarEstadoF12 } = await import("../src/lib/pdv-f12.ts");
    const { repositorioPdvF12Db } = await import("../src/lib/pdv-f12-db.ts");
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");

    const repo = repositorioPdvF12Db();
    await alterarEstadoF12(repo, {
      empresaId: 1,
      usuarioId: 1,
      caixaSessaoId: 1,
      ativo: true,
      podeAlterar: true,
    });
    const s1 = await consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 1 });
    const s2 = await consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 2 });
    assert.equal(s1.f12Ativo, true);
    assert.equal(s2.f12Ativo, false);

    await alterarEstadoF12(repo, {
      empresaId: 1,
      usuarioId: 1,
      caixaSessaoId: 1,
      ativo: false,
      podeAlterar: true,
    });

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const vendaOff = await finalizarVendaPdv(deps, {
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      idempotencyKey: "f12-02-off",
      itens: [{ produtoId: 1, quantidade: "2" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00", valorEntregue: "5.00" }],
      f12Ativo: true,
    });
    assert.equal(vendaOff.idempotente, false);
    const gravada = await client.query(
      `select f12_ativo_snapshot from vendas where id = $1`,
      [vendaOff.resultado.vendaId],
    );
    assert.equal(gravada.rows[0].f12_ativo_snapshot, false);
    const saldoGer = await client.query(
      `select saldo::text as s from estoque_gerencial_saldos where item_id = 1`,
    );
    assert.equal(saldoGer.rows[0].s, "38.0000");
    const movFiscal = await client.query(`select count(*)::int as n from movimentacoes_estoque`);
    assert.equal(movFiscal.rows[0].n, 0);
    const fiscalDocs = await client.query(`select count(*)::int as n from documentos_fiscais`);
    assert.equal(fiscalDocs.rows[0].n, 0);

    await client.query(`update pdv_terminais set f12_ativo = true where id = 1`);
    const vendaOn = await finalizarVendaPdv(deps, {
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      idempotencyKey: "f12-02-on",
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "2.50", valorEntregue: "2.50" }],
      f12Ativo: false,
    });
    assert.equal(vendaOn.idempotente, false);
    assert.equal(vendaOn.resultado.fiscalStatus, "nao_aplicavel");
    const gravadaOn = await client.query(
      `select f12_ativo_snapshot, fiscal_status from vendas where id = $1`,
      [vendaOn.resultado.vendaId],
    );
    assert.equal(gravadaOn.rows[0].f12_ativo_snapshot, true);
    assert.equal(gravadaOn.rows[0].fiscal_status, "nao_aplicavel");
    const fiscalDocsOn = await client.query(`select count(*)::int as n from documentos_fiscais`);
    assert.equal(fiscalDocsOn.rows[0].n, 0);
    const saldoAposOn = await client.query(
      `select saldo::text as s from estoque_gerencial_saldos where item_id = 1`,
    );
    assert.equal(saldoAposOn.rows[0].s, "37.0000");

    await client.query(`update pdv_caixa_sessoes set status = 'fechada', fechado_em = now() where id = 2`);
    await assert.rejects(
      () =>
        alterarEstadoF12(repo, {
          empresaId: 1,
          usuarioId: 1,
          caixaSessaoId: 2,
          ativo: true,
          podeAlterar: true,
        }),
      (erro) => erro && erro.codigo === "SESSAO_CAIXA_FECHADA",
    );

    await alterarEstadoF12(repo, {
      empresaId: 1,
      usuarioId: 1,
      caixaSessaoId: 1,
      ativo: false,
      podeAlterar: true,
    });
    const snapDepois = await client.query(
      `select f12_ativo_snapshot from vendas where id = $1`,
      [vendaOff.resultado.vendaId],
    );
    assert.equal(snapDepois.rows[0].f12_ativo_snapshot, false);

    const dbmod = await import("../src/db/index.ts");
    await dbmod.pool.end();
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
    if (provisionado.criado && provisionado.admin) {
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
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
