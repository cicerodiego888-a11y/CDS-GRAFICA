/**
 * CG-F12-POLITICA-01 — prova PostgreSQL real em banco descartável.
 * Cobre: toggle F↔G com política, divisão F/G por livro prioritário,
 * parcelas exatas, estoque negativo (OFF bloqueia / ON cobre parcial),
 * escopo global e estado NULL administrativo.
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
    const databaseName = `cds_cgf12_${randomBytes(6).toString("hex")}`;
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
  await client.query(
    `INSERT INTO empresas (razao_social) VALUES ('CG-F12-POLITICA Lab')`,
  );
  await client.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, ativo)
    VALUES (1, 'Operador', 'cgf12@local.test', 'hash', 'operador', true),
           (1, 'Admin', 'cgf12adm@local.test', 'hash', 'admin', true)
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
      (1, 'DUAL-F', 'Dual modo F', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'DUAL-G', 'Dual modo G', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'SO-FIS', 'So fiscal', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'SO-GER', 'So gerencial', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'INSUF', 'Insuficiente', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'ZERO', 'Sem estoque', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'NEG', 'Estoque negativo', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'REP', 'Linhas repetidas', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria'),
      (1, 'GLOBAL', 'Global', true, 'produto', 'un', 10.00, true, true, 99, '48201000', '5102', 'mercadoria')
  `);
  await client.query(`
    INSERT INTO pdv_terminais (empresa_id, codigo, nome, ativo)
    VALUES (1, 'T1', 'Terminal 1', true)
  `);
  await client.query(`
    INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, operador_id, status, saldo_abertura, f12_ativo)
    VALUES (1, 1, 1, 'aberta', 0, false)
  `);
  await client.query(`
    INSERT INTO estoque_saldos
      (empresa_id, tipo_estoque, contexto, item_id, saldo, saldo_reservado, fonte_classificacao, custo_medio)
    VALUES
      (1, 'produto_acabado', 'fiscal', 1, 3.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 2, 3.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 3, 5.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 5, 1.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 7, 2.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 8, 4.0000, 0, 'explicita', 1),
      (1, 'produto_acabado', 'fiscal', 9, 5.0000, 0, 'explicita', 1)
  `);
  await client.query(`
    INSERT INTO estoque_gerencial_saldos
      (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
    VALUES
      (1, 'produto_comercial', 1, 2.0000, 0, 1),
      (1, 'produto_comercial', 2, 2.0000, 0, 1),
      (1, 'produto_comercial', 4, 5.0000, 0, 1),
      (1, 'produto_comercial', 5, 1.0000, 0, 1),
      (1, 'produto_comercial', 7, 1.0000, 0, 1),
      (1, 'produto_comercial', 8, 4.0000, 0, 1)
  `);
}

test("CG-F12-POLITICA-01 PostgreSQL isolado: política, divisão F/G e estoque negativo", async (t) => {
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
    const { finalizarVendaPdv, ErroPdvFinalizacao } = await import("../src/lib/pdv-venda-finalizar.ts");
    const { repositorioCarrinhoPdvDb } = await import("../src/lib/pdv-carrinho-db.ts");
    const { repositorioFinalizacaoPdvDb } = await import("../src/lib/pdv-venda-finalizar-db.ts");
    const { alternarF12Pdv, consultarContextoF12Pdv } = await import("../src/lib/f12-politica-db.ts");

    const deps = {
      carrinho: repositorioCarrinhoPdvDb(),
      finalizar: repositorioFinalizacaoPdvDb(),
    };
    const operador = { perfil: "operador", permissoes: ["caixa.abrir"] };
    const admin = { perfil: "admin", permissoes: ["configuracoes.alterar"] };

    const venda = (extra = {}) => {
      const itens = extra.itens ?? [{ produtoId: 1, quantidade: "1" }];
      const total = itens.reduce((acc, i) => acc + Number(i.quantidade) * 10, 0);
      return {
        empresaId: 1,
        operadorId: 1,
        terminalId: 1,
        caixaSessaoId: 1,
        idempotencyKey: `cgf12-${randomBytes(4).toString("hex")}`,
        pagamentos: [{ formaPagamento: "Dinheiro", valor: total.toFixed(2), valorEntregue: total.toFixed(2) }],
        classificarVendaComoFiscal: true,
        ...extra,
        itens,
      };
    };
    const rejeita = async (entrada, codigo) => {
      await assert.rejects(
        () => finalizarVendaPdv(deps, entrada),
        (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === codigo,
      );
    };
    const saldo = async (tabela, itemId) => {
      const r = await client.query(`SELECT saldo::text AS s FROM ${tabela} WHERE item_id = $1`, [itemId]);
      return r.rows[0]?.s ?? null;
    };
    const f12Terminal = async () => {
      const r = await client.query("SELECT f12_ativo FROM pdv_terminais WHERE id = 1");
      return r.rows[0].f12_ativo;
    };
    const parcelaDe = async (vendaId, itemId) => {
      const r = await client.query(
        `SELECT detalhe_calculo_snapshot->'parcelaVenda' AS p
         FROM venda_itens WHERE venda_id = $1 AND item_id = $2`,
        [vendaId, itemId],
      );
      return r.rows[0]?.p ?? null;
    };
    const eventoDe = async (vendaId) => {
      const r = await client.query(
        `SELECT payload FROM venda_eventos WHERE venda_id = $1 AND tipo = 'finalizacao_comercial'`,
        [vendaId],
      );
      return r.rows[0]?.payload ?? null;
    };

    // ---------------------------------------------------------------
    // Política F12 — toggle, NULL administrativo, escopo global
    // ---------------------------------------------------------------
    await t.test("1-7. toggle F↔G, NULL só admin e escopo global", async () => {
      // Terminal NULL: operador não resolve silenciosamente.
      await assert.rejects(
        () =>
          alternarF12Pdv({
            empresaId: 1,
            terminalId: 1,
            usuarioId: 1,
            ...operador,
          }),
        (erro) => erro.codigo === "F12_NAO_CONFIGURADO",
      );
      assert.equal(await f12Terminal(), null);

      // Administrador define explicitamente (NULL → G).
      const definido = await alternarF12Pdv({
        empresaId: 1,
        terminalId: 1,
        usuarioId: 2,
        ...admin,
        ativoExplicit: false,
      });
      assert.equal(definido.f12Ativo, false);
      assert.equal(definido.modo, "G");
      assert.equal(await f12Terminal(), false);

      // Operador alterna G→F e F→G diretamente no servidor.
      const paraF = await alternarF12Pdv({ empresaId: 1, terminalId: 1, usuarioId: 1, ...operador });
      assert.equal(paraF.f12Ativo, true);
      assert.equal(paraF.modo, "F");
      assert.equal(await f12Terminal(), true);
      const paraG = await alternarF12Pdv({ empresaId: 1, terminalId: 1, usuarioId: 1, ...operador });
      assert.equal(paraG.f12Ativo, false);
      assert.equal(await f12Terminal(), false);

      // Operador não define estado explícito.
      await assert.rejects(
        () =>
          alternarF12Pdv({
            empresaId: 1,
            terminalId: 1,
            usuarioId: 1,
            ...operador,
            ativoExplicit: true,
          }),
        (erro) => erro.codigo === "SEM_PERMISSAO",
      );

      // Política ADMINISTRADOR + TODOS: estado global ignora o terminal.
      await client.query(
        `UPDATE empresas SET config = '{"f12":{"controle":"ADMINISTRADOR","escopo":"TODOS","globalAtivo":true}}'::jsonb WHERE id = 1`,
      );
      const ctxGlobal = await consultarContextoF12Pdv(1, 1);
      assert.equal(ctxGlobal.estado.ativo, true);
      assert.equal(ctxGlobal.estado.origem, "global");
      // Toggle nesse escopo escreve no global, não no terminal.
      const toggleGlobal = await alternarF12Pdv({ empresaId: 1, terminalId: 1, usuarioId: 2, ...admin });
      assert.equal(toggleGlobal.origem, "global");
      assert.equal(toggleGlobal.f12Ativo, false);
      const cfg = await client.query("SELECT config->'f12'->>'globalAtivo' AS g FROM empresas WHERE id = 1");
      assert.equal(cfg.rows[0].g, "false");
      assert.equal(await f12Terminal(), false);

      // Volta à política OPERADOR para os testes de distribuição.
      await client.query(`UPDATE empresas SET config = '{}'::jsonb WHERE id = 1`);
      await client.query(`UPDATE pdv_terminais SET f12_ativo = true WHERE id = 1`);
      t.diagnostic("política: toggle, NULL admin, explícito e escopo global verificados");
    });

    // ---------------------------------------------------------------
    // 8-14. Distribuição F/G com parcelas exatas
    // ---------------------------------------------------------------
    await t.test("8-14. divisão automática F e G por livro prioritário", async () => {
      // Modo F (terminal f12_ativo = true): fiscal primeiro.
      // Produto 1: fiscal 3 + gerencial 2; venda de 4 → fiscal 3 + gerencial 1.
      const vendaF = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgf12-f-div", itens: [{ produtoId: 1, quantidade: "4" }] }),
      );
      const baixasF = vendaF.resultado.baixasEstoque
        .map((b) => `${b.livroOrigem}:${b.quantidade}`)
        .sort();
      assert.deepEqual(baixasF, ["fiscal:3.0000", "gerencial:1.0000"]);
      const parcelaF = await parcelaDe(vendaF.resultado.vendaId, 1);
      assert.equal(parcelaF.quantidadeFiscal, "3.0000");
      assert.equal(parcelaF.quantidadeNaoFiscal, "1.0000");
      assert.equal(Number(parcelaF.valorFiscal) + Number(parcelaF.valorNaoFiscal), 40);
      assert.equal(await saldo("estoque_saldos", 1), "0.0000");
      assert.equal(await saldo("estoque_gerencial_saldos", 1), "1.0000");

      // Modo G (f12_ativo = false): gerencial primeiro.
      await client.query(`UPDATE pdv_terminais SET f12_ativo = false WHERE id = 1`);
      // Produto 2: fiscal 3 + gerencial 2; venda de 4 → gerencial 2 + fiscal 2.
      const vendaG = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgf12-g-div", itens: [{ produtoId: 2, quantidade: "4" }] }),
      );
      assert.equal(vendaG.resultado.fiscalStatus, "nao_emitido");
      const baixasG = vendaG.resultado.baixasEstoque
        .map((b) => `${b.livroOrigem}:${b.quantidade}`)
        .sort();
      assert.deepEqual(baixasG, ["fiscal:2.0000", "gerencial:2.0000"]);
      const parcelaG = await parcelaDe(vendaG.resultado.vendaId, 2);
      assert.equal(parcelaG.quantidadeFiscal, "2.0000");
      assert.equal(parcelaG.quantidadeNaoFiscal, "2.0000");
      assert.equal(await saldo("estoque_saldos", 2), "1.0000");
      assert.equal(await saldo("estoque_gerencial_saldos", 2), "0.0000");

      // Somente fiscal (produto 3, modo G completa no fiscal) e somente gerencial (produto 4).
      const soFiscal = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgf12-so-fis", itens: [{ produtoId: 3, quantidade: "2" }] }),
      );
      assert.deepEqual(soFiscal.resultado.baixasEstoque.map((b) => b.livroOrigem), ["fiscal"]);
      const soGerencial = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgf12-so-ger", itens: [{ produtoId: 4, quantidade: "2" }] }),
      );
      assert.deepEqual(soGerencial.resultado.baixasEstoque.map((b) => b.livroOrigem), ["gerencial"]);
      assert.equal((await parcelaDe(soGerencial.resultado.vendaId, 4)).valorFiscal, "0.00");

      // Produto repetido em duas linhas (produto 8: fiscal 4 + gerencial 4; 3+3=6, modo G).
      const repetidas = await finalizarVendaPdv(
        deps,
        venda({
          idempotencyKey: "cgf12-repetidas",
          itens: [
            { produtoId: 8, quantidade: "3" },
            { produtoId: 8, quantidade: "3" },
          ],
        }),
      );
      const baixasRep = repetidas.resultado.baixasEstoque
        .map((b) => `${b.livroOrigem}:${Number(b.quantidade)}`)
        .sort();
      // G: gerencial cobre 4, fiscal completa 2 — agregado por produto.
      assert.deepEqual(baixasRep, ["fiscal:2", "gerencial:4"]);
      const somaParcelas = await client.query(
        `SELECT sum((detalhe_calculo_snapshot->'parcelaVenda'->>'quantidadeFiscal')::numeric) AS f,
                sum((detalhe_calculo_snapshot->'parcelaVenda'->>'quantidadeNaoFiscal')::numeric) AS g
         FROM venda_itens WHERE venda_id = $1`,
        [repetidas.resultado.vendaId],
      );
      assert.equal(Number(somaParcelas.rows[0].f), 2);
      assert.equal(Number(somaParcelas.rows[0].g), 4);

      // Saldo insuficiente nos dois livros (produto 5: 1+1, venda 3) → bloqueio.
      await rejeita(
        venda({ idempotencyKey: "cgf12-insuf", itens: [{ produtoId: 5, quantidade: "3" }] }),
        "SALDO_INSUFICIENTE",
      );
      // Produto sem saldo (produto 6) → bloqueio.
      await rejeita(
        venda({ idempotencyKey: "cgf12-zero", itens: [{ produtoId: 6, quantidade: "1" }] }),
        "SALDO_INSUFICIENTE",
      );

      // Cabeçalho de parcelas do evento confere com os itens.
      const evento = await eventoDe(vendaG.resultado.vendaId);
      assert.ok(evento.parcelas.valorFiscal);
      assert.ok(evento.parcelas.valorNaoFiscal);
      const somaItens = await client.query(
        `SELECT sum((detalhe_calculo_snapshot->'parcelaVenda'->>'valorFiscal')::numeric) AS vf,
                sum((detalhe_calculo_snapshot->'parcelaVenda'->>'valorNaoFiscal')::numeric) AS vnf
         FROM venda_itens WHERE venda_id = $1`,
        [vendaG.resultado.vendaId],
      );
      assert.equal(Number(somaItens.rows[0].vf).toFixed(2), Number(evento.parcelas.valorFiscal).toFixed(2));
      assert.equal(Number(somaItens.rows[0].vnf).toFixed(2), Number(evento.parcelas.valorNaoFiscal).toFixed(2));
      t.diagnostic("distribuição F/G, parcelas e bloqueios verificados");
    });

    // ---------------------------------------------------------------
    // 15-18. Estoque negativo
    // ---------------------------------------------------------------
    await t.test("15-18. estoque negativo OFF bloqueia; ON cobre parcial sem movimento fictício", async () => {
      await client.query(`UPDATE pdv_terminais SET f12_ativo = true WHERE id = 1`);

      // OFF (config ausente = desligado): produto 7 (fiscal 2 + gerencial 1), venda 5 > total 3.
      await rejeita(
        venda({ idempotencyKey: "cgf12-neg-off", itens: [{ produtoId: 7, quantidade: "5" }] }),
        "SALDO_INSUFICIENTE",
      );
      // OFF: venda dentro do total passa (2 unidades → fiscal 2).
      const dentro = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgf12-neg-off-ok", itens: [{ produtoId: 7, quantidade: "2" }] }),
      );
      assert.equal(dentro.resultado.baixasEstoque[0].livroOrigem, "fiscal");

      // ON: administrador liga a configuração avançada no servidor.
      await client.query(
        `UPDATE empresas SET config = '{"estoqueNegativo":true}'::jsonb WHERE id = 1`,
      );
      const ctx = await consultarContextoF12Pdv(1, 1);
      assert.equal(ctx.estoqueNegativo, true);

      // Produto 9: fiscal 5 + gerencial 0; venda 8 → cobre 5, não coberta 3.
      const vendaNeg = await finalizarVendaPdv(
        deps,
        venda({ idempotencyKey: "cgf12-neg-on", itens: [{ produtoId: 9, quantidade: "8" }] }),
      );
      assert.equal(vendaNeg.resultado.status, "confirmada");
      // Baixa cobriu somente o disponível (5 fiscais); nada de movimento fictício.
      assert.deepEqual(
        vendaNeg.resultado.baixasEstoque.map((b) => `${b.livroOrigem}:${b.quantidade}`),
        ["fiscal:5.0000"],
      );
      assert.equal(await saldo("estoque_saldos", 9), "0.0000");
      const parcelaNeg = await parcelaDe(vendaNeg.resultado.vendaId, 9);
      // Parcela fiscal = coberto (5) + não coberto (3) = 8 — obrigação fiscal preservada.
      assert.equal(parcelaNeg.quantidadeFiscal, "8.0000");
      assert.equal(parcelaNeg.quantidadeNaoFiscal, "0.0000");
      assert.equal(parcelaNeg.quantidadeSemEstoque, "3.0000");
      const eventoNeg = await eventoDe(vendaNeg.resultado.vendaId);
      assert.equal(Number(eventoNeg.semEstoque.quantidade), 3);
      // Movimentos reais: somente 5 unidades saíram do fiscal.
      const movs = await client.query(
        `SELECT sum(quantidade)::text AS q FROM estoque_movimentos WHERE item_id = 9 AND tipo_movimento = 'saida'`,
      );
      assert.equal(movs.rows[0].q, "5.0000");
      // Nenhum saldo negativo em nenhum livro.
      const negativos = await client.query(`
        SELECT (
          (SELECT count(*) FROM estoque_saldos WHERE saldo < 0)
          + (SELECT count(*) FROM estoque_gerencial_saldos WHERE saldo < 0)
        )::int AS n
      `);
      assert.equal(negativos.rows[0].n, 0);
      t.diagnostic("estoque negativo: OFF bloqueia, ON cobre parcial com parcela e evento auditáveis");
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
