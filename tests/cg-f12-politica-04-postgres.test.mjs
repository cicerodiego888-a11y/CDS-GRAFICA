/**
 * CG-F12-POLITICA-04 — saldo insuficiente com F12 ON/OFF e falha na baixa.
 * PostgreSQL descartável. Não escreve em cds_Grafica. Não chama a SEFAZ.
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
    const databaseName = `cds_cgf12p4_${randomBytes(6).toString("hex")}`;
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
    return { banco: db.rows[0].n, vendas: vendas.rows[0].n };
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('CG-F12-POLITICA-04 Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'cgf12p4@local.test', 'hash', 'operador', true)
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
      (1, 'T1-ITEM', 'Item T1', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria')
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo, f12_ativo)
    VALUES (1, 'T1', 'Terminal 1', true, true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura, f12_ativo)
    VALUES (1, 1, 1, 'aberta', 0, false)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES (1, 'produto_acabado', 'fiscal', 1, 2.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES (1, 'produto_comercial', 1, 1.0000, 0, 1)
  `);
  await client.query(`
    UPDATE empresas
    SET config = '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":true}}'::jsonb
    WHERE id = 1
  `);
}

function assertMensagemOperador(mensagem) {
  assert.match(mensagem, /Saldo insuficiente/);
  assert.match(mensagem, /Disponível: 3\.0000/);
  assert.doesNotMatch(mensagem, /fiscal|gerencial/i);
  assert.doesNotMatch(mensagem, /Disponível: 2\.0000/);
  assert.doesNotMatch(mensagem, /Disponível: 1\.0000/);
}

test("CG-F12-POLITICA-04 PostgreSQL isolado: mensagens de saldo insuficiente", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok) {
    assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${provisionado.reason} Não declarar PASS.`);
  }

  const connectionString = provisionado.url;
  assertNaoOficial(provisionado.nome);
  const client = new pg.Client({ connectionString });
  let poolEncerrado = false;

  try {
    await aplicarSchema(connectionString);
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, provisionado.nome);
    await seed(client);

    process.env.DATABASE_URL = connectionString;
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { mensagemErroFinalizacaoPdv } = await import("../src/lib/pdv-ui-finalizacao.ts");
    const { aplicarBaixasPorOrigem } = await import("../src/lib/pdv-estoque-origem.ts");
    const { db } = await import("../src/db/index.ts");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const vendaInsuficiente = (chave) =>
      finalizarVendaPdv(deps, {
        empresaId: 1,
        operadorId: 1,
        terminalId: 1,
        caixaSessaoId: 1,
        idempotencyKey: chave,
        itens: [{ produtoId: 1, quantidade: "5" }],
        pagamentos: [{ formaPagamento: "Dinheiro", valor: "50.00", valorEntregue: "50.00" }],
        classificarVendaComoFiscal: true,
      });

    await t.test("F12 ON: operador recebe saldo total sem identificar livros", async () => {
      await assert.rejects(
        () => vendaInsuficiente("cgf12p4-on"),
        (erro) => {
          assert.equal(erro instanceof ErroPdvFinalizacao, true);
          assert.equal(erro.codigo, "SALDO_INSUFICIENTE");
          const ui = mensagemErroFinalizacaoPdv(erro.codigo, erro.message);
          assertMensagemOperador(ui);
          return true;
        },
      );
    });

    await t.test("F12 OFF: operador recebe o mesmo saldo total", async () => {
      await client.query(`
        UPDATE empresas
        SET config = '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":false}}'::jsonb
        WHERE id = 1
      `);
      await assert.rejects(
        () => vendaInsuficiente("cgf12p4-off"),
        (erro) => {
          assert.equal(erro.codigo, "SALDO_INSUFICIENTE");
          const ui = mensagemErroFinalizacaoPdv(erro.codigo, erro.message);
          assertMensagemOperador(ui);
          return true;
        },
      );
    });

    await t.test("falha na baixa informa o total, sem saldo isolado", async () => {
      await assert.rejects(
        () =>
          db.transaction(async (tx) => {
            await aplicarBaixasPorOrigem(tx, {
              empresaId: 1,
              usuarioId: 1,
              vendaId: 1,
              numero: 1,
              planos: [{
                produtoId: 1,
                origemCatalogo: "produto_comercial",
                quantidade: BigInt(50000),
                livro: "fiscal",
                fiscal: {
                  id: 1,
                  saldo: BigInt(20000),
                  reservado: BigInt(0),
                  custoMedio: "1",
                },
                gerencial: {
                  id: 1,
                  saldo: BigInt(10000),
                  reservado: BigInt(0),
                  custoMedio: "1",
                },
              }],
            });
          }),
        (erro) => {
          assert.equal(erro.codigo, "SALDO_INSUFICIENTE");
          const ui = mensagemErroFinalizacaoPdv(erro.codigo, erro.message);
          assertMensagemOperador(ui);
          return true;
        },
      );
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
