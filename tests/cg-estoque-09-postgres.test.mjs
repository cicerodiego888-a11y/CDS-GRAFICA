/**
 * CG-ESTOQUE-09 — baixa física por origem no PDV com F12 OFF.
 * Usa PostgreSQL descartável. Não escreve no banco oficial cds_Grafica.
 * Não chama a SEFAZ.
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
    const databaseName = `cds_cgest09_${randomBytes(6).toString("hex")}`;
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
    const movimentosFiscal = await client.query("select count(*)::int as n from estoque_movimentos");
    const movimentosGerencial = await client.query(
      "select count(*)::int as n from estoque_gerencial_movimentos",
    );
    const documentos = await client.query("select count(*)::int as n from documentos_fiscais");
    return {
      banco: db.rows[0].n,
      vendas: vendas.rows[0].n,
      fiscal: fiscal.rows[0],
      gerencial: gerencial.rows[0],
      movimentosFiscal: movimentosFiscal.rows[0].n,
      movimentosGerencial: movimentosGerencial.rows[0].n,
      documentos: documentos.rows[0].n,
    };
  } finally {
    await client.end();
  }
}

async function seed(client) {
  await client.query(
    `INSERT INTO empresas (razao_social) VALUES ('CG-ESTOQUE-09 Lab'), ('Outra empresa')`,
  );
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'cgest09@local.test', 'hash', 'operador', true)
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
      (1, 'FIS-1', 'Somente fiscal', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'GER-1', 'Somente gerencial', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'AMB-1', 'Dois livros', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'SEM-1', 'Sem saldo', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'RFI-1', 'Reserva fiscal', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'RGE-1', 'Reserva gerencial', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'CON-1', 'Concorrencia fiscal', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'IDE-1', 'Idempotencia fiscal', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'RB1-1', 'Rollback primeiro', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'RB2-1', 'Rollback segundo', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'GRF-1', 'Grafico fiscal', false, 'produto_grafico', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'SRV-1', 'Servico grafico', false, 'servico', 'serv', 10.00, true, true, 0, NULL, NULL, 'servico'),
      (1, 'DUP-1', 'Linhas repetidas', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'LEG-1', 'Fontes paralelas', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'ON-1', 'F12 ligado', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria')
  `);
  await client.query("UPDATE itens SET fiscal_para_pdv = false");
  await client.query("UPDATE itens SET fiscal_para_pdv = true WHERE id IN (1, 3, 12, 15)");
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES
      (1, 'T1', 'Terminal 1', true),
      (1, 'T2', 'Terminal 2', true),
      (2, 'T3', 'Terminal de outra empresa', true)
  `);
  await client.query("UPDATE pdv_terminais SET f12_ativo = false");
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura, f12_ativo)
    VALUES (1, 1, 1, 'aberta', 0, false), (1, 2, 1, 'aberta', 0, false)
  `);

  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES
      (1, 'produto_acabado', 'fiscal', 1, 10.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 3, 4.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 5, 5.0000, 3.0000, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 7, 3.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 8, 10.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 9, 6.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 11, 7.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 13, 5.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 15, 8.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'gerencial', 14, 50.0000, 0, 'explicita', 1)
  `);

  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 2, 8.0000, 0, 1),
      (1, 'produto_comercial', 3, 6.0000, 0, 1),
      (1, 'produto_comercial', 6, 5.0000, 3.0000, 1),
      (1, 'produto_comercial', 10, 6.0000, 0, 1),
      (1, 'produto_comercial', 15, 9.0000, 0, 1)
  `);

  await client.query(`
    INSERT INTO movimentacoes_estoque (empresa_id, item_id, tipo, quantidade, saldo_apos)
    VALUES (1, 14, 'entrada', 40, 40)
  `);
}

test("CG-ESTOQUE-09 PostgreSQL isolado: baixa física por origem com F12 OFF", async (t) => {
  const oficialAntes = await snapshotOficial();
  const provisionado = await criarBancoDescartavel();
  if (!provisionado.url) {
    assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${provisionado.reason} Não declarar PASS.`);
  }

  const connectionString = provisionado.url;
  const databaseName = provisionado.nome;
  assertNaoOficial(databaseName);
  const client = new pg.Client({ connectionString });
  let poolEncerrado = false;
  const resultados = [];

  try {
    await aplicarSchema(connectionString);
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, databaseName);
    assertNaoOficial(identidade.rows[0].name);
    await seed(client);

    process.env.DATABASE_URL = connectionString;
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { listarProdutosPdv } = await import("../src/lib/pdv-produtos.ts");
    const { repositorioPdvProdutosDb } = await import("../src/lib/pdv-produtos-db.ts");
    const dbmod = await import("../src/db/index.ts");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };

    const venda = (extra = {}) => {
      const itens = extra.itens ?? [{ produtoId: 1, quantidade: "1" }];
      const quantidadeTotal = itens.reduce((acc, item) => acc + Number(item.quantidade), 0);
      return {
        empresaId: 1,
        operadorId: 1,
        terminalId: 1,
        caixaSessaoId: 1,
        idempotencyKey: `cgest09-${randomBytes(4).toString("hex")}`,
        pagamentos: [{ formaPagamento: "PIX", valor: (quantidadeTotal * 10).toFixed(2) }],
        ...extra,
        itens,
      };
    };

    const fiscal = async (itemId, contexto = "fiscal") => {
      const r = await client.query(
        `SELECT saldo::text AS saldo, saldo_reservado::text AS reservado
         FROM estoque_saldos
         WHERE item_id = $1 AND tipo_estoque = 'produto_acabado' AND contexto = $2`,
        [itemId, contexto],
      );
      return r.rows[0] ?? null;
    };
    const gerencial = async (itemId) => {
      const r = await client.query(
        `SELECT saldo::text AS saldo, saldo_reservado::text AS reservado
         FROM estoque_gerencial_saldos WHERE item_id = $1`,
        [itemId],
      );
      return r.rows[0] ?? null;
    };
    const contar = async (sql, params = []) => {
      const r = await client.query(sql, params);
      return Number(r.rows[0].n);
    };
    const rejeita = async (entrada, codigo) => {
      await assert.rejects(
        () => finalizarVendaPdv(deps, entrada),
        (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === codigo,
      );
    };

    await t.test("1. F12 OFF com saldo somente fiscal", async () => {
      const resultado = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-fiscal", itens: [{ produtoId: 1, quantidade: "3" }] }),
      );
      assert.equal(resultado.resultado.fiscalStatus, "nao_emitido");
      assert.equal(resultado.resultado.baixasEstoque.length, 1);
      assert.equal(resultado.resultado.baixasEstoque[0].livroOrigem, "fiscal");
      assert.equal(resultado.resultado.baixasEstoque[0].quantidade, "3.0000");
      assert.equal((await fiscal(1)).saldo, "7.0000");
      assert.equal(await gerencial(1), null);

      const mov = await client.query(
        `SELECT venda_id, contexto, tipo_movimento, quantidade::text AS quantidade,
                referencia, payload_canonico
         FROM estoque_movimentos WHERE item_id = 1`,
      );
      assert.equal(mov.rows.length, 1);
      assert.equal(mov.rows[0].venda_id, resultado.resultado.vendaId);
      assert.equal(mov.rows[0].contexto, "fiscal");
      assert.equal(mov.rows[0].tipo_movimento, "saida");
      assert.equal(mov.rows[0].quantidade, "3.0000");
      assert.equal(mov.rows[0].referencia, `pdv-venda:${resultado.resultado.vendaId}:origem:fiscal`);
      assert.match(mov.rows[0].payload_canonico, /"livro":"fiscal"/);

      const estado = await client.query(
        `SELECT fiscal_status, emitir_fiscal, f12_ativo_snapshot FROM vendas WHERE id = $1`,
        [resultado.resultado.vendaId],
      );
      assert.equal(estado.rows[0].fiscal_status, "nao_emitido");
      assert.equal(estado.rows[0].emitir_fiscal, false);
      assert.equal(estado.rows[0].f12_ativo_snapshot, false);
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_gerencial_movimentos WHERE item_id = 1"),
        0,
      );
      resultados.push("1 passou");
    });

    await t.test("2. F12 OFF com saldo somente gerencial", async () => {
      const resultado = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-gerencial", itens: [{ produtoId: 2, quantidade: "2" }] }),
      );
      assert.equal(resultado.resultado.fiscalStatus, "nao_emitido");
      assert.equal(resultado.resultado.baixasEstoque[0].livroOrigem, "gerencial");
      assert.equal((await gerencial(2)).saldo, "6.0000");
      assert.equal(await fiscal(2), null);
      const mov = await client.query(
        `SELECT origem_tipo, origem_id, referencia, quantidade::text AS quantidade, tipo_movimento, payload_canonico
         FROM estoque_gerencial_movimentos WHERE item_id = 2`,
      );
      assert.equal(mov.rows.length, 1);
      assert.equal(mov.rows[0].origem_tipo, "pdv_venda");
      assert.equal(mov.rows[0].origem_id, resultado.resultado.vendaId);
      assert.equal(mov.rows[0].referencia, `pdv-venda:${resultado.resultado.vendaId}:origem:gerencial`);
      assert.equal(mov.rows[0].quantidade, "2.0000");
      assert.equal(mov.rows[0].tipo_movimento, "saida");
      assert.match(mov.rows[0].payload_canonico, /"livro":"gerencial"/);
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_movimentos WHERE item_id = 2"),
        0,
      );
      resultados.push("2 passou");
    });

    await t.test("3. F12 OFF prioriza gerencial e completa no fiscal", async () => {
      // CG-F12-POLITICA-01: modo G — gerencial primeiro; a venda de 1 unidade
      // é coberta integralmente pelo livro gerencial sem tocar no fiscal.
      const resultado = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-dual", itens: [{ produtoId: 3, quantidade: "1" }] }),
      );
      assert.equal(resultado.resultado.fiscalStatus, "nao_emitido");
      assert.equal(resultado.resultado.baixasEstoque.length, 1);
      assert.equal(resultado.resultado.baixasEstoque[0].livroOrigem, "gerencial");
      assert.equal(resultado.resultado.baixasEstoque[0].quantidade, "1.0000");
      assert.equal((await fiscal(3)).saldo, "4.0000");
      assert.equal((await gerencial(3)).saldo, "5.0000");
      const mov = await client.query(
        `SELECT origem_id AS venda_id, tipo_movimento, quantidade::text AS quantidade, referencia, payload_canonico
         FROM estoque_gerencial_movimentos WHERE item_id = 3`,
      );
      assert.equal(mov.rows.length, 1);
      assert.equal(mov.rows[0].venda_id, resultado.resultado.vendaId);
      assert.equal(mov.rows[0].tipo_movimento, "saida");
      assert.equal(mov.rows[0].quantidade, "1.0000");
      assert.equal(mov.rows[0].referencia, `pdv-venda:${resultado.resultado.vendaId}:origem:gerencial`);
      assert.match(mov.rows[0].payload_canonico, /"livro":"gerencial"/);
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_movimentos WHERE item_id = 3"),
        0,
      );

      // Complemento fiscal: venda de 7 unidades — 5 gerenciais restantes + 2 fiscais.
      const complemento = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-dual-complemento", itens: [{ produtoId: 3, quantidade: "7" }] }),
      );
      assert.deepEqual(
        complemento.resultado.baixasEstoque
          .map((b) => [b.livroOrigem, b.quantidade])
          .sort(),
        [
          ["fiscal", "2.0000"],
          ["gerencial", "5.0000"],
        ],
      );
      assert.equal((await fiscal(3)).saldo, "2.0000");
      assert.equal((await gerencial(3)).saldo, "0.0000");
      resultados.push("3 passou");
    });

    await t.test("4. F12 OFF sem saldo bloqueia", async () => {
      await rejeita(
        venda({ idempotencyKey: "cgest09-sem-saldo", itens: [{ produtoId: 4, quantidade: "1" }] }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = 'cgest09-sem-saldo'"),
        0,
      );

      await rejeita(
        venda({ idempotencyKey: "cgest09-legado", itens: [{ produtoId: 14, quantidade: "1" }] }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal((await fiscal(14, "gerencial")).saldo, "50.0000");
      const legado = await client.query("SELECT saldo_estoque::text AS s FROM itens WHERE id = 14");
      assert.equal(legado.rows[0].s, "99.0000");
      resultados.push("4 passou");
    });

    await t.test("5. Saldo fiscal reservado", async () => {
      await rejeita(
        venda({ idempotencyKey: "cgest09-res-fiscal-excesso", itens: [{ produtoId: 5, quantidade: "3" }] }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal((await fiscal(5)).saldo, "5.0000");
      assert.equal((await fiscal(5)).reservado, "3.0000");

      const resultado = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-res-fiscal", itens: [{ produtoId: 5, quantidade: "2" }] }),
      );
      assert.equal(resultado.resultado.baixasEstoque[0].livroOrigem, "fiscal");
      assert.equal((await fiscal(5)).saldo, "3.0000");
      assert.equal((await fiscal(5)).reservado, "3.0000");

      await rejeita(
        venda({ idempotencyKey: "cgest09-res-fiscal-depois", itens: [{ produtoId: 5, quantidade: "1" }] }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal((await fiscal(5)).saldo, "3.0000");
      resultados.push("5 passou");
    });

    await t.test("6. Saldo gerencial reservado", async () => {
      await rejeita(
        venda({ idempotencyKey: "cgest09-res-ger-excesso", itens: [{ produtoId: 6, quantidade: "3" }] }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal((await gerencial(6)).saldo, "5.0000");
      assert.equal((await gerencial(6)).reservado, "3.0000");

      const resultado = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-res-ger", itens: [{ produtoId: 6, quantidade: "2" }] }),
      );
      assert.equal(resultado.resultado.baixasEstoque[0].livroOrigem, "gerencial");
      assert.equal((await gerencial(6)).saldo, "3.0000");
      assert.equal((await gerencial(6)).reservado, "3.0000");

      await rejeita(
        venda({ idempotencyKey: "cgest09-res-ger-depois", itens: [{ produtoId: 6, quantidade: "1" }] }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal((await gerencial(6)).saldo, "3.0000");
      resultados.push("6 passou");
    });

    await t.test("7. Concorrência entre dois terminais", async () => {
      const corrida = await Promise.allSettled([
        finalizarVendaPdv(
          deps,
          venda({
            idempotencyKey: "cgest09-conc-a",
            terminalId: 1,
            caixaSessaoId: 1,
            itens: [{ produtoId: 7, quantidade: "2" }],
          }),
        ),
        finalizarVendaPdv(
          deps,
          venda({
            idempotencyKey: "cgest09-conc-b",
            terminalId: 2,
            caixaSessaoId: 2,
            itens: [{ produtoId: 7, quantidade: "2" }],
          }),
        ),
      ]);
      const ok = corrida.filter((r) => r.status === "fulfilled");
      const falhas = corrida.filter((r) => r.status === "rejected");
      assert.equal(ok.length, 1);
      assert.equal(falhas.length, 1);
      assert.equal(falhas[0].reason.codigo, "SALDO_INSUFICIENTE");
      assert.equal((await fiscal(7)).saldo, "1.0000");
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM estoque_movimentos WHERE item_id = 7 AND tipo_movimento = 'saida'",
        ),
        1,
      );
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM vendas WHERE idempotency_key IN ('cgest09-conc-a', 'cgest09-conc-b')",
        ),
        1,
      );
      resultados.push("7 passou");
    });

    await t.test("8. Idempotência da venda", async () => {
      const entrada = venda({
        idempotencyKey: "cgest09-idem",
        itens: [{ produtoId: 8, quantidade: "2" }],
      });
      const primeira = await finalizarVendaPdv(deps, entrada);
      const repetida = await finalizarVendaPdv(deps, entrada);
      assert.equal(primeira.idempotente, false);
      assert.equal(repetida.idempotente, true);
      assert.equal(repetida.resultado.vendaId, primeira.resultado.vendaId);
      assert.equal(repetida.resultado.baixasEstoque[0].livroOrigem, "fiscal");

      const simultaneas = await Promise.allSettled([
        finalizarVendaPdv(deps, entrada),
        finalizarVendaPdv(deps, entrada),
      ]);
      for (const resultado of simultaneas) {
        assert.equal(resultado.status, "fulfilled");
        assert.equal(resultado.value.resultado.vendaId, primeira.resultado.vendaId);
      }
      assert.equal((await fiscal(8)).saldo, "8.0000");
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_movimentos WHERE item_id = 8"),
        1,
      );
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = 'cgest09-idem'"),
        1,
      );
      resultados.push("8 passou");
    });

    await t.test("9. Falha em um item provoca rollback de todos os movimentos", async () => {
      const vendasAntes = await contar("SELECT count(*)::int AS n FROM vendas");
      await rejeita(
        venda({
          idempotencyKey: "cgest09-rollback-validacao",
          itens: [
            { produtoId: 9, quantidade: "1" },
            { produtoId: 4, quantidade: "1" },
          ],
        }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal((await fiscal(9)).saldo, "6.0000");

      await client.query(`
        CREATE OR REPLACE FUNCTION cgest09_fail_movimento() RETURNS trigger AS $$
        BEGIN
          IF NEW.item_id = 10 THEN
            RAISE EXCEPTION 'cgest09_falha_induzida_item_10';
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER cgest09_fail_movimento
          BEFORE INSERT ON estoque_gerencial_movimentos
          FOR EACH ROW EXECUTE PROCEDURE cgest09_fail_movimento();
      `);
      await assert.rejects(() =>
        finalizarVendaPdv(
          deps,
          venda({
            idempotencyKey: "cgest09-rollback-movimento",
            itens: [
              { produtoId: 9, quantidade: "2" },
              { produtoId: 10, quantidade: "2" },
            ],
          }),
        ),
      );
      await client.query("DROP TRIGGER cgest09_fail_movimento ON estoque_gerencial_movimentos");

      assert.equal((await fiscal(9)).saldo, "6.0000");
      assert.equal((await gerencial(10)).saldo, "6.0000");
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_movimentos WHERE item_id = 9"),
        0,
      );
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_gerencial_movimentos WHERE item_id = 10"),
        0,
      );
      assert.equal(await contar("SELECT count(*)::int AS n FROM vendas"), vendasAntes);
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM movimentos_caixa WHERE venda_id IN (SELECT id FROM vendas WHERE idempotency_key LIKE 'cgest09-rollback%')",
        ),
        0,
      );
      resultados.push("9 passou");
    });

    await t.test("10. Nenhuma transferência entre livros", async () => {
      const transferencias = await contar(`
        SELECT (
          (SELECT count(*) FROM estoque_movimentos WHERE tipo_movimento ILIKE '%transferencia%')
          + (SELECT count(*) FROM estoque_gerencial_movimentos WHERE tipo_movimento ILIKE '%transferencia%')
        )::int AS n
      `);
      assert.equal(transferencias, 0);
      // Produto 3 consumido no teste 3: 2 fiscais + 6 gerenciais baixados em vendas reais.
      assert.equal((await fiscal(3)).saldo, "2.0000");
      assert.equal((await gerencial(3)).saldo, "0.0000");
      assert.equal(await gerencial(1), null);
      assert.equal(await fiscal(2), null);

      const entradas = await contar(`
        SELECT (
          (SELECT count(*) FROM estoque_movimentos WHERE tipo_movimento <> 'saida')
          + (SELECT count(*) FROM estoque_gerencial_movimentos WHERE tipo_movimento <> 'saida')
        )::int AS n
      `);
      assert.equal(entradas, 0);
      assert.equal((await fiscal(14, "gerencial")).saldo, "50.0000");
      resultados.push("10 passou");
    });

    await t.test("11. Nenhum saldo negativo", async () => {
      await rejeita(
        venda({ idempotencyKey: "cgest09-negativo-fiscal", itens: [{ produtoId: 1, quantidade: "100" }] }),
        "SALDO_INSUFICIENTE",
      );
      await rejeita(
        venda({ idempotencyKey: "cgest09-negativo-gerencial", itens: [{ produtoId: 2, quantidade: "100" }] }),
        "SALDO_INSUFICIENTE",
      );

      const repetidas = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgest09-repetidas",
          itens: [
            { produtoId: 13, quantidade: "3" },
            { produtoId: 13, quantidade: "2" },
          ],
        }),
      );
      assert.equal(repetidas.resultado.baixasEstoque.length, 1);
      assert.equal(repetidas.resultado.baixasEstoque[0].quantidade, "5.0000");
      assert.equal((await fiscal(13)).saldo, "0.0000");
      await rejeita(
        venda({
          idempotencyKey: "cgest09-repetidas-excesso",
          itens: [
            { produtoId: 11, quantidade: "4" },
            { produtoId: 11, quantidade: "4" },
          ],
        }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal((await fiscal(11)).saldo, "7.0000");

      const negativos = await contar(`
        SELECT (
          (SELECT count(*) FROM estoque_saldos WHERE saldo < 0 OR saldo_reservado > saldo)
          + (SELECT count(*) FROM estoque_gerencial_saldos WHERE saldo < 0 OR saldo_reservado > saldo)
          + (SELECT count(*) FROM estoque_movimentos WHERE saldo_apos < 0)
          + (SELECT count(*) FROM estoque_gerencial_movimentos WHERE saldo_apos < 0)
        )::int AS n
      `);
      assert.equal(negativos, 0);
      resultados.push("11 passou");
    });

    await t.test("12. Serviço gráfico sem baixa de produto acabado", async () => {
      const fiscalAntes = await contar("SELECT count(*)::int AS n FROM estoque_movimentos");
      const gerencialAntes = await contar("SELECT count(*)::int AS n FROM estoque_gerencial_movimentos");
      const resultado = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-servico", itens: [{ produtoId: 12, quantidade: "1" }] }),
      );
      assert.equal(resultado.resultado.itens[0].origemCatalogo, "servico_grafico");
      assert.equal(resultado.resultado.baixasEstoque.length, 0);
      assert.equal(await contar("SELECT count(*)::int AS n FROM estoque_movimentos"), fiscalAntes);
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_gerencial_movimentos"),
        gerencialAntes,
      );

      const grafico = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-grafico", itens: [{ produtoId: 11, quantidade: "1" }] }),
      );
      assert.equal(grafico.resultado.itens[0].origemCatalogo, "produto_grafico");
      assert.equal(grafico.resultado.baixasEstoque[0].livroOrigem, "fiscal");
      assert.equal((await fiscal(11)).saldo, "6.0000");
      resultados.push("12 passou");
    });

    await t.test("13. F12 do terminal, venda mista e snapshots fiscais sem emissão", async () => {
      const vendasAntesNaoConfigurado = await contar("SELECT count(*)::int AS n FROM vendas");
      await client.query("UPDATE pdv_terminais SET f12_ativo = NULL WHERE id = 1");
      await rejeita(
        venda({ idempotencyKey: "cgest09-f12-null", itens: [{ produtoId: 2, quantidade: "1" }] }),
        "F12_NAO_CONFIGURADO",
      );
      await client.query("UPDATE pdv_terminais SET f12_ativo = false WHERE id = 1");
      // CG-PRODUTO-01: não existe mais classificação cadastral; SEM-1 não tem
      // saldo em nenhum livro, então a venda é bloqueada por saldo insuficiente.
      await rejeita(
        venda({ idempotencyKey: "cgest09-sem-saldo", itens: [{ produtoId: 4, quantidade: "1" }] }),
        "SALDO_INSUFICIENTE",
      );
      assert.equal(await contar("SELECT count(*)::int AS n FROM vendas"), vendasAntesNaoConfigurado);

      await client.query("UPDATE pdv_caixa_sessoes SET f12_ativo = true WHERE id = 1");
      const legadoIgnorado = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-f12-legado-ignorado", itens: [{ produtoId: 2, quantidade: "1" }] }),
      );
      assert.equal(legadoIgnorado.resultado.fiscalStatus, "nao_emitido");
      assert.equal(
        (await client.query("SELECT f12_ativo_snapshot FROM vendas WHERE id = $1", [
          legadoIgnorado.resultado.vendaId,
        ])).rows[0].f12_ativo_snapshot,
        false,
      );
      await client.query("UPDATE pdv_caixa_sessoes SET f12_ativo = false WHERE id = 1");
      await client.query("UPDATE pdv_terminais SET f12_ativo = true WHERE id = 1");

      const requisicoesAntes = await contar("SELECT count(*)::int AS n FROM requisicoes_reposicao");
      const fiscalAntes = (await fiscal(15)).saldo;
      const gerencialFiscalAntes = (await gerencial(15)).saldo;
      const fiscalPura = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-f12-on-fiscal", itens: [{ produtoId: 15, quantidade: "1" }] }),
      );
      assert.equal(fiscalPura.resultado.fiscalStatus, "pendente");
      assert.match(fiscalPura.resultado.fiscalPendencias[0], /nenhum documento fiscal foi emitido/);
      assert.equal((await fiscal(15)).saldo, (Number(fiscalAntes) - 1).toFixed(4));
      assert.equal((await gerencial(15)).saldo, gerencialFiscalAntes);

      const gerencialAntes = (await gerencial(2)).saldo;
      const mista = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgest09-f12-on-mista",
          f12Ativo: false,
          itens: [
            { produtoId: 15, quantidade: "1" },
            { produtoId: 2, quantidade: "1" },
          ],
        }),
      );
      assert.equal(mista.resultado.status, "confirmada");
      assert.equal(mista.resultado.fiscalStatus, "pendente");
      assert.equal((await fiscal(15)).saldo, (Number(fiscalAntes) - 2).toFixed(4));
      assert.equal((await gerencial(15)).saldo, gerencialFiscalAntes);
      assert.equal((await gerencial(2)).saldo, "4.0000");
      assert.notEqual(gerencialAntes, (await gerencial(2)).saldo);
      assert.equal(await contar("SELECT count(*)::int AS n FROM requisicoes_reposicao"), requisicoesAntes);
      const snapshotsMistos = await client.query(
        `SELECT item_id, fiscal_para_pdv_snapshot
         FROM venda_itens WHERE venda_id = $1 ORDER BY item_id`,
        [mista.resultado.vendaId],
      );
      assert.deepEqual(snapshotsMistos.rows, [
        { item_id: 2, fiscal_para_pdv_snapshot: false },
        { item_id: 15, fiscal_para_pdv_snapshot: true },
      ]);

      const { comporVendaPdvParaNfce } = await import("../src/lib/nfce-composicao.ts");
      const composicaoMista = await comporVendaPdvParaNfce({
        empresaId: 1,
        vendaId: mista.resultado.vendaId,
      });
      assert.deepEqual(composicaoMista.itens.map((item) => item.codigo), ["ON-1"]);
      assert.equal(await contar("SELECT count(*)::int AS n FROM documentos_fiscais"), 0);

      await client.query("UPDATE itens SET ncm = NULL WHERE id = 15");
      const semNcm = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-f12-sem-ncm", itens: [{ produtoId: 15, quantidade: "1" }] }),
      );
      assert.equal(semNcm.resultado.fiscalStatus, "pendente");
      assert.ok(semNcm.resultado.fiscalPendencias.some((pendencia) => /ON-1: NCM/.test(pendencia)));
      await assert.rejects(
        () => comporVendaPdvParaNfce({ empresaId: 1, vendaId: semNcm.resultado.vendaId }),
        (error) => error.codigo === "DADO_FISCAL_AUSENTE" && error.message.includes("ncm ausente"),
      );
      await client.query("UPDATE itens SET ncm = '48201000' WHERE id = 15");

      const movimentosAntesServico = await contar("SELECT count(*)::int AS n FROM estoque_movimentos");
      const servico = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgest09-f12-servico", itens: [{ produtoId: 12, quantidade: "1" }] }),
      );
      assert.equal(servico.resultado.fiscalStatus, "pendente");
      assert.equal(servico.resultado.baixasEstoque.length, 0);
      assert.equal(await contar("SELECT count(*)::int AS n FROM estoque_movimentos"), movimentosAntesServico);

      await client.query("UPDATE pdv_terminais SET f12_ativo = false WHERE id = 1");
      resultados.push("13 passou");
    });

    await t.test("Terminal de outra empresa é isolado na finalização", async () => {
      const vendasAntes = await contar("SELECT count(*)::int AS n FROM vendas");
      await rejeita(
        venda({
          idempotencyKey: "cgest09-terminal-outra-empresa",
          terminalId: 3,
          caixaSessaoId: 1,
          itens: [{ produtoId: 2, quantidade: "1" }],
        }),
        "TERMINAL_AUSENTE",
      );
      assert.equal(await contar("SELECT count(*)::int AS n FROM vendas"), vendasAntes);
    });

    await t.test("14. Nenhum item gerencial entra em composição fiscal ou payload SEFAZ", async () => {
      assert.equal(await contar("SELECT count(*)::int AS n FROM documentos_fiscais"), 0);
      const vendaGerencial = await client.query(
        "SELECT id, fiscal_status, emitir_fiscal FROM vendas WHERE idempotency_key = 'cgest09-gerencial'",
      );
      assert.equal(vendaGerencial.rows[0].fiscal_status, "nao_emitido");
      assert.equal(vendaGerencial.rows[0].emitir_fiscal, false);
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM documentos_fiscais WHERE venda_id = $1", [
          vendaGerencial.rows[0].id,
        ]),
        0,
      );

      const { comporVendaPdvParaNfce, NfceVendaSnapshotError } =
        await import("../src/lib/nfce-composicao.ts");
      const { prepararVendaPdvParaNfce } = await import("../src/lib/nfce-venda-snapshot.ts");

      const recusaComposicao = async (vendaId, rotulo) => {
        let composicao = null;
        let erro = null;
        try {
          composicao = await comporVendaPdvParaNfce({ empresaId: 1, vendaId });
        } catch (falha) {
          erro = falha;
        }
        assert.equal(composicao, null, `${rotulo}: a composição direta devolveu itens.`);
        assert.ok(erro instanceof NfceVendaSnapshotError, `${rotulo}: erro inesperado ${erro}`);
        assert.ok(
          ["VENDA_NAO_ELEGIVEL", "SEM_ITENS"].includes(erro.codigo),
          `${rotulo}: ${erro.message}`,
        );
        t.diagnostic(`${rotulo}: recusada com ${erro.codigo}. ${erro.message}`);
        assert.equal(
          await contar("SELECT count(*)::int AS n FROM documentos_fiscais WHERE venda_id = $1", [vendaId]),
          0,
        );
      };

      const vendaFiscalOrigem = await client.query(
        `SELECT id, fiscal_status, emitir_fiscal, f12_ativo_snapshot
         FROM vendas WHERE idempotency_key = 'cgest09-fiscal'`,
      );
      assert.equal(vendaFiscalOrigem.rows[0].f12_ativo_snapshot, false);
      assert.equal(vendaFiscalOrigem.rows[0].emitir_fiscal, false);
      assert.equal(vendaFiscalOrigem.rows[0].fiscal_status, "nao_emitido");
      const movFiscalOrigem = await client.query(
        "SELECT contexto, venda_id FROM estoque_movimentos WHERE venda_id = $1",
        [vendaFiscalOrigem.rows[0].id],
      );
      assert.equal(movFiscalOrigem.rows.length, 1);
      assert.equal(movFiscalOrigem.rows[0].contexto, "fiscal");
      await recusaComposicao(vendaFiscalOrigem.rows[0].id, "F12 OFF com origem física fiscal");

      await recusaComposicao(vendaGerencial.rows[0].id, "F12 OFF com origem física gerencial GER-1");

      const duasOrigens = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgest09-duas-origens",
          itens: [
            { produtoId: 9, quantidade: "1" },
            { produtoId: 10, quantidade: "1" },
          ],
        }),
      );
      const livros = duasOrigens.resultado.baixasEstoque.map((baixa) => baixa.livroOrigem).sort();
      assert.deepEqual(livros, ["fiscal", "gerencial"]);
      await recusaComposicao(duasOrigens.resultado.vendaId, "F12 OFF com consumo das duas origens");

      const elegivelId = vendaFiscalOrigem.rows[0].id;
      const estadoOriginal = await client.query(
        `SELECT fiscal_status, emitir_fiscal, f12_ativo_snapshot FROM vendas WHERE id = $1`,
        [elegivelId],
      );
      try {
        await client.query(
          `UPDATE vendas
           SET f12_ativo_snapshot = true, emitir_fiscal = true, fiscal_status = 'pendente'
           WHERE id = $1`,
          [elegivelId],
        );
        const composicaoElegivel = await comporVendaPdvParaNfce({ empresaId: 1, vendaId: elegivelId });
        assert.equal(composicaoElegivel.modelo, "65");
        assert.equal(composicaoElegivel.fiscalStatus, "pendente");
        assert.deepEqual(composicaoElegivel.itens.map((item) => item.codigo), ["FIS-1"]);
        t.diagnostic("Venda de teste com evidência fiscal consistente foi composta: FIS-1");

        const inconsistencias = [
          ["f12_ativo_snapshot = false", "F12 snapshot falso com emissão marcada"],
          ["emitir_fiscal = false", "emissão fiscal desmarcada com F12 snapshot ativo"],
          ["fiscal_status = 'nao_emitido'", "status nao_emitido com indicadores fiscais ativos"],
          ["fiscal_status = NULL", "status fiscal ausente"],
          ["fiscal_status = 'nao_aplicavel'", "status nao_aplicavel"],
        ];
        for (const [alteracao, rotulo] of inconsistencias) {
          await client.query(
            `UPDATE vendas
             SET f12_ativo_snapshot = true, emitir_fiscal = true, fiscal_status = 'pendente'
             WHERE id = $1`,
            [elegivelId],
          );
          await client.query(`UPDATE vendas SET ${alteracao} WHERE id = $1`, [elegivelId]);
          await recusaComposicao(elegivelId, rotulo);
        }

        await client.query(
          `UPDATE vendas
           SET f12_ativo_snapshot = true, emitir_fiscal = true, fiscal_status = 'pendente'
           WHERE id = $1`,
          [vendaGerencial.rows[0].id],
        );
        await recusaComposicao(
          vendaGerencial.rows[0].id,
          "Indicadores fiscais ativos, mas consumo de Estoque Gerencial",
        );

        await client.query(
          `UPDATE vendas
           SET f12_ativo_snapshot = true, emitir_fiscal = true, fiscal_status = 'pendente'
           WHERE id = $1`,
          [duasOrigens.resultado.vendaId],
        );
        // CG-PRODUTO-01 — com parcelas persistidas, a venda que consumiu os
        // dois livros compõe somente a parcela fiscal; o item 100% gerencial
        // permanece fora do documento fiscal.
        const composicaoDuasOrigens = await comporVendaPdvParaNfce({
          empresaId: 1,
          vendaId: duasOrigens.resultado.vendaId,
        });
        assert.deepEqual(
          composicaoDuasOrigens.itens.map((item) => item.itemIdSnapshot),
          [9],
        );
        assert.equal(composicaoDuasOrigens.itens[0].quantidade, 1);
        assert.equal(composicaoDuasOrigens.itens[0].total, 10);
      } finally {
        await client.query(
          `UPDATE vendas
           SET fiscal_status = $2, emitir_fiscal = $3, f12_ativo_snapshot = $4
           WHERE id = ANY($1::int[])`,
          [
            [elegivelId, vendaGerencial.rows[0].id, duasOrigens.resultado.vendaId],
            estadoOriginal.rows[0].fiscal_status,
            estadoOriginal.rows[0].emitir_fiscal,
            estadoOriginal.rows[0].f12_ativo_snapshot,
          ],
        );
      }

      await assert.rejects(
        () => prepararVendaPdvParaNfce({
          empresaId: 1,
          vendaId: vendaGerencial.rows[0].id,
        }),
        (erro) => erro instanceof NfceVendaSnapshotError && erro.codigo === "SEM_ITENS",
      );

      assert.equal(await contar("SELECT count(*)::int AS n FROM documentos_fiscais"), 0);
      const fonteComposicao = readFileSync(resolve(rootDir, "src/lib/nfce-composicao.ts"), "utf8");
      const fonteElegibilidade = readFileSync(
        resolve(rootDir, "src/lib/nfce-elegibilidade-composicao.ts"),
        "utf8",
      );
      assert.equal(/sefaz|transmitir|autorizar/i.test(`${fonteComposicao}\n${fonteElegibilidade}`), false);
      resultados.push("14 passou");
    });

    await t.test("Catálogo PDV: disponibilidade física dos dois livros oficiais", async () => {
      const catalogo = await listarProdutosPdv(repositorioPdvProdutosDb(), {
        empresaId: 1,
        limite: 50,
      });
      const porCodigo = new Map(catalogo.dados.map((produto) => [produto.codigo, produto]));

      const fiscalSomente = porCodigo.get("FIS-1");
      assert.equal(fiscalSomente.saldoGerencial, null);
      assert.equal(fiscalSomente.saldoFiscalDisponivel, 7);
      assert.equal(fiscalSomente.saldoGerencialDisponivel, 0);
      assert.equal(fiscalSomente.disponibilidadeFisica, 7);

      const gerencialSomente = porCodigo.get("GER-1");
      assert.equal(gerencialSomente.saldoGerencial, 4);
      assert.equal(gerencialSomente.saldoFiscalDisponivel, 0);
      assert.equal(gerencialSomente.saldoGerencialDisponivel, 4);
      assert.equal(gerencialSomente.disponibilidadeFisica, 4);

      const ambos = porCodigo.get("AMB-1");
      // CG-F12-POLITICA-01: o teste 3 consumiu 2 fiscais + 6 gerenciais em
      // vendas reais (modo G: gerencial primeiro, complemento fiscal).
      assert.equal(ambos.saldoGerencial, 0);
      assert.equal(ambos.saldoFiscalDisponivel, 2);
      assert.equal(ambos.saldoGerencialDisponivel, 0);
      assert.equal(ambos.disponibilidadeFisica, 2);

      const reservaFiscal = porCodigo.get("RFI-1");
      assert.equal(reservaFiscal.saldoFiscalDisponivel, 0);
      assert.equal(reservaFiscal.disponibilidadeFisica, 0);

      const reservaGerencial = porCodigo.get("RGE-1");
      assert.equal(reservaGerencial.saldoGerencial, 3);
      assert.equal(reservaGerencial.saldoGerencialDisponivel, 0);
      assert.equal(reservaGerencial.disponibilidadeFisica, 0);

      const paralelo = porCodigo.get("LEG-1");
      assert.equal(paralelo.saldoFiscalDisponivel, 0);
      assert.equal(paralelo.saldoGerencialDisponivel, 0);
      assert.equal(paralelo.disponibilidadeFisica, 0);
      assert.equal(paralelo.saldoGerencial, null);

      const servico = porCodigo.get("SRV-1");
      assert.equal(servico.disponibilidadeFisica, null);
      assert.equal(servico.saldoFiscalDisponivel, null);
      assert.equal(servico.saldoGerencial, null);
      resultados.push("catálogo passou");
    });

    await t.test("CG-ESTOQUE-10.1/2/8: consumo fiscal cria requisição ligada ao movimento, na quantidade exata e pendente", async () => {
      const resultado = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgest10-fiscal-link",
          itens: [{ produtoId: 1, quantidade: "1.25" }],
        }),
      );
      const rows = await client.query(
        `SELECT r.empresa_id, r.venda_id, r.produto_id, r.movimento_estoque_id,
                r.quantidade_fiscal::text AS quantidade_requisitada, r.status, r.terminal_id,
                m.contexto, m.tipo_movimento, m.venda_id AS movimento_venda_id,
                m.quantidade::text AS quantidade_movimento
         FROM requisicoes_reposicao r
         JOIN estoque_movimentos m ON m.id = r.movimento_estoque_id
         WHERE r.venda_id = $1`,
        [resultado.resultado.vendaId],
      );
      assert.equal(rows.rows.length, 1);
      assert.equal(rows.rows[0].empresa_id, 1);
      assert.equal(rows.rows[0].produto_id, 1);
      assert.equal(rows.rows[0].status, "pendente_aprovacao");
      assert.equal(rows.rows[0].terminal_id, 1);
      assert.equal(rows.rows[0].contexto, "fiscal");
      assert.equal(rows.rows[0].tipo_movimento, "saida");
      assert.equal(rows.rows[0].movimento_venda_id, resultado.resultado.vendaId);
      assert.equal(rows.rows[0].quantidade_requisitada, "1.2500");
      assert.equal(rows.rows[0].quantidade_movimento, rows.rows[0].quantidade_requisitada);

      const history = await client.query(
        `SELECT tipo, status_anterior, status_novo, usuario_id
         FROM requisicoes_reposicao_eventos
         WHERE requisicao_id = (
           SELECT id FROM requisicoes_reposicao WHERE venda_id = $1
         )`,
        [resultado.resultado.vendaId],
      );
      assert.equal(history.rows.length, 1);
      assert.equal(history.rows[0].tipo, "criada");
      assert.equal(history.rows[0].status_anterior, null);
      assert.equal(history.rows[0].status_novo, "pendente_aprovacao");
      assert.equal(history.rows[0].usuario_id, 1);
      resultados.push("CG10 fiscal, quantidade e histórico passaram");
    });

    await t.test("CG-ESTOQUE-10.3/13: consumo somente gerencial não cria requisição", async () => {
      const resultado = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgest10-gerencial-only",
          itens: [{ produtoId: 2, quantidade: "1" }],
        }),
      );
      assert.equal(resultado.resultado.baixasEstoque[0].livroOrigem, "gerencial");
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM requisicoes_reposicao WHERE venda_id = $1",
          [resultado.resultado.vendaId],
        ),
        0,
      );
    });

    await t.test("CG-ESTOQUE-10.4: venda com livros distintos solicita somente a parcela fiscal", async () => {
      const resultado = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgest10-mista",
          itens: [
            { produtoId: 1, quantidade: "1.5" },
            { produtoId: 2, quantidade: "2" },
          ],
        }),
      );
      const rows = await client.query(
        `SELECT r.produto_id, r.quantidade_fiscal::text AS quantidade,
                m.contexto, m.tipo_movimento, m.venda_id
         FROM requisicoes_reposicao r
         JOIN estoque_movimentos m ON m.id = r.movimento_estoque_id
         WHERE r.venda_id = $1`,
        [resultado.resultado.vendaId],
      );
      assert.equal(rows.rows.length, 1);
      assert.equal(rows.rows[0].produto_id, 1);
      assert.equal(rows.rows[0].quantidade, "1.5000");
      assert.equal(rows.rows[0].contexto, "fiscal");
      assert.equal(rows.rows[0].tipo_movimento, "saida");
      assert.equal(rows.rows[0].venda_id, resultado.resultado.vendaId);
      assert.ok(resultado.resultado.baixasEstoque.some((baixa) => baixa.livroOrigem === "gerencial"));
    });

    await t.test("CG-ESTOQUE-10.5: repetição da finalização não duplica requisição", async () => {
      const entrada = venda({
        idempotencyKey: "cgest10-idempotente",
        itens: [{ produtoId: 1, quantidade: "0.5" }],
      });
      const primeira = await finalizarVendaPdv(deps, entrada);
      const repetida = await finalizarVendaPdv(deps, entrada);
      assert.equal(primeira.idempotente, false);
      assert.equal(repetida.idempotente, true);
      assert.equal(repetida.resultado.vendaId, primeira.resultado.vendaId);
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM requisicoes_reposicao WHERE venda_id = $1",
          [primeira.resultado.vendaId],
        ),
        1,
      );
    });

    await t.test("CG-ESTOQUE-10.6: falha ao gravar requisição desfaz venda e baixa", async () => {
      const vendasAntes = await contar("SELECT count(*)::int AS n FROM vendas");
      const movimentosAntes = await contar("SELECT count(*)::int AS n FROM estoque_movimentos");
      const saldoAntes = (await fiscal(1)).saldo;
      await client.query(`
        CREATE OR REPLACE FUNCTION cgest10_fail_requisicao() RETURNS trigger AS $$
        BEGIN
          RAISE EXCEPTION 'cgest10_falha_induzida_requisicao';
        END;
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER cgest10_fail_requisicao
          BEFORE INSERT ON requisicoes_reposicao
          FOR EACH ROW EXECUTE PROCEDURE cgest10_fail_requisicao();
      `);
      try {
        await assert.rejects(() =>
          finalizarVendaPdv(
            deps,
            venda({
              idempotencyKey: "cgest10-rollback-requisicao",
              itens: [{ produtoId: 1, quantidade: "1" }],
            }),
          ),
        );
      } finally {
        await client.query("DROP TRIGGER cgest10_fail_requisicao ON requisicoes_reposicao");
        await client.query("DROP FUNCTION cgest10_fail_requisicao()");
      }
      assert.equal(await contar("SELECT count(*)::int AS n FROM vendas"), vendasAntes);
      assert.equal(await contar("SELECT count(*)::int AS n FROM estoque_movimentos"), movimentosAntes);
      assert.equal((await fiscal(1)).saldo, saldoAntes);
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = 'cgest10-rollback-requisicao'",
        ),
        0,
      );
    });

    await t.test("CG-ESTOQUE-10.7: finalizações concorrentes idempotentes geram uma requisição", async () => {
      const entrada = venda({
        idempotencyKey: "cgest10-concorrente",
        itens: [{ produtoId: 1, quantidade: "0.75" }],
      });
      const concorrentes = await Promise.all([
        finalizarVendaPdv(deps, entrada),
        finalizarVendaPdv(deps, entrada),
      ]);
      assert.equal(concorrentes[0].resultado.vendaId, concorrentes[1].resultado.vendaId);
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM vendas WHERE idempotency_key = 'cgest10-concorrente'",
        ),
        1,
      );
      assert.equal(
        await contar(
          "SELECT count(*)::int AS n FROM requisicoes_reposicao WHERE venda_id = $1",
          [concorrentes[0].resultado.vendaId],
        ),
        1,
      );
    });

    await t.test("CG-ESTOQUE-10.9/10/11: requisição não gera movimento adicional, conta a pagar ou compra", async () => {
      const saldoAntes = (await fiscal(1)).saldo;
      const movimentosAntes = await contar("SELECT count(*)::int AS n FROM estoque_movimentos");
      const movimentosGerenciaisAntes = await contar(
        "SELECT count(*)::int AS n FROM estoque_gerencial_movimentos",
      );
      const comprasAntes = await contar("SELECT count(*)::int AS n FROM compras");
      const contasPagarAntes = await contar("SELECT count(*)::int AS n FROM contas_pagar");
      const resultado = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgest10-sem-efeitos-colaterais",
          itens: [{ produtoId: 1, quantidade: "1.125" }],
        }),
      );
      const movimento = await client.query(
        `SELECT quantidade::text AS quantidade, saldo_apos::text AS saldo_apos
         FROM estoque_movimentos WHERE venda_id = $1 AND contexto = 'fiscal'`,
        [resultado.resultado.vendaId],
      );
      assert.equal(movimento.rows.length, 1);
      assert.equal(movimento.rows[0].quantidade, "1.1250");
      assert.equal((await fiscal(1)).saldo, movimento.rows[0].saldo_apos);
      assert.equal(
        (await fiscal(1)).saldo,
        (Number(saldoAntes) - Number(movimento.rows[0].quantidade)).toFixed(4),
      );
      assert.equal(await contar("SELECT count(*)::int AS n FROM estoque_movimentos"), movimentosAntes + 1);
      assert.equal(
        await contar("SELECT count(*)::int AS n FROM estoque_gerencial_movimentos"),
        movimentosGerenciaisAntes,
      );
      assert.equal(await contar("SELECT count(*)::int AS n FROM compras"), comprasAntes);
      assert.equal(await contar("SELECT count(*)::int AS n FROM contas_pagar"), contasPagarAntes);
    });

    t.diagnostic(resultados.join(" | "));
    t.diagnostic(`banco de teste: ${databaseName}`);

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

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
  }
});
