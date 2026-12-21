/**
 * CG-NFCE-65-09 — composição fiscal da venda PDV em PostgreSQL isolado.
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
const tempUrlEnv = process.env.NFCE6509_TEMP_DATABASE_URL || process.env.PDV10_TEMP_DATABASE_URL || null;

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
  if (tempUrlEnv) {
    const nome = nomeBanco(tempUrlEnv);
    assertNaoOficial(nome);
    return { ok: true, url: tempUrlEnv, nome, admin: null, criado: false };
  }

  const adminUrl = urlAdminLocal();
  if (!adminUrl) {
    return {
      ok: false,
      reason: "Sem NFCE6509_TEMP_DATABASE_URL, PDV10_TEMP_DATABASE_URL, INSTALACAO02_ADMIN_URL ou credencial local CREATEDB.",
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
    const databaseName = `cds_nfce6509_${randomBytes(6).toString("hex")}`;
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

async function estadoOficial() {
  if (!officialUrl) return null;
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const db = await client.query("SELECT current_database() AS n");
    assert.equal(db.rows[0].n, "cds_Grafica");
    const counts = await client.query(
      `SELECT
         (SELECT count(*)::int FROM vendas) AS vendas,
         (SELECT count(*)::int FROM venda_itens) AS venda_itens,
         (SELECT count(*)::int FROM documentos_fiscais) AS documentos`,
    );
    await client.query("ROLLBACK");
    return counts.rows[0];
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('NFCE 65-09 Lab'), ('Outra Empresa')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'nfce6509@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta, saldo_estoque,
      ncm, cfop, natureza_fiscal, cst, csosn, origem_mercadoria, cest,
      aliquota_icms, aliquota_pis, aliquota_cofins, cst_ibs_cbs, c_class_trib
    ) VALUES
      (1, 'PAP-1', 'Caneta', true, 'produto', 'un', 2.50, true, true, 99,
       '96081000', '5102', 'mercadoria', '00', '102', '0', '1234567',
       18.00, 0, 7.60, '000', '000001'),
      (1, 'GRAF-1', 'Banner', false, 'produto_grafico', 'un', 80.00, true, true, 99,
       '49111090', '5102', 'mercadoria', NULL, NULL, NULL, NULL,
       NULL, NULL, NULL, NULL, NULL),
      (1, 'SRV-1', 'Arte', false, 'servico', 'serv', 100.00, true, true, 0,
       NULL, NULL, 'servico', NULL, NULL, NULL, NULL,
       NULL, NULL, NULL, NULL, NULL),
      (1, 'SEM-NCM', 'Sem NCM', true, 'produto', 'un', 3.00, true, true, 20,
       NULL, '5102', 'mercadoria', '00', '102', '0', NULL,
       NULL, NULL, NULL, NULL, NULL)
  `);
  await client.query("UPDATE itens SET fiscal_para_pdv = true");
  await client.query(`
    INSERT INTO materiais (empresa_id, codigo, nome, unidade, ncm, cfop, ativo)
    VALUES (1, 'MAT-1', 'Insumo gerencial', 'un', '48025610', '5102', true)
  `);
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
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 40.0000, 0, 0),
      (1, 'produto_grafico', 2, 5.0000, 0, 0),
      (1, 'produto_comercial', 4, 20.0000, 0, 0)
  `);
}

async function estadoComercial(client, vendaId) {
  const venda = await client.query(
    `SELECT status, fiscal_status, total_snapshot::text AS total FROM vendas WHERE id = $1`,
    [vendaId],
  );
  const itens = await client.query(
    `SELECT id, ncm_snapshot, cfop_snapshot, cst_snapshot, aliquota_pis_snapshot::text AS pis
     FROM venda_itens WHERE venda_id = $1 ORDER BY id`,
    [vendaId],
  );
  const documentos = await client.query(`SELECT count(*)::int AS n FROM documentos_fiscais`);
  return { venda: venda.rows[0], itens: itens.rows, documentos: documentos.rows[0].n };
}

test("CG-NFCE-65-09 PostgreSQL isolado: composição fiscal dos itens da NFC-e", async (t) => {
  const oficialAntes = await estadoOficial();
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
    const { comporVendaPdvParaNfce, NfceVendaSnapshotError } = await import(
      "../src/lib/nfce-composicao.ts"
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

    const elegivel = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6509-elegivel",
      itens: [
        { produtoId: 1, quantidade: "2" },
        { produtoId: 2, quantidade: "1" },
      ],
      pagamentos: [{ formaPagamento: "PIX", valor: "85.00" }],
    }));
    await assert.rejects(
      () => comporVendaPdvParaNfce({
        empresaId: 1,
        vendaId: elegivel.resultado.vendaId,
      }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "VENDA_NAO_ELEGIVEL",
    );

    await client.query(
      `UPDATE vendas
       SET f12_ativo_snapshot = true, emitir_fiscal = true, fiscal_status = 'pendente'
       WHERE id = $1`,
      [elegivel.resultado.vendaId],
    );
    await client.query(
      `DELETE FROM estoque_gerencial_movimentos
       WHERE empresa_id = 1
         AND (
           (origem_tipo = 'pdv_venda' AND origem_id = $1)
           OR chave_idempotencia LIKE $2
         )`,
      [elegivel.resultado.vendaId, `empresa:1:pdv-venda:${elegivel.resultado.vendaId}:item:%`],
    );
    await client.query(
      `INSERT INTO estoque_movimentos (
         empresa_id, tipo_estoque, contexto, item_id, tipo_movimento, quantidade,
         saldo_anterior, saldo_apos, saldo_reservado_anterior, saldo_reservado_apos,
         venda_id, chave_idempotencia, payload_canonico, fonte_autorizacao, usuario_id
       ) VALUES
         (1, 'produto_acabado', 'fiscal', 1, 'saida', 2,
          2, 0, 0, 0, $1, $2, '{}', 'explicita', 1),
         (1, 'produto_acabado', 'fiscal', 2, 'saida', 1,
          1, 0, 0, 0, $1, $3, '{}', 'explicita', 1)`,
      [
        elegivel.resultado.vendaId,
        `nfce6509:fiscal:${elegivel.resultado.vendaId}:1`,
        `nfce6509:fiscal:${elegivel.resultado.vendaId}:2`,
      ],
    );

    const antes = await estadoComercial(client, elegivel.resultado.vendaId);
    const composicao = await comporVendaPdvParaNfce({
      empresaId: 1,
      vendaId: elegivel.resultado.vendaId,
    });

    assert.equal(composicao.modelo, "65");
    assert.equal(composicao.itens.length, 2);
    assert.equal(composicao.itens[0].ncm, "96081000");
    assert.equal(composicao.itens[0].cst, "00");
    assert.equal(composicao.itens[0].aliquotaPis, 0);
    assert.equal(composicao.itens[1].ncm, "49111090");
    assert.equal(composicao.itens[1].cst, null);
    assert.equal(composicao.itens[1].csosn, null);
    assert.equal(composicao.fiscalStatus, "pendente");

    const linhasVenda = await client.query(
      "SELECT id FROM venda_itens WHERE venda_id = $1 ORDER BY id",
      [elegivel.resultado.vendaId],
    );
    assert.deepEqual(
      composicao.itens.map((item) => item.vendaItemId),
      linhasVenda.rows.map((row) => row.id),
    );
    const materiais = await client.query("SELECT codigo, ncm FROM materiais WHERE empresa_id = 1");
    assert.equal(materiais.rows[0].codigo, "MAT-1");
    assert.equal(composicao.itens.some((item) => item.codigo === "MAT-1" || item.ncm === "48025610"), false);

    await client.query(
      "UPDATE itens SET ncm = '11111111', cfop = '6102', cst = '90', nome = 'Caneta alterada' WHERE id = 1",
    );
    const depoisCadastro = await comporVendaPdvParaNfce({
      empresaId: 1,
      vendaId: elegivel.resultado.vendaId,
    });
    assert.equal(depoisCadastro.itens[0].ncm, "96081000");
    assert.equal(depoisCadastro.itens[0].cfop, "5102");
    assert.equal(depoisCadastro.itens[0].cst, "00");
    assert.equal(depoisCadastro.itens[0].descricao, "Caneta");

    const depois = await estadoComercial(client, elegivel.resultado.vendaId);
    assert.deepEqual(depois, antes);
    assert.equal(depois.venda.fiscal_status, "pendente");
    assert.equal(depois.documentos, 0);

    await assert.rejects(
      () => comporVendaPdvParaNfce({ empresaId: 2, vendaId: elegivel.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "VENDA_NAO_ENCONTRADA",
    );

    const servico = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6509-servico",
      itens: [{ produtoId: 3, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "100.00" }],
    }));
    await assert.rejects(
      () => comporVendaPdvParaNfce({ empresaId: 1, vendaId: servico.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "SERVICO_GRAFICO",
    );

    const semNcm = await finalizarVendaPdv(deps, entrada({
      idempotencyKey: "nfce6509-sem-ncm",
      itens: [{ produtoId: 4, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "3.00" }],
    }));
    await client.query("UPDATE itens SET ncm = '96081000' WHERE id = 4");
    await assert.rejects(
      () => comporVendaPdvParaNfce({ empresaId: 1, vendaId: semNcm.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "DADO_FISCAL_AUSENTE"
        && error.message.includes("ncm ausente"),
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

  const oficialDepois = await estadoOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
