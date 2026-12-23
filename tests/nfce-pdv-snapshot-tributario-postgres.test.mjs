/**
 * CG-NFCE-65-04 — snapshot tributário histórico do PDV em PostgreSQL isolado.
 * Nunca escreve no banco oficial cds_Grafica.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

const officialUrl = process.env.DATABASE_URL || null;
const tempUrlEnv = process.env.NFCE6504_TEMP_DATABASE_URL || process.env.PDV10_TEMP_DATABASE_URL || null;
const migrationDir = resolve(rootDir, "src/db/migrations");
const colunasSnapshotTributario = [
  "aliquota_cofins_snapshot",
  "aliquota_icms_snapshot",
  "aliquota_pis_snapshot",
  "c_class_trib_snapshot",
  "cest_snapshot",
  "csosn_snapshot",
  "cst_ibs_cbs_snapshot",
  "cst_snapshot",
  "origem_mercadoria_snapshot",
];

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
      reason: "Sem NFCE6504_TEMP_DATABASE_URL, PDV10_TEMP_DATABASE_URL, INSTALACAO02_ADMIN_URL ou credencial local CREATEDB.",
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
    const databaseName = `cds_nfce6504_${randomBytes(6).toString("hex")}`;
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

function listarMigrations() {
  return readdirSync(migrationDir)
    .filter((nome) => nome.endsWith(".sql"))
    .sort();
}

async function aplicarMigrations(client, nomes) {
  for (const nome of nomes) {
    const sql = readFileSync(resolve(migrationDir, nome), "utf8");
    await client.query(sql);
  }
}

async function journalOficial() {
  if (!officialUrl) return null;
  assert.equal(nomeBanco(officialUrl), "cds_Grafica");
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const db = await client.query("SELECT current_database() AS n");
    assert.equal(db.rows[0].n, "cds_Grafica");
    assert.equal(db.rows[0].n, nomeBanco(officialUrl));
    const journal = await client.query(
      "SELECT migration_name FROM cds_schema_migrations ORDER BY migration_name",
    );
    const colunas = await client.query(
      `SELECT column_name, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'venda_itens'
         AND column_name = ANY($1::text[])
       ORDER BY column_name`,
      [colunasSnapshotTributario],
    );
    await client.query("ROLLBACK");
    return {
      database: db.rows[0].n,
      migrations: journal.rows.map((row) => row.migration_name),
      colunas: colunas.rows,
    };
  } finally {
    await client.end();
  }
}

function assertEstadoOficialPos0022(estado) {
  assert.equal(estado.database, "cds_Grafica");
  assert.equal(estado.migrations.includes("0022_snapshot_tributario_venda_itens.sql"), true);
  assert.deepEqual(
    estado.colunas.map((coluna) => coluna.column_name),
    colunasSnapshotTributario,
  );
  for (const coluna of estado.colunas) {
    assert.equal(coluna.is_nullable, "YES");
    assert.equal(coluna.column_default, null);
  }
}

async function inserirVendaAntiga(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('NFCE 65-04 Antiga')`);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'antiga6504@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor antigo', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta,
      ncm, cfop, natureza_fiscal, cst, csosn, origem_mercadoria, cest,
      aliquota_icms, aliquota_pis, aliquota_cofins, cst_ibs_cbs, c_class_trib
    ) VALUES (
      1, 'OLD-1', 'Item antigo', true, 'produto',
      'un', 2.50, true, true,
      '96081000', '5102', 'mercadoria', '00', '102', '0', '1234567',
      18.00, 1.65, 7.60, '000', '000001'
    )
  `);
  const venda = await client.query(`
    INSERT INTO vendas (
      empresa_id, pedido_id, numero, cliente_id, usuario_id, origem, status,
      pedido_numero_snapshot, pedido_origem_snapshot, pedido_status_snapshot,
      cliente_nome_snapshot, subtotal_snapshot, desconto_snapshot, acrescimo_snapshot,
      total_snapshot, total_pago_snapshot, saldo_pendente_snapshot, chave_importacao,
      fiscal_status, emitir_fiscal
    ) VALUES (
      1, NULL, 1, 1, 1, 'pdv', 'confirmada',
      0, 'pdv', 'n/a',
      'Consumidor antigo', 5, 0, 0,
      5, 5, 0, 'nfce6504-antiga',
      'nao_emitido', false
    ) RETURNING id
  `);
  await client.query(
    `INSERT INTO venda_itens (
      venda_id, item_id, codigo_snapshot, descricao_snapshot, quantidade_snapshot,
      unidade_comercial_snapshot, preco_unitario_snapshot, desconto_snapshot, total_snapshot,
      detalhe_calculo_snapshot, ncm_snapshot, cfop_snapshot, natureza_fiscal_snapshot
    ) VALUES (
      $1, 1, 'OLD-1', 'Item antigo', 2,
      'un', 2.50, 0, 5,
      '{"modalidade":"unidade","observacao":"pdv:produto_comercial"}'::jsonb,
      '96081000', '5102', 'mercadoria'
    )`,
    [venda.rows[0].id],
  );
  return venda.rows[0].id;
}

async function seedPdv(client) {
  await client.query(`INSERT INTO empresas (razao_social) VALUES ('Outra Empresa')`);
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
      (1, 'NUL-1', 'Sem tributo', true, 'produto', 'un', 4.00, true, true, 20,
       '96081000', '5102', 'mercadoria', NULL, NULL, NULL, NULL,
       NULL, NULL, NULL, NULL, NULL),
      (2, 'OUT-1', 'Outra empresa', true, 'produto', 'un', 9.00, true, true, 10,
       '11111111', '6102', 'mercadoria', '90', '900', '1', '7654321',
       12.00, 0.65, 3.00, '200', '200001')
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES (1, 'T1', 'Terminal 1', true)
  `);
  // CG-PRODUTO-01 — itens.fiscal_para_pdv não é mais lido. O item 2 recebe
  // saldo exclusivo no livro fiscal para que a baixa PDV o consuma do estoque
  // fiscal (fiscalParaPdvSnapshot=true); o item 3 permanece gerencial.
  await client.query("UPDATE pdv_terminais SET f12_ativo = false");
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES (1, 'produto_acabado', 'fiscal', 2, 40.0000, 0, 'explicita', 0)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 3, 20.0000, 0, 0)
  `);
}

async function snapshotItem(client, vendaId) {
  const result = await client.query(
    `SELECT cst_snapshot, csosn_snapshot, origem_mercadoria_snapshot, cest_snapshot,
            aliquota_icms_snapshot::text AS aliquota_icms_snapshot,
            aliquota_pis_snapshot::text AS aliquota_pis_snapshot,
            aliquota_cofins_snapshot::text AS aliquota_cofins_snapshot,
            cst_ibs_cbs_snapshot, c_class_trib_snapshot,
            ncm_snapshot, cfop_snapshot
     FROM venda_itens WHERE venda_id = $1 ORDER BY id`,
    [vendaId],
  );
  return result.rows;
}

test("CG-NFCE-65-04 PostgreSQL isolado: snapshot tributário histórico do PDV", async (t) => {
  const oficialAntes = await journalOficial();
  if (oficialAntes) assertEstadoOficialPos0022(oficialAntes);
  const migrations = listarMigrations();
  assert.ok(migrations.includes("0022_snapshot_tributario_venda_itens.sql"));
  assert.ok(migrations.includes("0021_parametros_tributarios_rtc.sql"));
  assert.ok(migrations.includes("0023_snapshot_emitente_venda.sql"));
  assert.ok(migrations.includes("0024_pagamento_recebido_troco_ordem.sql"));
  assert.ok(migrations.includes("0025_cg_estoque_10_requisicoes_reposicao.sql"));
  assert.ok(migrations.includes("0026_f12_persistencia_independente.sql"));
  assert.ok(migrations.includes("0027_cg_f12_06_item_elegibilidade_fiscal.sql"));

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
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, databaseName);
    assertNaoOficial(identidade.rows[0].name);

    const anteriores = migrations.filter((nome) => nome < "0022_snapshot_tributario_venda_itens.sql");
    await aplicarMigrations(client, anteriores);
    const vendaAntigaId = await inserirVendaAntiga(client);
    await aplicarMigrations(client, ["0022_snapshot_tributario_venda_itens.sql"]);
    await aplicarMigrations(client, ["0023_snapshot_emitente_venda.sql"]);
    await aplicarMigrations(client, ["0024_pagamento_recebido_troco_ordem.sql"]);
    await aplicarMigrations(
      client,
      migrations.filter((nome) => nome >= "0025_cg_estoque_10_requisicoes_reposicao.sql"),
    );
    const colunasElegibilidade = await client.query(
      `SELECT table_name, column_name, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND ((table_name = 'itens' AND column_name = 'fiscal_para_pdv')
           OR (table_name = 'venda_itens' AND column_name = 'fiscal_para_pdv_snapshot'))
       ORDER BY table_name, column_name`,
    );
    assert.deepEqual(colunasElegibilidade.rows, [
      {
        table_name: "itens",
        column_name: "fiscal_para_pdv",
        is_nullable: "YES",
        column_default: null,
      },
      {
        table_name: "venda_itens",
        column_name: "fiscal_para_pdv_snapshot",
        is_nullable: "YES",
        column_default: null,
      },
    ]);

    const antiga = await snapshotItem(client, vendaAntigaId);
    assert.equal(antiga.length, 1);
    assert.deepEqual(antiga[0], {
      cst_snapshot: null,
      csosn_snapshot: null,
      origem_mercadoria_snapshot: null,
      cest_snapshot: null,
      aliquota_icms_snapshot: null,
      aliquota_pis_snapshot: null,
      aliquota_cofins_snapshot: null,
      cst_ibs_cbs_snapshot: null,
      c_class_trib_snapshot: null,
      ncm_snapshot: "96081000",
      cfop_snapshot: "5102",
    });
    const classificacaoHistorica = await client.query(
      `SELECT i.fiscal_para_pdv, vi.fiscal_para_pdv_snapshot
       FROM itens i
       JOIN venda_itens vi ON vi.item_id = i.id
       WHERE vi.venda_id = $1`,
      [vendaAntigaId],
    );
    assert.deepEqual(classificacaoHistorica.rows, [{
      fiscal_para_pdv: null,
      fiscal_para_pdv_snapshot: null,
    }]);

    await seedPdv(client);
    process.env.DATABASE_URL = connectionString;

    const { finalizarVendaPdv } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { prepararVendaPdvParaNfce, NfceVendaSnapshotError } = await import(
      "../src/lib/nfce-venda-snapshot.ts"
    );
    const dbmod = await import("../src/db/index.ts");
    const { readFile } = await import("node:fs/promises");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const entrada = (extra) => ({
      empresaId: 1,
      operadorId: 1,
      terminalId: 1,
      caixaSessaoId: 1,
      itens: [{ produtoId: 2, quantidade: "2" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "5.00" }],
      ...extra,
    });

    const snapshotHistorico = await client.query(
      "SELECT ncm_snapshot, fiscal_para_pdv_snapshot FROM venda_itens WHERE venda_id = $1",
      [vendaAntigaId],
    );
    assert.equal(snapshotHistorico.rows[0].ncm_snapshot, "96081000");
    assert.equal(snapshotHistorico.rows[0].fiscal_para_pdv_snapshot, null);
    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: vendaAntigaId }),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "TRATAMENTO_FISCAL_NAO_CONFIGURADO",
    );

    const saldoAntes = await client.query(
      "SELECT saldo::text AS saldo FROM estoque_saldos WHERE item_id = 2 AND contexto = 'fiscal'",
    );
    const vendaNova = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6504-nova" }));
    assert.equal(vendaNova.idempotente, false);
    assert.equal(vendaNova.resultado.fiscalStatus, "nao_emitido");

    const gravada = await client.query(
      "SELECT status, fiscal_status, origem, pedido_id FROM vendas WHERE id = $1",
      [vendaNova.resultado.vendaId],
    );
    assert.equal(gravada.rows[0].status, "confirmada");
    assert.equal(gravada.rows[0].fiscal_status, "nao_emitido");
    assert.equal(gravada.rows[0].origem, "pdv");
    assert.equal(gravada.rows[0].pedido_id, null);

    const nova = await snapshotItem(client, vendaNova.resultado.vendaId);
    assert.deepEqual(nova[0], {
      cst_snapshot: "00",
      csosn_snapshot: "102",
      origem_mercadoria_snapshot: "0",
      cest_snapshot: "1234567",
      aliquota_icms_snapshot: "18.00",
      aliquota_pis_snapshot: "0.00",
      aliquota_cofins_snapshot: "7.60",
      cst_ibs_cbs_snapshot: "000",
      c_class_trib_snapshot: "000001",
      ncm_snapshot: "96081000",
      cfop_snapshot: "5102",
    });

    const pagamentos = await client.query(
      "SELECT count(*)::int AS n FROM pagamentos_recebimentos WHERE venda_id = $1",
      [vendaNova.resultado.vendaId],
    );
    const caixa = await client.query(
      "SELECT count(*)::int AS n FROM movimentos_caixa WHERE venda_id = $1",
      [vendaNova.resultado.vendaId],
    );
    const saldoDepois = await client.query(
      "SELECT saldo::text AS saldo FROM estoque_saldos WHERE item_id = 2 AND contexto = 'fiscal'",
    );
    assert.equal(pagamentos.rows[0].n, 1);
    assert.equal(caixa.rows[0].n, 1);
    assert.equal(saldoAntes.rows[0].saldo, "40.0000");
    assert.equal(saldoDepois.rows[0].saldo, "38.0000");

    const repetida = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6504-nova" }));
    assert.equal(repetida.idempotente, true);
    assert.equal(repetida.resultado.vendaId, vendaNova.resultado.vendaId);
    const pagamentosDepois = await client.query(
      "SELECT count(*)::int AS n FROM pagamentos_recebimentos WHERE venda_id = $1",
      [vendaNova.resultado.vendaId],
    );
    const caixaDepois = await client.query(
      "SELECT count(*)::int AS n FROM movimentos_caixa WHERE venda_id = $1",
      [vendaNova.resultado.vendaId],
    );
    const saldoIdempotente = await client.query(
      "SELECT saldo::text AS saldo FROM estoque_saldos WHERE item_id = 2 AND contexto = 'fiscal'",
    );
    assert.equal(pagamentosDepois.rows[0].n, 1);
    assert.equal(caixaDepois.rows[0].n, 1);
    assert.equal(saldoIdempotente.rows[0].saldo, "38.0000");
    assert.deepEqual(await snapshotItem(client, vendaNova.resultado.vendaId), nova);

    await client.query(`
      UPDATE itens
      SET cst = '90', csosn = '900', origem_mercadoria = '1', cest = '7654321',
          aliquota_icms = 12.00, aliquota_pis = 0.65, aliquota_cofins = 3.00,
          cst_ibs_cbs = '200', c_class_trib = '200001', ncm = '11111111'
      WHERE id = 2 AND empresa_id = 1
    `);
    assert.deepEqual(await snapshotItem(client, vendaNova.resultado.vendaId), nova);

    const preparadaNova = await prepararVendaPdvParaNfce({
      empresaId: 1,
      vendaId: vendaNova.resultado.vendaId,
    });
    assert.equal(preparadaNova.itens[0].cst, "00");
    assert.equal(preparadaNova.itens[0].csosn, "102");
    assert.equal(preparadaNova.itens[0].aliquotaPis, 0);
    assert.equal(preparadaNova.itens[0].ncm, "96081000");
    assert.equal(preparadaNova.fiscalStatus, "nao_emitido");

    const vendaNula = await finalizarVendaPdv(
      deps,
      entrada({
        idempotencyKey: "nfce6504-nula",
        itens: [{ produtoId: 3, quantidade: "1" }],
        pagamentos: [{ formaPagamento: "PIX", valor: "4.00" }],
      }),
    );
    const nula = await snapshotItem(client, vendaNula.resultado.vendaId);
    assert.equal(nula[0].cst_snapshot, null);
    assert.equal(nula[0].csosn_snapshot, null);
    assert.equal(nula[0].origem_mercadoria_snapshot, null);
    assert.equal(nula[0].cest_snapshot, null);
    assert.equal(nula[0].aliquota_icms_snapshot, null);
    assert.equal(nula[0].aliquota_pis_snapshot, null);
    assert.equal(nula[0].aliquota_cofins_snapshot, null);
    assert.equal(nula[0].cst_ibs_cbs_snapshot, null);
    assert.equal(nula[0].c_class_trib_snapshot, null);

    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 2, vendaId: vendaNova.resultado.vendaId }),
      (error) => error instanceof NfceVendaSnapshotError && error.codigo === "VENDA_NAO_ENCONTRADA",
    );

    const outraEmpresa = await client.query(
      "SELECT cst, empresa_id FROM itens WHERE codigo = 'OUT-1'",
    );
    assert.equal(outraEmpresa.rows[0].empresa_id, 2);
    assert.equal(outraEmpresa.rows[0].cst, "90");
    assert.notEqual(nova[0].cst_snapshot, outraEmpresa.rows[0].cst);

    const importacao = await readFile(resolve(rootDir, "src/lib/vendas/core.ts"), "utf8");
    assert.doesNotMatch(importacao, /cstSnapshot|csosnSnapshot|aliquotaIcmsSnapshot|cClassTribSnapshot/);

    const leitor = await readFile(resolve(rootDir, "src/lib/nfce-venda-snapshot.ts"), "utf8");
    const leitorPdv = leitor.slice(leitor.indexOf("async function lerSnapshotFiscalVendaPdv"));
    assert.doesNotMatch(leitorPdv, /\.(?:from|innerJoin|leftJoin)\(itens\b/);
    assert.match(leitorPdv, /cstSnapshot: vendaItens\.cstSnapshot/);

    const documentos = await client.query("SELECT count(*)::int AS n FROM documentos_fiscais");
    assert.equal(documentos.rows[0].n, 0);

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

  const oficialDepois = await journalOficial();
  if (oficialAntes && oficialDepois) {
    assert.equal(oficialDepois.database, oficialAntes.database);
    assert.deepEqual(oficialDepois.migrations, oficialAntes.migrations);
    assert.deepEqual(oficialDepois.colunas, oficialAntes.colunas);
    assertEstadoOficialPos0022(oficialDepois);
  }
});
