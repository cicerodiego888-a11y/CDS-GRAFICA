/**
 * CG-NFCE-MIGRATION-0032-AUDITORIA-01
 * PostgreSQL descartável. Sem cds_Grafica, sem src/db/migrations e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  criarRepositorioEmissaoNfce65,
  montarChaveIdempotenciaNfce65,
} from "../src/lib/nfce65/index.ts";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0032 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.proposta.sql"), "utf8");
const sqlRollback0032 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.rollback.proposta.sql"), "utf8");
const sqlRollback0032Final = await readFile(resolve(rootDir, "docs/auditoria/nfce65-migration-0032-ajuste-final-01/0032_cg_nfce65_oficial.rollback.sql"), "utf8");
const sql0032Revisada = await readFile(resolve(rootDir, "docs/auditoria/nfce65-migration-0032-auditoria-01/0032_cg_nfce65_oficial.revisada.sql"), "utf8");
const sqlRollback0032Revisada = await readFile(resolve(rootDir, "docs/auditoria/nfce65-migration-0032-auditoria-01/0032_cg_nfce65_oficial.revisada.rollback.sql"), "utf8");
const sql0033 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-sem-cliente-persistencia-02/0033_cg_nfce_cliente_id_anulavel.sql"), "utf8");
const evidenciasPath = resolve(rootDir, "docs/auditoria/nfce65-migration-0032-auditoria-01/evidencias.json");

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
    const [host, porta, db, usuario] = partes;
    const senha = partes.slice(4).join(":");
    if ((host === "*" || host === "127.0.0.1" || host === "localhost")
      && (porta === "*" || porta === "5432")
      && (db === "*" || db === "postgres" || db === "cds_Grafica")
      && (usuario === "*" || usuario === user)) return senha;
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

async function snapshotOficial() {
  if (!officialUrl) return null;
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const db = await client.query("select current_database() as n");
    const cols = await client.query(`
      select column_name, data_type, is_nullable
      from information_schema.columns
      where table_schema = 'public' and table_name = 'documentos_fiscais'
      order by ordinal_position
    `);
    const vendas = await client.query("select count(*)::int as n from vendas");
    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    const tabelas = await client.query(`
      select table_name from information_schema.tables
      where table_schema = 'public'
        and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
      order by 1
    `);
    await client.query("ROLLBACK");
    return {
      banco: db.rows[0].n,
      colunas: cols.rows,
      vendas: vendas.rows[0].n,
      documentos: docs.rows[0].n,
      journal: journal.rows.map((row) => row.migration_name),
      tabelasNfce: tabelas.rows.map((row) => row.table_name),
    };
  } finally {
    await client.end();
  }
}

async function criarBancoDescartavel(prefixo) {
  const adminUrl = urlAdminLocal();
  if (!adminUrl) return { ok: false, reason: "Sem credencial local para criar banco PostgreSQL descartável." };
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    return { ok: false, reason: "host não local — CREATE DATABASE recusado." };
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  try {
    await admin.connect();
    const priv = await admin.query("SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user");
    if (!priv.rows[0]?.rolcreatedb && !priv.rows[0]?.rolsuper) {
      await admin.end();
      return { ok: false, reason: "role admin sem CREATEDB/superuser." };
    }
    const databaseName = `${prefixo}_${randomBytes(6).toString("hex")}`;
    assertNaoOficial(databaseName);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    return { ok: true, url: testUrl.toString(), nome: databaseName, admin, criado: true };
  } catch (error) {
    try { await admin.end(); } catch { /* ignore */ }
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

async function removerBanco(provisionado) {
  if (!provisionado?.criado || !provisionado.admin) return;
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

function aplicarSchema(databaseUrl) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      process.execPath,
      ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nomeBanco(databaseUrl)],
      { cwd: rootDir, env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`bootstrap falhou (${code}): ${stderr.slice(0, 800)}`));
    });
  });
}

async function colunas(client, tabela) {
  const result = await client.query(`
    select column_name, data_type, is_nullable, column_default
    from information_schema.columns
    where table_schema = 'public' and table_name = $1
    order by ordinal_position
  `, [tabela]);
  return result.rows;
}

