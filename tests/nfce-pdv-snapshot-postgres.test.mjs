/**
 * CG-NFCE-65-02 — preparação fiscal da venda PDV em PostgreSQL isolado.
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
const tempUrlEnv = process.env.NFCE6502_TEMP_DATABASE_URL || process.env.PDV10_TEMP_DATABASE_URL || null;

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
  if (tempUrlEnv) {
    const nome = nomeBanco(tempUrlEnv);
    assertNaoOficial(nome);
    return { ok: true, url: tempUrlEnv, nome, admin: null, criado: false };
  }

  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return {
      ok: false,
      reason:
        "Sem NFCE6502_TEMP_DATABASE_URL, PDV10_TEMP_DATABASE_URL, INSTALACAO02_ADMIN_URL ou credencial local CREATEDB.",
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
    const databaseName = `cds_nfce6502_${randomBytes(6).toString("hex")}`;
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

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('NFCE 65-02 Lab'), ('Outra Empresa')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'nfce6502@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta, saldo_estoque,
      ncm, cfop, natureza_fiscal
    ) VALUES
      (1, 'PAP-1', 'Caneta', true, 'produto', 'un', 2.50, true, true, 99, '96081000', '5102', 'mercadoria'),
      (1, 'GRAF-1', 'Banner', false, 'produto_grafico', 'un', 80.00, true, true, 99, '49111090', '5102', 'mercadoria'),
      (1, 'SRV-1', 'Arte', false, 'servico', 'serv', 100.00, true, true, 0, NULL, NULL, 'servico'),
      (1, 'SEM-NCM', 'Sem NCM', true, 'produto', 'un', 3.00, true, true, 20, NULL, '5102', 'mercadoria')
  `);
  // CG-PRODUTO-01 — itens.fiscal_para_pdv não é mais lido. A origem do
  // estoque deriva dos saldos: itens 1 e 4 recebem saldo fiscal para que a
  // baixa PDV consuma o livro fiscal (fiscalParaPdvSnapshot=true).
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES (1, 'T1', 'Terminal 1', true)
  `);
  await client.query("UPDATE pdv_terminais SET f12_ativo = false");
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES
      (1, 'produto_acabado', 'fiscal', 1, 40.0000, 0, 'explicita', 0),
      (1, 'produto_acabado', 'fiscal', 4, 20.0000, 0, 'explicita', 0)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_grafico', 2, 5.0000, 0, 0)
  `);
}

async function estadoComercial(client, vendaId) {
  const venda = await client.query(
    `SELECT id, empresa_id, pedido_id, origem, status, fiscal_status, total_snapshot::text AS total,
            total_pago_snapshot::text AS pago, atualizado_em
     FROM vendas WHERE id = $1`,
    [vendaId],
  );
  const itens = await client.query(
    `SELECT id, ncm_snapshot, cfop_snapshot, natureza_fiscal_snapshot, total_snapshot::text AS total
     FROM venda_itens WHERE venda_id = $1 ORDER BY id`,
    [vendaId],
  );
  const pagamentos = await client.query(
    `SELECT id, valor::text AS valor, status FROM pagamentos_recebimentos WHERE venda_id = $1 ORDER BY id`,
    [vendaId],
  );
  const caixa = await client.query(
    `SELECT id, valor::text AS valor, tipo FROM movimentos_caixa WHERE venda_id = $1 ORDER BY id`,
    [vendaId],
  );
  const estoque = await client.query(
    `SELECT item_id, grupo_catalogo, saldo::text AS saldo
     FROM estoque_gerencial_saldos ORDER BY item_id, grupo_catalogo`,
  );
  const movimentos = await client.query(
    `SELECT count(*)::int AS n FROM estoque_gerencial_movimentos`,
  );
  const documentos = await client.query(`SELECT count(*)::int AS n FROM documentos_fiscais`);
  return {
    venda: venda.rows[0],
    itens: itens.rows,
    pagamentos: pagamentos.rows,
    caixa: caixa.rows,
    estoque: estoque.rows,
    movimentos: movimentos.rows[0].n,
    documentos: documentos.rows[0].n,
  };
}

async function inserirVendaFixture(client, { numero, origem, status, chave }) {
  const venda = await client.query(
    `INSERT INTO vendas (
      empresa_id, pedido_id, numero, cliente_id, usuario_id, origem, status,
      pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
      cliente_nome_snapshot, subtotal_snapshot, desconto_snapshot, acrescimo_snapshot,
      total_snapshot, total_pago_snapshot, saldo_pendente_snapshot, chave_importacao,
      fiscal_status, emitir_fiscal
    ) VALUES (
      1, NULL, $1, 1, 1, $2, $3,
      0, $2, 'n/a',
      'Consumidor', 5, 0, 0,
      5, 5, 0, $4,
      'nao_emitido', false
    ) RETURNING id`,
    [numero, origem, status, chave],
  );
  const vendaId = venda.rows[0].id;
  await client.query(
    `INSERT INTO venda_itens (
      venda_id, item_id, codigo_snapshot, descricao_snapshot, quantidade_snapshot,
      unidade_comercial_snapshot, preco_unitario_snapshot, desconto_snapshot, total_snapshot,
      detalhe_calculo_snapshot, ncm_snapshot, cfop_snapshot, natureza_fiscal_snapshot,
      fiscal_para_pdv_snapshot
    ) VALUES (
      $1, 1, 'PAP-1', 'Caneta histórica', 2,
      'un', 2.50, 0, 5,
      '{"modalidade":"unidade","observacao":"pdv:produto_comercial"}'::jsonb,
      '96081000', '5102', 'mercadoria', true
    )`,
    [vendaId],
  );
  return vendaId;
}

test("CG-NFCE-65-02 PostgreSQL isolado: snapshot PDV histórico e bloqueios", async (t) => {
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.ok && !provisionado.url) {
    t.diagnostic(`IMPEDIMENTO PostgreSQL isolado: ${provisionado.reason}`);
    assert.fail(
      `IMPEDIMENTO: prova PostgreSQL real isolada indisponível. ${provisionado.reason} Não declarar PASS.`,
    );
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
    const { prepararVendaPdvParaNfce, NfceVendaSnapshotError } = await import(
      "../src/lib/nfce-venda-snapshot.ts"
    );
    const dbmod = await import("../src/db/index.ts");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const entrada = (extra) => ({
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      itens: [{ produtoId: 1, quantidade: "2" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "5.00" }],
      ...extra,
    });

    const elegivel = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6502-elegivel" }));
    assert.equal(elegivel.resultado.fiscalStatus, "nao_emitido");

    const vendaGravada = await client.query(
      "SELECT pedido_id, origem, status, fiscal_status FROM vendas WHERE id = $1",
      [elegivel.resultado.vendaId],
    );
    assert.equal(vendaGravada.rows[0].pedido_id, null);
    assert.equal(vendaGravada.rows[0].origem, "pdv");
    assert.equal(vendaGravada.rows[0].status, "confirmada");

    const antes = await estadoComercial(client, elegivel.resultado.vendaId);
    const snapshot = await prepararVendaPdvParaNfce({
      empresaId: 1,
      vendaId: elegivel.resultado.vendaId,
    });
    assert.equal(snapshot.pedidoId, null);
    assert.equal(snapshot.origem, "pdv");
    assert.equal(snapshot.statusVenda, "confirmada");
    assert.equal(snapshot.fiscalStatus, "nao_emitido");
    assert.equal(snapshot.itens[0].ncm, "96081000");
    assert.equal(snapshot.itens[0].cfop, "5102");
    assert.equal(snapshot.itens[0].descricao, "Caneta");
    assert.equal(snapshot.itens[0].naturezaFiscal, "mercadoria");

    await client.query(
      "UPDATE itens SET ncm = '11111111', cfop = '6102', nome = 'Caneta alterada' WHERE id = 1",
    );
    const depoisCadastro = await prepararVendaPdvParaNfce({
      empresaId: 1,
      vendaId: elegivel.resultado.vendaId,
    });
    assert.equal(depoisCadastro.itens[0].ncm, "96081000");
    assert.equal(depoisCadastro.itens[0].cfop, "5102");
    assert.equal(depoisCadastro.itens[0].descricao, "Caneta");

    const depoisPreparacao = await estadoComercial(client, elegivel.resultado.vendaId);
    assert.deepEqual(depoisPreparacao, antes);
    assert.equal(depoisPreparacao.venda.fiscal_status, "nao_emitido");
    assert.equal(depoisPreparacao.documentos, 0);

    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 2, vendaId: elegivel.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "VENDA_NAO_ENCONTRADA",
    );

    const semNcm = await finalizarVendaPdv(
      deps,
      entrada({
        idempotencyKey: "nfce6502-sem-ncm",
        itens: [{ produtoId: 4, quantidade: "1" }],
        pagamentos: [{ formaPagamento: "PIX", valor: "3.00" }],
      }),
    );
    await client.query("UPDATE itens SET ncm = '96081000' WHERE id = 4");
    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: semNcm.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "DADO_FISCAL_AUSENTE"
        && error.message.includes("ncm ausente"),
    );

    const servico = await finalizarVendaPdv(
      deps,
      entrada({
        idempotencyKey: "nfce6502-servico",
        itens: [{ produtoId: 3, quantidade: "1" }],
        pagamentos: [{ formaPagamento: "PIX", valor: "100.00" }],
      }),
    );
    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: servico.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "SERVICO_GRAFICO"
        && error.message.includes("recusada integralmente"),
    );

    const mista = await finalizarVendaPdv(
      deps,
      entrada({
        idempotencyKey: "nfce6502-mista",
        itens: [
          { produtoId: 1, quantidade: "1" },
          { produtoId: 3, quantidade: "1" },
        ],
        pagamentos: [{ formaPagamento: "PIX", valor: "102.50" }],
      }),
    );
    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: mista.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "VENDA_NAO_ELEGIVEL"
        && error.message.includes("recusada integralmente"),
    );

    const naoConfirmadaId = await inserirVendaFixture(client, {
      numero: 9001,
      origem: "pdv",
      status: "aberta",
      chave: "nfce6502-aberta",
    });
    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: naoConfirmadaId }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "VENDA_NAO_CONFIRMADA",
    );

    const outraOrigemId = await inserirVendaFixture(client, {
      numero: 9002,
      origem: "importacao_manual",
      status: "confirmada",
      chave: "nfce6502-origem",
    });
    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: outraOrigemId }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "ORIGEM_INVALIDA",
    );

    const naturezaId = await inserirVendaFixture(client, {
      numero: 9003,
      origem: "pdv",
      status: "confirmada",
      chave: "nfce6502-natureza",
    });
    await client.query(
      "UPDATE venda_itens SET natureza_fiscal_snapshot = 'indefinida' WHERE venda_id = $1",
      [naturezaId],
    );
    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: naturezaId }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "ITEM_NAO_MERCADORIA",
    );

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
    if (provisionado.criado && provisionado.admin) {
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
  }
});
