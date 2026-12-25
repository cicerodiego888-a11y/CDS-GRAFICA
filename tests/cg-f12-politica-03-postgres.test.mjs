/**
 * CG-F12-POLITICA-03 — resposta HTTP do operador, idempotência, mensagens
 * de estoque e numeração concorrente PDV × importação.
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
import { definirTokenSessaoTeste } from "./stubs/next-headers-mock.mjs";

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
    const databaseName = `cds_cgf12p3_${randomBytes(6).toString("hex")}`;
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
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('CG-F12-POLITICA-03 Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'cgf12p3@local.test', 'hash', 'operador', true)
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
    VALUES (1, 'T1', 'Terminal 1', true, true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura, f12_ativo)
    VALUES (1, 1, 1, 'aberta', 0, false)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES
      (1, 'produto_acabado', 'fiscal', 1, 2.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 2, 20.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 1.0000, 0, 1),
      (1, 'produto_comercial', 2, 5.0000, 0, 1)
  `);
  await client.query(`
    UPDATE empresas
    SET config = '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":true}}'::jsonb
    WHERE id = 1
  `);
  await client.query(`
    INSERT INTO pedidos (
      empresa_id, numero, cliente_id, usuario_id, origem, status,
      subtotal, total, total_pago
    ) VALUES (1, 1, 1, 1, 'direto', 'aberto', 10.00, 10.00, 0)
  `);
  await client.query(`
    INSERT INTO pedido_itens (pedido_id, item_id, descricao, quantidade, preco_unitario, total)
    VALUES (1, 2, 'Item T2', 1, 10.00, 10.00)
  `);
  const sessaoId = `cgf12p3-${randomBytes(12).toString("hex")}`;
  await client.query(
    `INSERT INTO sessoes (id, usuario_id, expira_em) VALUES ($1, 1, now() + interval '2 days')`,
    [sessaoId],
  );
  return sessaoId;
}

function jsonReq(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function assertRespostaOperador(dados) {
  assert.equal("parcelas" in dados, false);
  for (const item of dados.itens ?? []) {
    assert.equal("saldoGerencial" in item, false);
  }
  for (const baixa of dados.baixasEstoque ?? []) {
    assert.equal("livroOrigem" in baixa, false);
  }
}

test("CG-F12-POLITICA-03 PostgreSQL isolado: API, mensagens e numeração", async (t) => {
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
    const sessaoId = await seed(client);

    process.env.DATABASE_URL = connectionString;
    definirTokenSessaoTeste(sessaoId);
    const { POST: finalizarHttp } = await import("../src/app/api/pdv/vendas/finalizar/route.ts");
    const { finalizarVendaPdv } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { importarPedidoParaVenda } = await import("../src/lib/vendas/importacao.ts");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };

    await t.test("resposta HTTP e idempotente omitem campos internos", async () => {
      const payload = {
        terminalId: 1,
        caixaSessaoId: 1,
        idempotencyKey: "cgf12p3-http",
        itens: [{ produtoId: 1, quantidade: "1" }],
        pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" }],
        classificarVendaComoFiscal: true,
      };
      const primeira = await finalizarHttp(jsonReq("http://pdv.local/api/pdv/vendas/finalizar", payload));
      const primeiraBody = await primeira.json();
      assert.equal(primeira.status, 201);
      assertRespostaOperador(primeiraBody.dados);

      const gravado = await client.query(
        "SELECT idempotency_response_json FROM vendas WHERE idempotency_key = 'cgf12p3-http'",
      );
      const armazenado = JSON.parse(gravado.rows[0].idempotency_response_json);
      assertRespostaOperador(armazenado);

      const evento = await client.query(
        "SELECT payload FROM venda_eventos WHERE venda_id = $1 AND tipo = 'finalizacao_comercial'",
        [primeiraBody.dados.vendaId],
      );
      assert.ok(evento.rows[0].payload.parcelas.valorFiscal);
      assert.ok(evento.rows[0].payload.parcelas.valorNaoFiscal);

      const replay = await finalizarHttp(jsonReq("http://pdv.local/api/pdv/vendas/finalizar", payload));
      const replayBody = await replay.json();
      assert.equal(replay.status, 200);
      assert.equal(replayBody.idempotente, true);
      assert.equal(replayBody.dados.vendaId, primeiraBody.dados.vendaId);
      assertRespostaOperador(replayBody.dados);
    });

    await t.test("mensagem de saldo insuficiente informa só o total disponível", async () => {
      const resposta = await finalizarHttp(
        jsonReq("http://pdv.local/api/pdv/vendas/finalizar", {
          terminalId: 1,
          caixaSessaoId: 1,
          idempotencyKey: "cgf12p3-saldo",
          itens: [{ produtoId: 1, quantidade: "9" }],
          pagamentos: [{ formaPagamento: "Dinheiro", valor: "90.00", valorEntregue: "90.00" }],
          classificarVendaComoFiscal: true,
        }),
      );
      const body = await resposta.json();
      assert.equal(resposta.status, 409);
      assert.equal(body.codigo, "SALDO_INSUFICIENTE");
      assert.match(body.erro, /Saldo insuficiente/);
      assert.match(body.erro, /Disponível:/);
      assert.doesNotMatch(body.erro, /fiscal|gerencial/i);
    });

    await t.test("PDV e importação concorrentes recebem números distintos", async () => {
      const [vendaPdv, importada] = await Promise.all([
        finalizarVendaPdv(deps, {
          empresaId: 1,
          operadorId: 1,
          terminalId: 1,
          caixaSessaoId: 1,
          idempotencyKey: "cgf12p3-numero",
          itens: [{ produtoId: 2, quantidade: "1" }],
          pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" }],
          classificarVendaComoFiscal: true,
        }),
        importarPedidoParaVenda({
          empresaId: 1,
          pedidoId: 1,
          origem: "importacao_manual",
          usuarioId: 1,
        }),
      ]);
      assert.equal(vendaPdv.idempotente, false);
      assert.equal(importada.jaExistia, false);
      const numeros = await client.query(
        "SELECT numero, origem FROM vendas WHERE empresa_id = 1 ORDER BY numero",
      );
      const lista = numeros.rows.map((r) => r.numero);
      assert.equal(new Set(lista).size, lista.length);
      assert.ok(lista.includes(vendaPdv.resultado.numero));
      const importNumero = await client.query("SELECT numero FROM vendas WHERE id = $1", [importada.vendaId]);
      assert.ok(lista.includes(importNumero.rows[0].numero));
      assert.notEqual(vendaPdv.resultado.numero, importNumero.rows[0].numero);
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