async function semear(client) {
  await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS FIXTURE 0032', '11222333000181', 'CE')`);
  await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS OUTRA 0032', '00000000000191', 'CE')`);
  const cliente = await client.query(
    `INSERT INTO clientes (empresa_id, nome, documento, tipo_pessoa) VALUES (1, 'CONSUMIDOR CPF', '39053344705', 'PF') RETURNING id`,
  );
  await client.query(`
    INSERT INTO vendas (
      empresa_id, numero, cliente_id, origem, status, pedido_numero_snapshot,
      pedido_origem_snapshot, pedido_status_snapshot, cliente_nome_snapshot,
      cliente_documento_snapshot, chave_importacao
    ) VALUES
      (1, 1, $1, 'pdv', 'confirmada', 1, 'pdv', 'n/a', 'CONSUMIDOR CPF', '39053344705', 'aud0032-1'),
      (1, 2, $1, 'pdv', 'confirmada', 2, 'pdv', 'n/a', 'CONSUMIDOR CPF', '39053344705', 'aud0032-2'),
      (1, 3, $1, 'pdv', 'confirmada', 3, 'pdv', 'n/a', 'CONSUMIDOR CPF', '39053344705', 'aud0032-3'),
      (1, 4, NULL, 'pdv', 'confirmada', 4, 'pdv', 'n/a', 'Consumidor final', NULL, 'aud0032-4')
  `, [cliente.rows[0].id]);
  await client.query(`
    INSERT INTO vendas (
      empresa_id, numero, cliente_id, origem, status, pedido_numero_snapshot,
      pedido_origem_snapshot, pedido_status_snapshot, cliente_nome_snapshot,
      chave_importacao
    ) VALUES (2, 1, NULL, 'pdv', 'confirmada', 1, 'pdv', 'n/a', 'Consumidor final', 'aud0032-outra')
  `);
  return { empresaId: 1, outraEmpresaId: 2, clienteId: cliente.rows[0].id };
}

