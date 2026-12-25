/**
 * CG-PDV-11 — contrato HTTP das rotas usadas pela UI, com PostgreSQL descartável.
 * Não escreve em cds_Grafica. Não sobe Next sobre o banco oficial.
 */
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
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
  const caminho = process.env.APPDATA ? resolve(process.env.APPDATA, "postgresql", "pgpass.conf") : null;
  if (!caminho || !existsSync(caminho)) return null;
  for (const linha of readFileSync(caminho, "utf8").split(/\r?\n/)) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const partes = t.split(":");
    if (partes.length < 5) continue;
    const [host, porta, , usuario] = partes;
    const senha = partes.slice(4).join(":");
    if ((host === "*" || host === "127.0.0.1") && (porta === "*" || porta === "5432") && (usuario === "*" || usuario === user)) {
      return senha;
    }
  }
  return null;
}

function hashSenha(senha) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(senha, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

async function criarBanco() {
  if (process.env.PDV11_TEMP_DATABASE_URL) {
    const nome = nomeBanco(process.env.PDV11_TEMP_DATABASE_URL);
    assertNaoOficial(nome);
    return { url: process.env.PDV11_TEMP_DATABASE_URL, nome, admin: null, criado: false };
  }
  const senha = lerSenhaPgpass("postgres");
  const adminUrl =
    process.env.PDV11_ADMIN_URL ||
    process.env.PDV10_ADMIN_URL ||
    process.env.INSTALACAO02_ADMIN_URL ||
    (senha ? `postgresql://postgres:${encodeURIComponent(senha)}@127.0.0.1:5432/postgres` : null);
  if (!adminUrl) {
    assert.fail("IMPEDIMENTO: PostgreSQL isolado indisponível para PDV-11. Não declarar PASS.");
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const nome = `cds_pdv11_${randomBytes(6).toString("hex")}`;
  assertNaoOficial(nome);
  await admin.query(`CREATE DATABASE "${nome}"`);
  const url = new URL(adminUrl);
  url.pathname = `/${nome}`;
  return { url: url.toString(), nome, admin, criado: true };
}

function bootstrap(databaseUrl) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nomeBanco(databaseUrl)], {
      cwd: rootDir,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (c) => {
      stderr += String(c);
    });
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou: ${stderr.slice(0, 400)}`));
    });
  });
}

async function seed(client) {
  const senha = hashSenha("pdv11-teste");
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('PDV11 Lab')`);
  await client.query(
    `INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
     VALUES (1, 'Operador PDV11', 'pdv11@local.test', $1, 'operador', true)`,
    [senha],
  );
  await client.query(`INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao) VALUES (1, 'Consumidor', true)`);
  await client.query(`
    INSERT INTO itens (empresa_id, codigo, nome, produto_revenda, tipo, unidade_comercial, preco_venda, ativo, permite_venda_direta)
    VALUES
      (1, 'PAP-1', 'Caneta', true, 'produto', 'un', 2.50, true, true),
      (1, 'GRAF-1', 'Banner', false, 'produto_grafico', 'un', 80.00, true, true),
      (1, 'SRV-1', 'Arte', false, 'servico', 'serv', 100.00, true, true)
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES (1, 'T1', 'Terminal 1', true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES (1, 'produto_comercial', 1, 10.0000, 0, 0), (1, 'produto_grafico', 2, 3.0000, 0, 0)
  `);
  const sessaoId = `pdv11-${randomBytes(12).toString("hex")}`;
  await client.query(`INSERT INTO sessoes (id, usuario_id, expira_em) VALUES ($1, 1, now() + interval '2 days')`, [
    sessaoId,
  ]);
  return sessaoId;
}

