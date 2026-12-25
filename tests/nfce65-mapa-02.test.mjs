/**
 * CG-NFCE-MAPA-02 — mecanismo de aprovação formal do mapa.
 * PostgreSQL descartável. Sem cds_Grafica, sem migration oficial e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  MAPA_TPAG_CDS_SISTEMAS_NFCE65,
  VERSAO_MAPA_PAGAMENTOS_NFCE65,
  aprovarMapaPagamentosNfce65,
  consultarHistoricoAprovacaoMapaNfce65,
  consultarMapaPagamentosPersistidoNfce65,
  exigirMapaPagamentosAprovado,
  gerarXmlNfce65,
  mapaPagamentosEstaAprovadoNfce65,
  validarPreEmissaoNfce65,
  validarXsdEtapaBNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
const officialUrl = process.env.DATABASE_URL || null;
const sql0034 = await readFile(resolve(rootDir, "docs/auditoria/nfce65-mapa-02/0034_cg_nfce_mapa_pagamento_aprovacao.sql"), "utf8");

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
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
    const vendas = await client.query("select count(*)::int as n from vendas");
    const docs = await client.query("select count(*)::int as n from documentos_fiscais");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    const tabela = await client.query(`
      select 1 from information_schema.tables
       where table_schema = 'public' and table_name = 'nfce_mapa_pagamento_aprovacoes'
    `);
    await client.query("ROLLBACK");
    return {
      banco: db.rows[0].n,
      vendas: vendas.rows[0].n,
      documentos: docs.rows[0].n,
      journal: journal.rows.map((row) => row.migration_name),
      tabelaAprovacao: tabela.rows.length > 0,
    };
  } finally {
    await client.end();
  }
}

async function criarBancoDescartavel() {
  const adminUrl = urlAdminLocal();
  if (!adminUrl) throw new Error("Sem credencial local para criar banco PostgreSQL descartável.");
  const parsed = new URL(adminUrl);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("host não local — CREATE DATABASE recusado.");
  }
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const databaseName = `cds_nfce_mapa02_${randomBytes(6).toString("hex")}`;
  assert.notEqual(databaseName, "cds_Grafica");
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${databaseName}`;
  return { url: testUrl.toString(), nome: databaseName, admin };
}

async function removerBanco(provisionado) {
  if (!provisionado) return;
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

const atorAdmin = {
  usuarioId: 1,
  empresaId: 1,
  identificacao: "Admin Teste <admin@mapa02.test>",
  perfil: "admin",
};

const atorOperador = {
  usuarioId: 2,
  empresaId: 1,
  identificacao: "Operador Teste <operador@mapa02.test>",
  perfil: "operador",
};

function pedidoAprovacao(extra = {}) {
  return {
    ator: atorAdmin,
    decisaoAutorizada: true,
    fonteAprovacao: "fixture-mapa-02-teste",
    versaoConferida: VERSAO_MAPA_PAGAMENTOS_NFCE65,
    codigosConferidos: { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 },
    ...extra,
  };
}

test("mecanismo de aprovação formal do mapa em banco descartável", async () => {
  const oficialAntes = await snapshotOficial();
  if (oficialAntes) {
    assert.equal(oficialAntes.banco, "cds_Grafica");
    assert.equal(oficialAntes.tabelaAprovacao, false);
  }

  const provisionado = await criarBancoDescartavel();
  const pool = new pg.Pool({ connectionString: provisionado.url });
  try {
    await aplicarSchema(provisionado.url);
    const client = await pool.connect();
    try {
      await client.query(sql0034);
      await client.query(`INSERT INTO empresas (razao_social, cnpj, uf) VALUES ('CDS MAPA 02', '11222333000181', 'CE')`);
      await client.query(`
        INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil)
        VALUES
          (1, 'Admin Teste', 'admin@mapa02.test', 'hash', 'admin'),
          (1, 'Operador Teste', 'operador@mapa02.test', 'hash', 'operador')
      `);
    } finally {
      client.release();
    }

    const ausente = await consultarMapaPagamentosPersistidoNfce65(pool, 1);
    assert.equal(ausente.aprovado, false);
    assert.equal(mapaPagamentosEstaAprovadoNfce65(ausente), false);
    assert.throws(
      () => validarPreEmissaoNfce65(pedidoXmlFixture({ mapaPagamentos: ausente })),
      (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_NAO_APROVADO",
    );

    await assert.rejects(
      () => aprovarMapaPagamentosNfce65({ pool, ...pedidoAprovacao({ ator: atorOperador }) }),
      (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_NAO_AUTORIZADO",
    );
    await assert.rejects(
      () => aprovarMapaPagamentosNfce65({ pool, ...pedidoAprovacao({ decisaoAutorizada: false }) }),
      (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_NAO_AUTORIZADO",
    );
    await assert.rejects(
      () => aprovarMapaPagamentosNfce65({ pool, ...pedidoAprovacao({ ator: null }) }),
      (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_NAO_AUTORIZADO",
    );

    const aprovado = await aprovarMapaPagamentosNfce65({ pool, ...pedidoAprovacao() });
    assert.equal(aprovado.aprovado, true);
    assert.equal(aprovado.fonteAprovacao, "fixture-mapa-02-teste");
    assert.ok(aprovado.aprovadoEm);
    assert.equal(aprovado.responsavelIdentificacao, atorAdmin.identificacao);
    assert.equal(aprovado.versaoMapa, VERSAO_MAPA_PAGAMENTOS_NFCE65);
    assert.deepEqual(aprovado.codigos, MAPA_TPAG_CDS_SISTEMAS_NFCE65);

    const consultado = await consultarMapaPagamentosPersistidoNfce65(pool, 1);
    assert.equal(consultado.aprovado, true);
    assert.equal(consultado.fonteAprovacao, "fixture-mapa-02-teste");
    assert.equal(consultado.aprovadoEm, aprovado.aprovadoEm);
    assert.deepEqual(consultado.codigos, {
      Dinheiro: "01",
      PIX: "17",
      "Cartão de débito": "04",
      "Cartão de crédito": "03",
      "A Prazo": "99",
    });

    await assert.rejects(
      () => aprovarMapaPagamentosNfce65({ pool, ...pedidoAprovacao({ versaoConferida: "0".repeat(64) }) }),
      (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_VERSAO_DIVERGENTE",
    );
    await assert.rejects(
      () => aprovarMapaPagamentosNfce65({
        pool,
        ...pedidoAprovacao({
          codigosConferidos: { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65, PIX: "20" },
        }),
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_CODIGOS_ALTERADOS",
    );

    const segundo = await aprovarMapaPagamentosNfce65({
      pool,
      ...pedidoAprovacao({ fonteAprovacao: "fixture-mapa-02-teste-2" }),
    });
    const historico = await consultarHistoricoAprovacaoMapaNfce65(pool, 1);
    assert.equal(historico.length, 2);
    assert.equal(historico[0].vigente, false);
    assert.equal(historico[1].vigente, true);
    assert.equal(historico[1].id, segundo.id);

    await pool.query(
      `UPDATE nfce_mapa_pagamento_aprovacoes
          SET vigente = false
        WHERE empresa_id = 1 AND vigente = true`,
    );
    await pool.query(
      `INSERT INTO nfce_mapa_pagamento_aprovacoes (
          empresa_id, aprovado, aprovado_em, fonte_aprovacao,
          responsavel_usuario_id, responsavel_identificacao, versao_mapa, codigos, vigente
        ) VALUES (1, true, now(), 'tamper', 1, 'Admin Teste', $1, $2::jsonb, true)`,
      [VERSAO_MAPA_PAGAMENTOS_NFCE65, JSON.stringify({ ...MAPA_TPAG_CDS_SISTEMAS_NFCE65, PIX: "20" })],
    );
    const adulterado = await consultarMapaPagamentosPersistidoNfce65(pool, 1);
    assert.equal(adulterado.aprovado, false);

    await pool.query(
      `UPDATE nfce_mapa_pagamento_aprovacoes SET vigente = false WHERE empresa_id = 1 AND vigente = true`,
    );
    const concorrentes = await Promise.allSettled([
      aprovarMapaPagamentosNfce65({ pool, ...pedidoAprovacao({ fonteAprovacao: "concorrente-a" }) }),
      aprovarMapaPagamentosNfce65({ pool, ...pedidoAprovacao({ fonteAprovacao: "concorrente-b" }) }),
    ]);
    assert.equal(concorrentes.filter((item) => item.status === "fulfilled").length, 2);
    const vigentes = await pool.query(
      `SELECT count(*)::int AS n FROM nfce_mapa_pagamento_aprovacoes WHERE empresa_id = 1 AND vigente = true`,
    );
    assert.equal(vigentes.rows[0].n, 1);

    const mapaFixture = {
      aprovado: true,
      aprovadoEm: "2026-12-25",
      fonteAprovacao: "fixture-mapa-02-xml",
      codigos: { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 },
    };
    const xml = gerarXmlNfce65(pedidoXmlFixture({ mapaPagamentos: mapaFixture }), reservaHomologacao);
    assert.match(xml.xml, /<tPag>01<\/tPag>/);
    const xsd = validarXsdEtapaBNfce65(xml.xml);
    assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
    exigirMapaPagamentosAprovado(mapaFixture, [{ formaPagamento: "Dinheiro", valor: "10.00" }]);

    const acoes = await readFile(resolve(rootDir, "src/app/configuracoes-avancadas/actions.ts"), "utf8");
    const operacional = await readFile(resolve(rootDir, "src/app/(app)/configuracoes/actions.ts"), "utf8");
    const pdv = await readFile(resolve(rootDir, "src/lib/pdv-transmissao-fiscal.ts"), "utf8");
    assert.match(acoes, /A aprovação do mapa de pagamentos não pode ser alterada pela configuração comum/);
    assert.match(operacional, /A aprovação do mapa de pagamentos não pode ser alterada pela configuração comum/);
    assert.match(pdv, /consultarMapaPagamentosPersistidoNfce65/);
    assert.equal(pdv.includes("localStorage"), false);
    assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  } finally {
    await pool.end();
    await removerBanco(provisionado);
  }

  const oficialDepois = await snapshotOficial();
  if (oficialAntes && oficialDepois) {
    assert.deepEqual(oficialDepois, oficialAntes);
    assert.equal(oficialDepois.tabelaAprovacao, false);
    assert.equal(oficialDepois.journal.at(-1), "0033_cg_nfce_cliente_id_anulavel.sql");
  }
});