test("diretório oficial contém 0032 e 0033", () => {
  const names = readdirSync(resolve(rootDir, "src/db/migrations"))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  assert.equal(names.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
  assert.equal(names.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(names.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});

test("0032 aplica, audita e reverte só em banco descartável", { timeout: 180000 }, async (t) => {
  const oficialAntes = await snapshotOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.banco, "cds_Grafica");
    assert.equal(oficialAntes.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
    assert.equal(oficialAntes.journal.includes("0032_cg_nfce65_oficial.sql"), true);
    assert.equal(oficialAntes.journal.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
    assert.deepEqual([...oficialAntes.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
    assert.equal(oficialAntes.colunas.some((col) => col.column_name === "natureza_emissao"), true);
  }

  const evidencias = {
    oficialAntes: oficialAntes && {
      banco: oficialAntes.banco,
      vendas: oficialAntes.vendas,
      documentos: oficialAntes.documentos,
      journalUltimo: oficialAntes.journal.at(-1),
      tabelasNfce: oficialAntes.tabelasNfce,
      clienteId: oficialAntes.colunas.find((col) => col.column_name === "cliente_id"),
      tipos: Object.fromEntries(
        ["serie", "numero", "venda_id", "empresa_id", "chave_acesso", "idempotencia_chave"]
          .map((nome) => [nome, oficialAntes.colunas.find((col) => col.column_name === nome) ?? null]),
      ),
    },
  };

  const rollbackDb = await criarBancoDescartavel("cds_nfce_0032rb");
  if (!rollbackDb.ok) assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${rollbackDb.reason}`);
  const applyDb = await criarBancoDescartavel("cds_nfce_0032ap");
  if (!applyDb.ok) {
    await removerBanco(rollbackDb);
    assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${applyDb.reason}`);
  }

  const rollbackClient = new pg.Client({ connectionString: rollbackDb.url });
  const applyClient = new pg.Client({ connectionString: applyDb.url });
  let pool;

  try {
    await aplicarSchema(rollbackDb.url);
    await rollbackClient.connect();
    assertNaoOficial((await rollbackClient.query("select current_database() as n")).rows[0].n);

    await rollbackClient.query("BEGIN");
    await rollbackClient.query(sql0032);
    await assert.rejects(() => rollbackClient.query("SELECT 1 / 0"));
    await rollbackClient.query("ROLLBACK");
    const aposFalha = await rollbackClient.query(`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
    `);
    assert.equal(aposFalha.rows.length, 3);
    const colFalha = await rollbackClient.query(`
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'documentos_fiscais' and column_name = 'natureza_emissao'
    `);
    assert.equal(colFalha.rows.length, 1);
    evidencias.transacaoFalhaRevertida = true;

    await rollbackClient.query("BEGIN");
    await rollbackClient.query(sql0032);
    await rollbackClient.query("COMMIT");
    const tabelasApos0032 = await rollbackClient.query(`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
      order by 1
    `);
    assert.deepEqual(tabelasApos0032.rows.map((row) => row.table_name), [
      "nfce_emissao_historico",
      "nfce_emissao_tentativas",
      "nfce_numeracao",
    ]);
    await rollbackClient.query(sqlRollback0032);
    const tabelasAposRollback = await rollbackClient.query(`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
    `);
    assert.equal(tabelasAposRollback.rows.length, 0);
    const colAposRollback = await rollbackClient.query(`
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'documentos_fiscais' and column_name = 'natureza_emissao'
    `);
    assert.equal(colAposRollback.rows.length, 0);
    const docsRollback = await rollbackClient.query("select count(*)::int as n from documentos_fiscais");
    evidencias.rollbackLimpo = { documentos: docsRollback.rows[0].n, tabelasRemovidas: true };

    await aplicarSchema(applyDb.url);
    await applyClient.connect();
    assertNaoOficial((await applyClient.query("select current_database() as n")).rows[0].n);
    await applyClient.query(sqlRollback0032Final);
    const tiposAntes = await colunas(applyClient, "documentos_fiscais");
    evidencias.tiposAntes0032 = Object.fromEntries(
      ["serie", "numero", "venda_id", "empresa_id", "chave_acesso", "idempotencia_chave", "cliente_id"]
        .map((nome) => [nome, tiposAntes.find((col) => col.column_name === nome)]),
    );
    assert.equal(evidencias.tiposAntes0032.serie.data_type, "text");
    assert.equal(evidencias.tiposAntes0032.numero.data_type, "integer");
    assert.equal(evidencias.tiposAntes0032.venda_id.data_type, "integer");
    assert.equal(evidencias.tiposAntes0032.empresa_id.data_type, "integer");
    assert.equal(evidencias.tiposAntes0032.chave_acesso.data_type, "text");
    assert.equal(evidencias.tiposAntes0032.idempotencia_chave.data_type, "text");
    assert.equal(evidencias.tiposAntes0032.cliente_id.is_nullable, "YES");

    await applyClient.query("BEGIN");
    await applyClient.query(sql0032);
    await applyClient.query("COMMIT");

    const tiposTentativa = await colunas(applyClient, "nfce_emissao_tentativas");
    evidencias.tiposTentativa = Object.fromEntries(
      ["serie", "numero", "venda_id", "empresa_id", "chave_acesso", "documento_id"]
        .map((nome) => [nome, tiposTentativa.find((col) => col.column_name === nome)]),
    );
    assert.equal(evidencias.tiposTentativa.serie.data_type, "text");
    assert.equal(evidencias.tiposTentativa.numero.data_type, "integer");
    assert.equal(evidencias.tiposTentativa.venda_id.data_type, "integer");
    assert.equal(evidencias.tiposTentativa.empresa_id.data_type, "integer");
    assert.equal(evidencias.tiposTentativa.chave_acesso.data_type, "text");

    const tiposNumeracao = await colunas(applyClient, "nfce_numeracao");
    assert.equal(tiposNumeracao.find((col) => col.column_name === "serie").data_type, "text");
    assert.equal(tiposNumeracao.find((col) => col.column_name === "proximo_numero").data_type, "integer");
    assert.equal(tiposNumeracao.find((col) => col.column_name === "empresa_id").data_type, "integer");

    const fixture = await semear(applyClient);
    pool = new pg.Pool({ connectionString: applyDb.url });
    const repo = criarRepositorioEmissaoNfce65(pool);

    const [caixa1, caixa2] = await Promise.all([
      repo.reservarNumeracao({ empresaId: 1, vendaId: 1, ambiente: "homologacao", serie: "1" }),
      repo.reservarNumeracao({ empresaId: 1, vendaId: 2, ambiente: "homologacao", serie: "1" }),
    ]);
    assert.deepEqual([caixa1.numero, caixa2.numero].sort((a, b) => a - b), [1, 2]);
    evidencias.concorrenciaVendasDistintas = { numeros: [caixa1.numero, caixa2.numero].sort((a, b) => a - b) };

    const mesmaVenda = await Promise.allSettled([
      repo.reservarNumeracao({ empresaId: 1, vendaId: 3, ambiente: "homologacao", serie: "1" }),
      repo.reservarNumeracao({ empresaId: 1, vendaId: 3, ambiente: "homologacao", serie: "1" }),
    ]);
    const docsVenda3 = await applyClient.query(`
      select id, numero, idempotencia_chave from documentos_fiscais
      where venda_id = 3 and tipo = 'nfce' and natureza_emissao = 'oficial'
    `);
    assert.equal(docsVenda3.rows.length, 1);
    evidencias.concorrenciaMesmaVenda = {
      documentos: docsVenda3.rows.length,
      fulfilled: mesmaVenda.filter((item) => item.status === "fulfilled").length,
      rejected: mesmaVenda.filter((item) => item.status === "rejected").length,
      chave: docsVenda3.rows[0].idempotencia_chave,
    };

    const repetida = await repo.reservarNumeracao({ empresaId: 1, vendaId: 1, ambiente: "homologacao", serie: "1" });
    assert.equal(repetida.documentoId, caixa1.documentoId);
    assert.equal(repetida.numero, caixa1.numero);
    assert.equal(repetida.idempotenciaChave, montarChaveIdempotenciaNfce65({ empresaId: 1, vendaId: 1, ambiente: "homologacao" }));
    evidencias.idempotencia = {
      chave: repetida.idempotenciaChave,
      reutilizouDocumento: repetida.documentoId === caixa1.documentoId,
    };

    const xmlAssinado = "<NFe><infNFe Id=\"NFe1\"></infNFe><Signature>FIXTURE</Signature></NFe>";
    await repo.persistirTentativa({
      documentoId: caixa1.documentoId,
      xmlAssinado,
      chaveAcesso: "23261211222333000181650010000000071123456783",
    });
    const tentativa = await applyClient.query(
      "select documento_id, empresa_id, venda_id from nfce_emissao_tentativas where documento_id = $1",
      [caixa1.documentoId],
    );
    assert.equal(tentativa.rows[0].empresa_id, 1);
    assert.equal(tentativa.rows[0].venda_id, 1);

    const mismatchEmpresa = await applyClient.query(`
      INSERT INTO nfce_emissao_tentativas (
        documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
      ) VALUES ($1, 2, 1, 'homologacao', '1', 1, $2, 'pendente')
      RETURNING id, documento_id, empresa_id, venda_id
    `, [caixa1.documentoId, xmlAssinado]);
    evidencias.integridadeEmpresaDivergenteAceita = mismatchEmpresa.rows[0];

    const mismatchVenda = await applyClient.query(`
      INSERT INTO nfce_emissao_tentativas (
        documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
      ) VALUES ($1, 1, 5, 'homologacao', '1', 1, $2, 'pendente')
      RETURNING id, documento_id, empresa_id, venda_id
    `, [caixa1.documentoId, xmlAssinado]);
    evidencias.integridadeVendaDivergenteAceita = mismatchVenda.rows[0];

    await applyClient.query(
      "update nfce_emissao_tentativas set n_recibo = '232000000000001', n_prot = '232000000000099' where id = $1",
      [tentativa.rows[0] ? (await applyClient.query("select id from nfce_emissao_tentativas where documento_id = $1 and empresa_id = 1 and venda_id = 1 order by id limit 1", [caixa1.documentoId])).rows[0].id : 0],
    );
    await assert.rejects(
      () => applyClient.query(
        "update nfce_emissao_tentativas set n_prot = n_recibo where n_recibo is not null and documento_id = $1 and empresa_id = 1 and venda_id = 1",
        [caixa1.documentoId],
      ),
      (error) => /nfce_emissao_tentativas_recibo_protocolo_chk|recibo_protocolo/i.test(String(error.message)),
    );
    evidencias.restricaoReciboProtocoloAtiva = true;

    await applyClient.query(
      "update nfce_emissao_tentativas set n_prot = '135260000000001' where documento_id = $1 and empresa_id = 1 and venda_id = 1",
      [caixa1.documentoId],
    );
    await assert.rejects(
      () => applyClient.query(`
        INSERT INTO nfce_emissao_tentativas (
          documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado, n_prot
        ) VALUES ($1, 1, 2, 'homologacao', '1', 2, $2, 'autorizada', '135260000000001')
      `, [caixa2.documentoId, xmlAssinado]),
      (error) => /nfce_emissao_tentativas_nprot_uidx|duplicate key|chave duplicada/i.test(String(error.message)),
    );
    evidencias.unicidadeProtocolo = true;

    const docsAntesRollbackMaterial = await applyClient.query("select count(*)::int as n from documentos_fiscais");
    await assert.rejects(
      () => applyClient.query(sqlRollback0032),
      (error) => /Rollback 0032 recusado/i.test(String(error.message)),
    );
    const docsDepoisRollbackMaterial = await applyClient.query("select count(*)::int as n from documentos_fiscais");
    assert.equal(docsDepoisRollbackMaterial.rows[0].n, docsAntesRollbackMaterial.rows[0].n);
    evidencias.rollbackComMaterial = {
      recusado: true,
      documentosAntes: docsAntesRollbackMaterial.rows[0].n,
      documentosDepois: docsDepoisRollbackMaterial.rows[0].n,
    };

    await applyClient.query(sql0033);
    const clienteNulo = await applyClient.query(`
      select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'documentos_fiscais' and column_name = 'cliente_id'
    `);
    assert.equal(clienteNulo.rows[0].is_nullable, "YES");
    const reservaSemCliente = await repo.reservarNumeracao({
      empresaId: 1, vendaId: 4, ambiente: "homologacao", serie: "1",
    });
    const docSemCliente = await applyClient.query(
      "select cliente_id, venda_id, idempotencia_chave from documentos_fiscais where id = $1",
      [reservaSemCliente.documentoId],
    );
    assert.equal(docSemCliente.rows[0].cliente_id, null);
    assert.equal(docSemCliente.rows[0].venda_id, 4);
    evidencias.nfceSemClienteApos0033 = {
      documentoId: reservaSemCliente.documentoId,
      clienteId: docSemCliente.rows[0].cliente_id,
      chave: docSemCliente.rows[0].idempotencia_chave,
    };

    await mkdir(resolve(rootDir, "docs/auditoria/nfce65-migration-0032-auditoria-01"), { recursive: true });
    await writeFile(evidenciasPath, `${JSON.stringify(evidencias, null, 2)}\n`);
    t.diagnostic(`bancos descartáveis ${rollbackDb.nome} e ${applyDb.nome}`);
  } finally {
    if (pool) await pool.end();
    try { await rollbackClient.end(); } catch { /* ignore */ }
    try { await applyClient.end(); } catch { /* ignore */ }
    await removerBanco(rollbackDb);
    await removerBanco(applyDb);
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.equal(oficialDepois.banco, "cds_Grafica");
    assert.deepEqual(oficialDepois.journal, oficialAntes.journal);
    assert.equal(oficialDepois.vendas, oficialAntes.vendas);
    assert.equal(oficialDepois.documentos, oficialAntes.documentos);
    assert.deepEqual([...oficialDepois.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
    assert.equal(oficialDepois.colunas.some((col) => col.column_name === "natureza_emissao"), true);
  }
});

test("0032 revisada recusa tentativa divergente e aceita 0033", { timeout: 180000 }, async (t) => {
  const oficialAntes = await snapshotOficial();
  const banco = await criarBancoDescartavel("cds_nfce_0032rv");
  if (!banco.ok) assert.fail(`IMPEDIMENTO: PostgreSQL isolado indisponível. ${banco.reason}`);
  const client = new pg.Client({ connectionString: banco.url });
  let pool;
  try {
    await aplicarSchema(banco.url);
    await client.connect();
    assertNaoOficial((await client.query("select current_database() as n")).rows[0].n);
    await client.query("BEGIN");
    await client.query(sql0032Revisada);
    await client.query("COMMIT");
    await client.query(sqlRollback0032Revisada);
    const tabelasAposRollback = await client.query(`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
    `);
    assert.equal(tabelasAposRollback.rows.length, 0);
    await client.query("BEGIN");
    await client.query(sql0032Revisada);
    await client.query("COMMIT");
    await semear(client);

    pool = new pg.Pool({ connectionString: banco.url });
    const repo = criarRepositorioEmissaoNfce65(pool);
    const reserva = await repo.reservarNumeracao({ empresaId: 1, vendaId: 1, ambiente: "homologacao", serie: "1" });
    const xmlAssinado = "<NFe><infNFe Id=\"NFe1\"></infNFe><Signature>FIXTURE</Signature></NFe>";
    await repo.persistirTentativa({
      documentoId: reserva.documentoId,
      xmlAssinado,
      chaveAcesso: "23261211222333000181650010000000071123456783",
    });

    await assert.rejects(
      () => client.query(`
        INSERT INTO nfce_emissao_tentativas (
          documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
        ) VALUES ($1, 2, 1, 'homologacao', '1', 1, $2, 'pendente')
      `, [reserva.documentoId, xmlAssinado]),
      (error) => /nfce_emissao_tentativas_documento_empresa_fk|foreign key|chave estrangeira/i.test(String(error.message)),
    );
    await assert.rejects(
      () => client.query(`
        INSERT INTO nfce_emissao_tentativas (
          documento_id, empresa_id, venda_id, ambiente, serie, numero, xml_assinado, resultado
        ) VALUES ($1, 1, 5, 'homologacao', '1', 1, $2, 'pendente')
      `, [reserva.documentoId, xmlAssinado]),
      (error) => /nfce_emissao_tentativas_documento_venda_fk|nfce_emissao_tentativas_venda_empresa_fk|foreign key|chave estrangeira/i.test(String(error.message)),
    );

    const tentativaId = (await client.query(
      "select id from nfce_emissao_tentativas where documento_id = $1 order by id limit 1",
      [reserva.documentoId],
    )).rows[0].id;
    await client.query(
      "update nfce_emissao_tentativas set n_recibo = '232000000000001', n_prot = '232000000000001' where id = $1",
      [tentativaId],
    );
    const iguais = await client.query("select n_recibo, n_prot from nfce_emissao_tentativas where id = $1", [tentativaId]);
    assert.equal(iguais.rows[0].n_recibo, iguais.rows[0].n_prot);

    await client.query(sql0033);
    const semCliente = await repo.reservarNumeracao({ empresaId: 1, vendaId: 4, ambiente: "homologacao", serie: "1" });
    const doc = await client.query("select cliente_id from documentos_fiscais where id = $1", [semCliente.documentoId]);
    assert.equal(doc.rows[0].cliente_id, null);

    await assert.rejects(
      () => client.query(sqlRollback0032Revisada),
      (error) => /Rollback 0032 recusado/i.test(String(error.message)),
    );
    t.diagnostic(`banco descartável ${banco.nome}: 0032 revisada validada`);
  } finally {
    if (pool) await pool.end();
    try { await client.end(); } catch { /* ignore */ }
    await removerBanco(banco);
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois.journal, oficialAntes.journal);
    assert.equal(oficialDepois.documentos, oficialAntes.documentos);
    assert.deepEqual([...oficialDepois.tabelasNfce].sort(), ["nfce_emissao_historico", "nfce_emissao_tentativas", "nfce_numeracao"]);
  }
});