function jsonReq(url, body) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("CG-PDV-11 rotas reais isoladas: cálculo, 201, replay 200, concorrência e erros", async () => {
  const banco = await criarBanco();
  const client = new pg.Client({ connectionString: banco.url });
  try {
    await bootstrap(banco.url);
    await client.connect();
    const identidade = await client.query("select current_database() as n");
    assert.equal(identidade.rows[0].n, banco.nome);
    assertNaoOficial(identidade.rows[0].n);
    const sessaoId = await seed(client);

    process.env.DATABASE_URL = banco.url;
    definirTokenSessaoTeste(sessaoId);

    const { POST: calcular } = await import("../src/app/api/pdv/carrinho/calcular/route.ts");
    const { POST: finalizar } = await import("../src/app/api/pdv/vendas/finalizar/route.ts");
    const { GET: produtos } = await import("../src/app/api/pdv/produtos/route.ts");
    const dbmod = await import("../src/db/index.ts");
    const lista = await produtos(new Request("http://pdv11.local/api/pdv/produtos?pagina=1&limite=20"));
    const listaBody = await lista.json();
    assert.equal(lista.status, 200);
    const origens = new Set((listaBody.dados ?? []).map((p) => p.origemCatalogo));
    assert.ok(origens.has("produto_comercial"));
    assert.ok(origens.has("produto_grafico"));
    assert.ok(origens.has("servico_grafico"));

    const calc = await calcular(
      jsonReq("http://pdv11.local/api/pdv/carrinho/calcular", {
        itens: [
          { produtoId: 1, quantidade: "2" },
          { produtoId: 2, quantidade: "1" },
          { produtoId: 3, quantidade: "1" },
        ],
      }),
    );
    const calcBody = await calc.json();
    assert.equal(calc.status, 200);
    assert.equal(calcBody.dados.total, "185.00");

    const calcQty = await calcular(
      jsonReq("http://pdv11.local/api/pdv/carrinho/calcular", {
        itens: [{ produtoId: 1, quantidade: "1" }],
      }),
    );
    assert.equal((await calcQty.json()).dados.total, "2.50");

    const payload = {
      terminalId: 1,
      caixaSessaoId: 1,
      idempotencyKey: "pdv11-http-1",
      itens: [{ produtoId: 1, quantidade: "2", precoUnitario: "0.01" }],
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00", valorEntregue: "10.00" }],
    };
    const venda = await finalizar(jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", payload));
    const vendaBody = await venda.json();
    assert.equal(venda.status, 201);
    assert.equal(vendaBody.dados.total, "5.00");
    assert.equal(vendaBody.dados.troco, "5.00");
    assert.equal(vendaBody.dados.fiscalStatus, "nao_emitido");
    assert.equal(vendaBody.dados.itens[0].precoUnitario, "2.50");

    const replay = await finalizar(jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", payload));
    const replayBody = await replay.json();
    assert.equal(replay.status, 200);
    assert.equal(replayBody.idempotente, true);
    assert.equal(replayBody.dados.vendaId, vendaBody.dados.vendaId);

    const combinado = await finalizar(
      jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", {
        terminalId: 1,
        caixaSessaoId: 1,
        idempotencyKey: "pdv11-http-combo",
        itens: [{ produtoId: 1, quantidade: "2" }],
        pagamentos: [
          { formaPagamento: "Dinheiro", valor: "2.00", valorEntregue: "2.00" },
          { formaPagamento: "PIX", valor: "3.00" },
        ],
      }),
    );
    const combinadoBody = await combinado.json();
    assert.equal(combinado.status, 201);
    assert.ok(combinadoBody.dados.recebimentos.length >= 2);
    assert.equal(
      combinadoBody.dados.recebimentos.reduce((acc, rec) => acc + Number(rec.valor), 0).toFixed(2),
      "5.00",
    );

    const concPayload = {
      terminalId: 1,
      caixaSessaoId: 1,
      idempotencyKey: "pdv11-http-conc",
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "2.50" }],
    };
    const [c1, c2] = await Promise.all([
      finalizar(jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", concPayload)),
      finalizar(jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", concPayload)),
    ]);
    const b1 = await c1.json();
    const b2 = await c2.json();
    assert.ok([200, 201].includes(c1.status));
    assert.ok([200, 201].includes(c2.status));
    assert.equal(b1.dados.vendaId, b2.dados.vendaId);

    const saldoBaixo = await finalizar(
      jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", {
        terminalId: 1,
        caixaSessaoId: 1,
        idempotencyKey: "pdv11-http-saldo",
        itens: [{ produtoId: 1, quantidade: "50" }],
        pagamentos: [{ formaPagamento: "Dinheiro", valor: "125.00" }],
      }),
    );
    const saldoBody = await saldoBaixo.json();
    assert.equal(saldoBaixo.status, 409);
    assert.equal(saldoBody.codigo, "SALDO_INSUFICIENTE");

    await client.query(`UPDATE pdv_caixa_sessoes SET status = 'fechada', fechado_em = now() WHERE id = 1`);
    const caixaFechado = await finalizar(
      jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", { ...payload, idempotencyKey: "pdv11-http-caixa" }),
    );
    assert.equal(caixaFechado.status, 409);
    assert.equal((await caixaFechado.json()).codigo, "SESSAO_CAIXA_FECHADA");
    await client.query(`UPDATE pdv_caixa_sessoes SET status = 'aberta', fechado_em = NULL WHERE id = 1`);

    await client.query(`UPDATE pdv_terminais SET ativo = false WHERE id = 1`);
    const termOff = await finalizar(
      jsonReq("http://pdv11.local/api/pdv/vendas/finalizar", { ...payload, idempotencyKey: "pdv11-http-term" }),
    );
    assert.equal(termOff.status, 409);
    assert.equal((await termOff.json()).codigo, "TERMINAL_INATIVO");

    if (officialUrl) {
      const oficial = new pg.Client({ connectionString: officialUrl });
      await oficial.connect();
      try {
        const n = await oficial.query(`select count(*)::int as n from vendas where idempotency_key like 'pdv11-http-%'`);
        assert.equal(n.rows[0].n, 0);
      } finally {
        await oficial.end();
      }
    }

    await dbmod.pool.end();
  } finally {
    definirTokenSessaoTeste(null);
    try {
      await client.end();
    } catch {
      /* ignore */
    }
    if (banco.criado && banco.admin) {
      try {
        await banco.admin.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [banco.nome],
        );
        await banco.admin.query(`DROP DATABASE IF EXISTS "${banco.nome}"`);
      } finally {
        await banco.admin.end();
      }
    }
  }
});
