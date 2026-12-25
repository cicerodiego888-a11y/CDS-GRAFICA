/**
 * CG-PDV-RECEBIMENTO-AB-01 — persistência A/B em PostgreSQL descartável.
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
  if (!adminUrl) {
    return { ok: false, reason: "Sem credencial local CREATEDB para banco descartável." };
  }
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado." };
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const databaseName = `cds_pdv_ab_${randomBytes(6).toString("hex")}`;
  assertNaoOficial(databaseName);
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${databaseName}`;
  return { ok: true, url: testUrl.toString(), nome: databaseName, admin };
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
    const vendas = await client.query("select count(*)::int as n from vendas");
    const recs = await client.query("select count(*)::int as n from pagamentos_recebimentos");
    return { vendas: vendas.rows[0].n, recebimentos: recs.rows[0].n };
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('PDV AB Lab')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'pdv-ab@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor', true), (1, 'Cliente Lab', false)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta, saldo_estoque
    ) VALUES
      (1, 'FIS-1', 'Item fiscal', true, 'produto', 'un', 14.90, true, true, 20),
      (1, 'GER-1', 'Item gerencial', true, 'produto', 'un', 2.50, true, true, 20)
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo, f12_ativo)
    VALUES (1, 'T1', 'Terminal 1', true, true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, custo_medio, fonte_classificacao)
    VALUES (1, 'produto_acabado', 'fiscal', 1, 10.0000, 0, 0, 'explicita')
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 10.0000, 0, 0),
      (1, 'produto_comercial', 2, 10.0000, 0, 0)
  `);
}

async function recebimentos(client, vendaId) {
  const r = await client.query(
    `SELECT forma_pagamento, valor::text AS valor, valor_fiscal::text AS valor_fiscal,
            valor_nao_fiscal::text AS valor_nao_fiscal
       FROM pagamentos_recebimentos
      WHERE venda_id = $1
      ORDER BY ordem NULLS LAST, id`,
    [vendaId],
  );
  return r.rows;
}

test("CG-PDV-RECEBIMENTO-AB-01 PostgreSQL descartável: persistência A/B", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok) {
    t.diagnostic(`IMPEDIMENTO PostgreSQL isolado: ${provisionado.reason}`);
    assert.fail(`IMPEDIMENTO: prova PostgreSQL real isolada indisponível. ${provisionado.reason}`);
  }

  const connectionString = provisionado.url;
  const databaseName = provisionado.nome;
  assertNaoOficial(databaseName);
  const client = new pg.Client({ connectionString });
  let poolEncerrado = false;

  try {
    await aplicarSchema(connectionString);
    await client.connect();
    assert.equal((await client.query("SELECT current_database() AS name")).rows[0].name, databaseName);
    await seed(client);

    process.env.DATABASE_URL = connectionString;
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const dbmod = await import("../src/db/index.ts");
    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const entrada = (extra = {}) => ({
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      clienteId: 2,
      idempotencyKey: "pdv-ab-base",
      itens: [{ produtoId: 1, quantidade: "1" }, { produtoId: 2, quantidade: "1" }],
      pagamentos: [
        { formaPagamento: "PIX", valor: "14.90" },
        { formaPagamento: "Dinheiro", valor: "2.50", valorEntregue: "2.50" },
      ],
      classificarVendaComoFiscal: false,
      ...extra,
    });

    const mistaPixDinheiro = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "pdv-ab-pix-dinheiro" }));
    const linhasMista = await recebimentos(client, mistaPixDinheiro.resultado.vendaId);
    assert.equal(mistaPixDinheiro.resultado.total, "17.40");
    assert.equal(linhasMista.length, 2);
    assert.equal(linhasMista[0].forma_pagamento, "PIX");
    assert.equal(linhasMista[0].valor, "14.90");
    assert.equal(linhasMista[0].valor_fiscal, "14.90");
    assert.equal(linhasMista[0].valor_nao_fiscal, "0.00");
    assert.equal(linhasMista[1].forma_pagamento, "Dinheiro");
    assert.equal(linhasMista[1].valor, "2.50");
    assert.equal(linhasMista[1].valor_fiscal, "0.00");
    assert.equal(linhasMista[1].valor_nao_fiscal, "2.50");

    const replay = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "pdv-ab-pix-dinheiro" }));
    assert.equal(replay.idempotente, true);
    assert.equal(replay.resultado.vendaId, mistaPixDinheiro.resultado.vendaId);
    const depoisReplay = await recebimentos(client, mistaPixDinheiro.resultado.vendaId);
    assert.equal(depoisReplay.length, 2);

    const mistaDinheiroPix = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "pdv-ab-dinheiro-pix",
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "14.90", valorEntregue: "20.00" },
        { formaPagamento: "PIX", valor: "2.50" },
      ],
      classificarVendaComoFiscal: true,
    }));
    const linhasInverso = await recebimentos(client, mistaDinheiroPix.resultado.vendaId);
    assert.equal(linhasInverso[0].forma_pagamento, "Dinheiro");
    assert.equal(linhasInverso[0].valor_fiscal, "14.90");
    assert.equal(linhasInverso[1].forma_pagamento, "PIX");
    assert.equal(linhasInverso[1].valor_nao_fiscal, "2.50");

    const soFiscal = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "pdv-ab-so-fiscal",
      itens: [{ produtoId: 1, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Cartão de débito", valor: "14.90" }],
    }));
    const linhasFiscal = await recebimentos(client, soFiscal.resultado.vendaId);
    assert.equal(linhasFiscal.length, 1);
    assert.equal(linhasFiscal[0].valor_fiscal, "14.90");
    assert.equal(linhasFiscal[0].valor_nao_fiscal, "0.00");

    await client.query("UPDATE pdv_terminais SET f12_ativo = false WHERE id = 1");
    const soGerencial = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "pdv-ab-so-gerencial",
      itens: [{ produtoId: 2, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Cartão de crédito", valor: "2.50" }],
    }));
    const linhasGerencial = await recebimentos(client, soGerencial.resultado.vendaId);
    assert.equal(linhasGerencial.length, 1);
    assert.equal(linhasGerencial[0].valor_fiscal, "0.00");
    assert.equal(linhasGerencial[0].valor_nao_fiscal, "2.50");
    await client.query("UPDATE pdv_terminais SET f12_ativo = true WHERE id = 1");

    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "pdv-ab-prazo-sem-cliente",
        clienteId: null,
        pagamentos: [
          { formaPagamento: "A Prazo", valor: "14.90" },
          { formaPagamento: "A Prazo", valor: "2.50" },
        ],
      })),
      (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === "CLIENTE_PRAZO_OBRIGATORIO",
    );

    const prazo = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "pdv-ab-prazo-com-cliente",
      clienteId: 2,
      pagamentos: [
        { formaPagamento: "A Prazo", valor: "14.90" },
        { formaPagamento: "A Prazo", valor: "2.50" },
      ],
    }));
    const linhasPrazo = await recebimentos(client, prazo.resultado.vendaId);
    assert.ok(linhasPrazo.length >= 1);
    const somaPrazo = linhasPrazo.reduce((acc, row) => acc + Number(row.valor), 0);
    assert.equal(somaPrazo.toFixed(2), "17.40");

    const docs = await client.query("SELECT count(*)::int AS n FROM documentos_fiscais");
    assert.equal(docs.rows[0].n, 0);

    await dbmod.pool.end();
    poolEncerrado = true;
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
    if (!poolEncerrado) {
      try {
        const dbmod = await import("../src/db/index.ts");
        await dbmod.pool.end();
      } catch {
        /* ignore */
      }
    }
    try {
      await provisionado.admin.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [databaseName],
      );
      await provisionado.admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
    } finally {
      await provisionado.admin.end();
    }
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.equal(oficialDepois.vendas, oficialAntes.vendas);
    assert.equal(oficialDepois.recebimentos, oficialAntes.recebimentos);
  }
});
