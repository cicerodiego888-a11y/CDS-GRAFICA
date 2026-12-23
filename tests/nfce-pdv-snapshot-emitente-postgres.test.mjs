/**
 * CG-NFCE-65-12A — snapshot histórico do emitente e do regime em PostgreSQL isolado.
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
const tempUrlEnv = process.env.NFCE6512A_TEMP_DATABASE_URL || process.env.PDV10_TEMP_DATABASE_URL || null;
const migrationDir = resolve(rootDir, "src/db/migrations");
const colunasSnapshotEmitente = [
  "emitente_bairro_snapshot",
  "emitente_cep_snapshot",
  "emitente_cidade_snapshot",
  "emitente_cnpj_snapshot",
  "emitente_codigo_municipio_ibge_snapshot",
  "emitente_endereco_snapshot",
  "emitente_inscricao_estadual_snapshot",
  "emitente_inscricao_municipal_snapshot",
  "emitente_nome_fantasia_snapshot",
  "emitente_numero_snapshot",
  "emitente_razao_social_snapshot",
  "emitente_uf_snapshot",
  "regime_tributario_snapshot",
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
      reason: "Sem NFCE6512A_TEMP_DATABASE_URL, PDV10_TEMP_DATABASE_URL, INSTALACAO02_ADMIN_URL ou credencial local CREATEDB.",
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
    const databaseName = `cds_nfce6512a_${randomBytes(6).toString("hex")}`;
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

async function estadoOficial() {
  if (!officialUrl) return null;
  assert.equal(nomeBanco(officialUrl), "cds_Grafica");
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const db = await client.query("SELECT current_database() AS n");
    assert.equal(db.rows[0].n, "cds_Grafica");
    const journal = await client.query(
      "SELECT migration_name FROM cds_schema_migrations ORDER BY migration_name",
    );
    const colunas = await client.query(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'vendas'
         AND column_name = ANY($1::text[])
       ORDER BY column_name`,
      [colunasSnapshotEmitente],
    );
    const colunasF12 = await client.query(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND ((table_name = 'empresas' AND column_name = 'f12_erp_ativo')
           OR (table_name = 'pdv_terminais' AND column_name = 'f12_ativo')
           OR (table_name = 'itens' AND column_name = 'fiscal_para_pdv')
           OR (table_name = 'venda_itens' AND column_name = 'fiscal_para_pdv_snapshot'))
       ORDER BY table_name, column_name`,
    );
    const vendas = await client.query("SELECT count(*)::int AS n FROM vendas");
    await client.query("ROLLBACK");
    return {
      database: db.rows[0].n,
      migrations: journal.rows.map((row) => row.migration_name),
      colunas: colunas.rows.map((row) => row.column_name),
      colunasF12: colunasF12.rows.map((row) => `${row.table_name}.${row.column_name}`),
      vendas: vendas.rows[0].n,
    };
  } finally {
    await client.end();
  }
}

async function seedBase(client) {
  await client.query(`
    INSERT INTO empresas (
      razao_social, nome_fantasia, cnpj, inscricao_estadual, inscricao_municipal,
      regime_tributario, cep, endereco, numero, bairro, cidade, uf, codigo_municipio_ibge
    ) VALUES
      (
        'Grafica Um LTDA', 'Grafica Um', '11222333000181', '111', NULL,
        'lucro_real', '01001000', 'Rua Um', '10', NULL, 'Sao Paulo', 'SP', '3550308'
      ),
      (
        'Grafica Dois LTDA', 'Grafica Dois', '99888777000166', '222', 'IM-2',
        'mei', '20000000', 'Rua Dois', '20', 'Bairro Dois', 'Rio de Janeiro', 'RJ', '3304557'
      )
  `);
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES
      (1, 'Operador 1', 'op1-6512a@local.test', 'hash', 'operador', true),
      (2, 'Operador 2', 'op2-6512a@local.test', 'hash', 'operador', true)
  `);
  await client.query(`
    INSERT INTO clientes (empresa_id, nome, eh_consumidor_padrao)
    VALUES (1, 'Consumidor 1', true), (2, 'Consumidor 2', true)
  `);
  await client.query(`
    INSERT INTO itens (
      empresa_id, codigo, nome, produto_revenda, tipo,
      unidade_comercial, preco_venda, ativo, permite_venda_direta, saldo_estoque,
      ncm, cfop, natureza_fiscal
    ) VALUES
      (1, 'PAP-1', 'Caneta', true, 'produto', 'un', 2.50, true, true, 99, '96081000', '5102', 'mercadoria'),
      (2, 'PAP-2', 'Caderno', true, 'produto', 'un', 5.00, true, true, 99, '48201000', '5102', 'mercadoria')
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES (1, 'T1', 'Terminal 1', true), (2, 'T2', 'Terminal 2', true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura)
    VALUES (1, 1, 1, 'aberta', 0), (2, 2, 2, 'aberta', 0)
  `);
  // CG-PRODUTO-01 — o item 1 recebe saldo exclusivo no livro fiscal para que
  // a baixa PDV consuma o estoque fiscal (fiscalParaPdvSnapshot=true); o item
  // 2 (empresa 2) permanece no livro gerencial.
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES (1, 'produto_acabado', 'fiscal', 1, 40.0000, 0, 'explicita', 0)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (2, 'produto_comercial', 2, 40.0000, 0, 0)
  `);
}

async function inserirVendaHistorica(client) {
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
      'Consumidor 1', 5, 0, 0,
      5, 5, 0, 'nfce6512a-antiga',
      'nao_emitido', false
    ) RETURNING id
  `);
  await client.query(
    `INSERT INTO venda_itens (
      venda_id, item_id, codigo_snapshot, descricao_snapshot, quantidade_snapshot,
      unidade_comercial_snapshot, preco_unitario_snapshot, desconto_snapshot, total_snapshot,
      detalhe_calculo_snapshot, ncm_snapshot, cfop_snapshot, natureza_fiscal_snapshot
    ) VALUES (
      $1, 1, 'PAP-1', 'Caneta', 2,
      'un', 2.50, 0, 5,
      '{"modalidade":"unidade","observacao":"pdv:produto_comercial"}'::jsonb,
      '96081000', '5102', 'mercadoria'
    )`,
    [venda.rows[0].id],
  );
  return venda.rows[0].id;
}

async function snapshotEmitente(client, vendaId) {
  const result = await client.query(
    `SELECT empresa_id,
            emitente_razao_social_snapshot, emitente_nome_fantasia_snapshot,
            emitente_cnpj_snapshot, emitente_inscricao_estadual_snapshot,
            emitente_inscricao_municipal_snapshot, emitente_cep_snapshot,
            emitente_endereco_snapshot, emitente_numero_snapshot,
            emitente_bairro_snapshot, emitente_cidade_snapshot, emitente_uf_snapshot,
            emitente_codigo_municipio_ibge_snapshot, regime_tributario_snapshot
     FROM vendas WHERE id = $1`,
    [vendaId],
  );
  return result.rows[0];
}

test("CG-NFCE-65-12A PostgreSQL isolado: snapshot histórico do emitente e do regime", async (t) => {
  const oficialAntes = await estadoOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.database, "cds_Grafica");
    assert.equal(oficialAntes.migrations.includes("0026_f12_persistencia_independente.sql"), false);
    assert.equal(oficialAntes.migrations.includes("0027_cg_f12_06_item_elegibilidade_fiscal.sql"), false);
    assert.deepEqual(oficialAntes.colunasF12, []);
  }

  const migrations = listarMigrations();
  assert.ok(migrations.includes("0023_snapshot_emitente_venda.sql"));
  assert.ok(migrations.includes("0024_pagamento_recebido_troco_ordem.sql"));
  assert.ok(migrations.includes("0022_snapshot_tributario_venda_itens.sql"));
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

    const anteriores = migrations.filter((nome) => nome < "0023_snapshot_emitente_venda.sql");
    await aplicarMigrations(client, anteriores);

    const complemento = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'empresas' AND column_name = 'complemento'`,
    );
    assert.equal(complemento.rows.length, 0);

    await seedBase(client);
    const vendaAntigaId = await inserirVendaHistorica(client);
    await aplicarMigrations(client, ["0023_snapshot_emitente_venda.sql"]);
    await aplicarMigrations(client, ["0024_pagamento_recebido_troco_ordem.sql"]);
    await aplicarMigrations(
      client,
      migrations.filter((nome) => nome >= "0025_cg_estoque_10_requisicoes_reposicao.sql"),
    );
    const antiga = await snapshotEmitente(client, vendaAntigaId);
    assert.equal(antiga.empresa_id, 1);
    for (const coluna of colunasSnapshotEmitente) {
      assert.equal(antiga[coluna], null);
    }

    const colunas = await client.query(
      `SELECT column_name, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'vendas'
         AND column_name = ANY($1::text[])
       ORDER BY column_name`,
      [colunasSnapshotEmitente],
    );
    assert.deepEqual(colunas.rows.map((row) => row.column_name), colunasSnapshotEmitente);
    for (const coluna of colunas.rows) {
      assert.equal(coluna.is_nullable, "YES");
      assert.equal(coluna.column_default, null);
    }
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
    await client.query("UPDATE pdv_terminais SET f12_ativo = false");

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

    await assert.rejects(
      () => prepararVendaPdvParaNfce({ empresaId: 1, vendaId: vendaAntigaId }),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "TRATAMENTO_FISCAL_NAO_CONFIGURADO",
    );

    const saldoAntes = await client.query(
      "SELECT saldo::text AS saldo FROM estoque_saldos WHERE item_id = 1 AND contexto = 'fiscal'",
    );
    const vendaNova = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6512a-nova" }));
    assert.equal(vendaNova.idempotente, false);
    assert.equal(vendaNova.resultado.fiscalStatus, "nao_emitido");

    const nova = await snapshotEmitente(client, vendaNova.resultado.vendaId);
    assert.deepEqual(nova, {
      empresa_id: 1,
      emitente_razao_social_snapshot: "Grafica Um LTDA",
      emitente_nome_fantasia_snapshot: "Grafica Um",
      emitente_cnpj_snapshot: "11222333000181",
      emitente_inscricao_estadual_snapshot: "111",
      emitente_inscricao_municipal_snapshot: null,
      emitente_cep_snapshot: "01001000",
      emitente_endereco_snapshot: "Rua Um",
      emitente_numero_snapshot: "10",
      emitente_bairro_snapshot: null,
      emitente_cidade_snapshot: "Sao Paulo",
      emitente_uf_snapshot: "SP",
      emitente_codigo_municipio_ibge_snapshot: "3550308",
      regime_tributario_snapshot: "lucro_real",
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
      "SELECT saldo::text AS saldo FROM estoque_saldos WHERE item_id = 1 AND contexto = 'fiscal'",
    );
    assert.equal(pagamentos.rows[0].n, 1);
    assert.equal(caixa.rows[0].n, 1);
    assert.equal(saldoAntes.rows[0].saldo, "40.0000");
    assert.equal(saldoDepois.rows[0].saldo, "38.0000");

    await client.query(`
      UPDATE empresas
      SET razao_social = 'Grafica Um Alterada',
          nome_fantasia = 'Nome Novo',
          cnpj = '00000000000191',
          inscricao_estadual = '999',
          inscricao_municipal = 'IM-NOVA',
          regime_tributario = 'simples_nacional',
          cep = '99999999',
          endereco = 'Rua Nova',
          numero = '99',
          bairro = 'Novo',
          cidade = 'Curitiba',
          uf = 'PR',
          codigo_municipio_ibge = '4106902'
      WHERE id = 1
    `);
    assert.deepEqual(await snapshotEmitente(client, vendaNova.resultado.vendaId), nova);

    const preparadaNova = await prepararVendaPdvParaNfce({
      empresaId: 1,
      vendaId: vendaNova.resultado.vendaId,
    });
    assert.equal(preparadaNova.emitente.razaoSocial, "Grafica Um LTDA");
    assert.equal(preparadaNova.emitente.cnpj, "11222333000181");
    assert.equal(preparadaNova.emitente.regimeTributario, "lucro_real");
    assert.equal(preparadaNova.emitente.inscricaoMunicipal, null);
    assert.equal(preparadaNova.emitente.bairro, null);
    assert.notEqual(preparadaNova.emitente.regimeTributario, "simples_nacional");

    const repetida = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6512a-nova" }));
    assert.equal(repetida.idempotente, true);
    assert.equal(repetida.resultado.vendaId, vendaNova.resultado.vendaId);
    assert.deepEqual(await snapshotEmitente(client, vendaNova.resultado.vendaId), nova);

    await client.query(`UPDATE empresas SET regime_tributario = NULL WHERE id = 1`);
    const vendaSemRegime = await finalizarVendaPdv(deps, entrada({ idempotencyKey: "nfce6512a-sem-regime" }));
    const semRegime = await snapshotEmitente(client, vendaSemRegime.resultado.vendaId);
    assert.equal(semRegime.regime_tributario_snapshot, null);
    assert.notEqual(semRegime.regime_tributario_snapshot, "simples_nacional");
    assert.equal(semRegime.emitente_razao_social_snapshot, "Grafica Um Alterada");

    await client.query(`UPDATE empresas SET regime_tributario = 'regime_inventado' WHERE id = 1`);
    const vendaRegimeInvalido = await finalizarVendaPdv(
      deps,
      entrada({ idempotencyKey: "nfce6512a-regime-invalido" }),
    );
    const regimeInvalido = await snapshotEmitente(client, vendaRegimeInvalido.resultado.vendaId);
    assert.equal(regimeInvalido.regime_tributario_snapshot, null);

    const vendaEmpresa2 = await finalizarVendaPdv(deps, {
      empresaId: 2,
      operadorId: 2,
      terminalId: 2,
      caixaSessaoId: 2,
      itens: [{ produtoId: 2, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "5.00" }],
      idempotencyKey: "nfce6512a-empresa-2",
    });
    const outra = await snapshotEmitente(client, vendaEmpresa2.resultado.vendaId);
    assert.equal(outra.empresa_id, 2);
    assert.equal(outra.emitente_razao_social_snapshot, "Grafica Dois LTDA");
    assert.equal(outra.emitente_cnpj_snapshot, "99888777000166");
    assert.equal(outra.regime_tributario_snapshot, "mei");
    assert.notEqual(outra.emitente_cnpj_snapshot, nova.emitente_cnpj_snapshot);

    const vendasAntesFalha = await client.query("SELECT count(*)::int AS n FROM vendas");
    await assert.rejects(
      () => finalizarVendaPdv(deps, entrada({
        idempotencyKey: "nfce6512a-falha",
        itens: [{ produtoId: 1, quantidade: "1000" }],
        pagamentos: [{ formaPagamento: "PIX", valor: "2500.00" }],
      })),
    );
    const vendasDepoisFalha = await client.query("SELECT count(*)::int AS n FROM vendas");
    assert.equal(vendasDepoisFalha.rows[0].n, vendasAntesFalha.rows[0].n);
    const parcial = await client.query(
      "SELECT count(*)::int AS n FROM vendas WHERE chave_importacao LIKE '%nfce6512a-falha%'",
    );
    assert.equal(parcial.rows[0].n, 0);

    const documentos = await client.query("SELECT count(*)::int AS n FROM documentos_fiscais");
    assert.equal(documentos.rows[0].n, 0);

    const leitor = readFileSync(resolve(rootDir, "src/lib/nfce-venda-snapshot.ts"), "utf8");
    const leitorPdv = leitor.slice(leitor.indexOf("async function lerSnapshotFiscalVendaPdv"));
    assert.doesNotMatch(leitorPdv, /\.(?:from|innerJoin|leftJoin)\(empresas\b/);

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
    assert.equal(oficialDepois.database, oficialAntes.database);
    assert.deepEqual(oficialDepois.migrations, oficialAntes.migrations);
    assert.deepEqual(oficialDepois.colunas, oficialAntes.colunas);
    assert.deepEqual(oficialDepois.colunasF12, oficialAntes.colunasF12);
    assert.equal(oficialDepois.vendas, oficialAntes.vendas);
    assert.equal(oficialDepois.migrations.includes("0026_f12_persistencia_independente.sql"), false);
    assert.equal(oficialDepois.migrations.includes("0027_cg_f12_06_item_elegibilidade_fiscal.sql"), false);
  }
});
