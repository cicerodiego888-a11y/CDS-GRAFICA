/**
 * CG-F12-POLITICA-02 — concorrência, troca global durante finalização e
 * atomicidade administrativa em PostgreSQL descartável.
 * Não escreve no banco oficial cds_Grafica. Não chama a SEFAZ.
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

function lerSenhaPgpass(user) {
  const caminho = process.env.APPDATA
    ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf")
    : null;
  if (!caminho || !existsSync(caminho)) return null;
  for (const linha of readFileSync(caminho, "utf8").split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const [host, porta, db, usuario] = partes;
    const senha = partes.slice(4).join(":");
    const hostOk = host === "*" || host === "127.0.0.1" || host === "localhost";
    const portaOk = porta === "*" || porta === "5432";
    const dbOk = db === "*" || db === "postgres" || db === "cds_Grafica";
    const userOk = usuario === "*" || usuario === user;
    if (hostOk && portaOk && dbOk && userOk) return senha;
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

async function criarBancoDescartavel() {
  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return { ok: false, reason: "Sem credencial local para criar banco PostgreSQL descartável." };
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
    const databaseName = `cds_cgf12p2_${randomBytes(6).toString("hex")}`;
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
    const child = spawn(
      process.execPath,
      ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nomeBanco(databaseUrl)],
      {
        cwd: rootDir,
        env: { ...process.env, DATABASE_URL: databaseUrl },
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
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 800)}`));
    });
  });
}

async function snapshotOficial() {
  if (!officialUrl) return null;
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("SET default_transaction_read_only = on");
    const db = await client.query("select current_database() as n");
    const vendas = await client.query("select count(*)::int as n from vendas");
    const fiscal = await client.query("select count(*)::int as n, coalesce(sum(saldo), 0)::text as s from estoque_saldos");
    const gerencial = await client.query(
      "select count(*)::int as n, coalesce(sum(saldo), 0)::text as s from estoque_gerencial_saldos",
    );
    return {
      banco: db.rows[0].n,
      vendas: vendas.rows[0].n,
      fiscal: fiscal.rows[0],
      gerencial: gerencial.rows[0],
    };
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('CG-F12-POLITICA-02 Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'cgf12p2@local.test', 'hash', 'operador', true),
           (1, 'Admin', 'cgf12p2adm@local.test', 'hash', 'admin', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo, unidade_comercial,
      preco_venda, ativo, permite_venda_direta, saldo_estoque,
      ncm, cfop, natureza_fiscal
    ) VALUES
      (1, 'T1-ITEM', 'Item T1', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'T2-ITEM', 'Item T2', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria')
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo, f12_ativo)
    VALUES (1, 'T1', 'Terminal 1', true, true),
           (1, 'T2', 'Terminal 2', true, true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura, f12_ativo)
    VALUES (1, 1, 1, 'aberta', 0, false),
           (1, 2, 1, 'aberta', 0, false)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES
      (1, 'produto_acabado', 'fiscal', 1, 20.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 2, 20.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 5.0000, 0, 1),
      (1, 'produto_comercial', 2, 5.0000, 0, 1)
  `);
  await client.query(`
    UPDATE empresas
    SET config = '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":true}}'::jsonb
    WHERE id = 1
  `);
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("CG-F12-POLITICA-02 PostgreSQL isolado: concorrência, troca global e atomicidade", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok) {
    assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${provisionado.reason} Não declarar PASS.`);
  }

  const connectionString = provisionado.url;
  const databaseName = provisionado.nome;
  assertNaoOficial(databaseName);
  const client = new pg.Client({ connectionString });
  let poolEncerrado = false;

  try {
    await aplicarSchema(connectionString);
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, databaseName);
    assertNaoOficial(identidade.rows[0].name);
    await seed(client);

    process.env.DATABASE_URL = connectionString;
    const { finalizarVendaPdv } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { alternarF12Pdv, salvarAdministracaoF12Admin, consultarPoliticaF12Admin } = await import(
      "../src/lib/f12-politica-db.ts"
    );
    const { listarProdutosPdv } = await import("../src/lib/pdv-produtos.ts");
    const { repositorioPdvProdutosDb } = await import("../src/lib/pdv-produtos-db.ts");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const admin = { perfil: "admin", permissoes: ["configuracoes.alterar"] };

    const venda = (extra = {}) => {
      const itens = extra.itens ?? [{ produtoId: 1, quantidade: "1" }];
      const total = itens.reduce((acc, i) => acc + Number(i.quantidade) * 10, 0);
      return {
        empresaId: 1,
        operadorId: 1,
        terminalId: 1,
        caixaSessaoId: 1,
        idempotencyKey: `cgf12p2-${randomBytes(4).toString("hex")}`,
        pagamentos: [{ formaPagamento: "Dinheiro", valor: total.toFixed(2), valorEntregue: total.toFixed(2) }],
        classificarVendaComoFiscal: true,
        ...extra,
        itens,
      };
    };

    await t.test("dois terminais finalizam em paralelo com o mesmo estado global", async () => {
      const [v1, v2] = await Promise.all([
        finalizarVendaPdv(deps, venda({ terminalId: 1, caixaSessaoId: 1, itens: [{ produtoId: 1, quantidade: "1" }] })),
        finalizarVendaPdv(
          deps,
          venda({
            terminalId: 2,
            caixaSessaoId: 2,
            itens: [{ produtoId: 2, quantidade: "1" }],
          }),
        ),
      ]);
      assert.equal(v1.resultado.fiscalStatus, "pendente");
      assert.equal(v2.resultado.fiscalStatus, "pendente");
      const snaps = await client.query(
        "SELECT terminal_id, f12_ativo_snapshot FROM vendas ORDER BY id",
      );
      assert.equal(snaps.rows.length, 2);
      assert.equal(snaps.rows[0].f12_ativo_snapshot, true);
      assert.equal(snaps.rows[1].f12_ativo_snapshot, true);
    });

    await t.test("troca global durante finalização não gera snapshot desatualizado", async () => {
      const holder = new pg.Client({ connectionString });
      await holder.connect();
      try {
        await holder.query("BEGIN");
        await holder.query("SELECT id FROM empresas WHERE id = 1 FOR UPDATE");
        let concluiu = false;
        const vendaPromise = finalizarVendaPdv(
          deps,
          venda({
            terminalId: 2,
            caixaSessaoId: 2,
            idempotencyKey: "cgf12p2-lock-global",
            itens: [{ produtoId: 2, quantidade: "1" }],
          }),
        ).then((resultado) => {
          concluiu = true;
          return resultado;
        });
        await esperar(400);
        assert.equal(concluiu, false, "a finalização deve esperar o lock da empresa");
        await holder.query(`
          UPDATE empresas
          SET config = '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":false}}'::jsonb
          WHERE id = 1
        `);
        await holder.query("COMMIT");
        const vendaG = await vendaPromise;
        assert.equal(vendaG.resultado.fiscalStatus, "nao_emitido");
        const snap = await client.query(
          "SELECT f12_ativo_snapshot FROM vendas WHERE idempotency_key = 'cgf12p2-lock-global'",
        );
        assert.equal(snap.rows[0].f12_ativo_snapshot, false);
      } finally {
        try {
          await holder.query("ROLLBACK");
        } catch {
          /* ignore */
        }
        await holder.end();
      }
    });

    await t.test("toggle global concorrente com venda no outro terminal permanece consistente", async () => {
      await client.query(`
        UPDATE empresas
        SET config = '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":true}}'::jsonb
        WHERE id = 1
      `);
      const [vendaT1, toggle] = await Promise.all([
        finalizarVendaPdv(
          deps,
          venda({
            terminalId: 1,
            caixaSessaoId: 1,
            idempotencyKey: "cgf12p2-corrida",
            itens: [{ produtoId: 1, quantidade: "1" }],
          }),
        ),
        alternarF12Pdv({
          empresaId: 1,
          terminalId: 2,
          usuarioId: 2,
          ...admin,
        }),
      ]);
      const snap = await client.query(
        "SELECT f12_ativo_snapshot, fiscal_status FROM vendas WHERE idempotency_key = 'cgf12p2-corrida'",
      );
      if (snap.rows[0].f12_ativo_snapshot === true) {
        assert.equal(vendaT1.resultado.fiscalStatus, "pendente");
      } else {
        assert.equal(snap.rows[0].f12_ativo_snapshot, false);
        assert.equal(vendaT1.resultado.fiscalStatus, "nao_emitido");
      }
      assert.equal(typeof toggle.f12Ativo, "boolean");
    });

    await t.test("gravação administrativa é atômica e inválida não persiste nada", async () => {
      await client.query(`UPDATE empresas SET config = '{}'::jsonb WHERE id = 1`);
      const salvo = await salvarAdministracaoF12Admin({
        empresaId: 1,
        usuarioId: 2,
        controle: "ADMINISTRADOR",
        escopo: "TODOS",
        globalAtivo: true,
        estoqueNegativo: true,
      });
      assert.equal(salvo.politica.controle, "ADMINISTRADOR");
      assert.equal(salvo.politica.escopo, "TODOS");
      assert.equal(salvo.globalAtivo, true);
      assert.equal(salvo.estoqueNegativo, true);

      await assert.rejects(
        () =>
          salvarAdministracaoF12Admin({
            empresaId: 1,
            usuarioId: 2,
            controle: "ADMINISTRADOR",
            escopo: "RUIM",
            globalAtivo: false,
            estoqueNegativo: false,
          }),
        (erro) => erro.codigo === "ESCOPO_INVALIDO",
      );
      const depois = await consultarPoliticaF12Admin(1);
      assert.equal(depois.politica.escopo, "TODOS");
      assert.equal(depois.globalAtivo, true);
      assert.equal(depois.estoqueNegativo, true);
    });

    await t.test("catálogo PDV devolve só disponibilidade total", async () => {
      const catalogo = await listarProdutosPdv(repositorioPdvProdutosDb(), { empresaId: 1, limite: 20 });
      assert.ok(catalogo.dados.length >= 2);
      for (const produto of catalogo.dados) {
        assert.equal("saldoGerencial" in produto, false);
        assert.equal("saldoFiscalDisponivel" in produto, false);
        assert.equal("saldoGerencialDisponivel" in produto, false);
        assert.equal(typeof produto.disponibilidadeFisica, "number");
      }
    });

    const dbmod = await import("../src/db/index.ts");
    await dbmod.pool.end();
    poolEncerrado = true;
  } finally {
    if (!poolEncerrado) {
      try {
        const dbmod = await import("../src/db/index.ts");
        await dbmod.pool.end();
      } catch {
        /* ignore */
      }
    }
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
