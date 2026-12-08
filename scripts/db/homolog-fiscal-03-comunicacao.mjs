/**
 * Homologação controlada e reversível da comunicação fiscal (CG-FISCAL-03) em cds_grafica.
 * Aplica migration 0016 se necessário, valida isolamento homologação×produção e faz cleanup.
 * Não transmite à SEFAZ. Não grava segredos reais.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";
import { Client } from "pg";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });

const CNPJ_TESTE = "11222333000181";
const MARKER = "CG-FISCAL-03-HOMOLOG-NAO-SEFAZ";

function assertOfficial(databaseUrl) {
  if (!databaseUrl) throw new Error("DATABASE_URL ausente");
  const parsed = new URL(databaseUrl);
  const db = parsed.pathname.replace(/^\//, "");
  if (db !== "cds_grafica") throw new Error(`Homologação recusada: banco é ${db}, esperado cds_grafica`);
  return db;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  assertOfficial(databaseUrl);

  const report = {
    ok: false,
    database: null,
    migration: { applied: false, alreadyPresent: false, journal: false },
    steps: [],
    cleanup: { ok: false },
  };

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    const identity = await client.query(
      "SELECT current_database() AS db, current_user AS usr",
    );
    report.database = identity.rows[0].db;
    if (report.database !== "cds_grafica") {
      throw new Error("current_database() não é cds_grafica");
    }
    report.steps.push({ step: "identity", ...identity.rows[0] });

    const sqlPath = path.resolve("src/db/migrations/0016_fiscal_comunicacao_ambientes.sql");
    const sql = await readFile(sqlPath, "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");

    const ambienteExists = (
      await client.query("SELECT to_regclass('public.fiscal_ambiente_comunicacao') AS t")
    ).rows[0].t;
    const eventosExists = (
      await client.query("SELECT to_regclass('public.fiscal_comunicacao_eventos') AS t")
    ).rows[0].t;

    if (!ambienteExists || !eventosExists) {
      await client.query("BEGIN");
      await client.query(sql);
      const journalExists = (
        await client.query("SELECT to_regclass('public.cds_schema_migrations') AS t")
      ).rows[0].t;
      if (journalExists) {
        await client.query(
          `INSERT INTO cds_schema_migrations (migration_name, sha256)
           VALUES ($1, $2)
           ON CONFLICT (migration_name) DO NOTHING`,
          ["0016_fiscal_comunicacao_ambientes.sql", checksum],
        );
        report.migration.journal = true;
      }
      await client.query("COMMIT");
      report.migration.applied = true;
    } else {
      report.migration.alreadyPresent = true;
      const journalExists = (
        await client.query("SELECT to_regclass('public.cds_schema_migrations') AS t")
      ).rows[0].t;
      if (journalExists) {
        await client.query(
          `INSERT INTO cds_schema_migrations (migration_name, sha256)
           VALUES ($1, $2)
           ON CONFLICT (migration_name) DO NOTHING`,
          ["0016_fiscal_comunicacao_ambientes.sql", checksum],
        );
        report.migration.journal = true;
      }
    }
    report.steps.push({ step: "migration", ...report.migration });

    const beforeAmbiente = await client.query(
      "SELECT count(*)::int AS c FROM fiscal_ambiente_comunicacao WHERE parametros->>'marker' = $1",
      [MARKER],
    );
    const beforeEventos = await client.query(
      "SELECT count(*)::int AS c FROM fiscal_comunicacao_eventos WHERE detalhes->>'marker' = $1",
      [MARKER],
    );
    if (beforeAmbiente.rows[0].c > 0 || beforeEventos.rows[0].c > 0) {
      throw new Error("Resíduos de homologação anterior detectados; abortando.");
    }

    await client.query(
      `INSERT INTO fiscal_ambiente_comunicacao
        (ambiente, uf, cnpj_instalacao, urls, modelo_documento, versao_leiaute, timeout_ms, parametros)
       VALUES
        ('homologacao', 'SP', $1, $2::jsonb, '55', '4.00', 8000, $3::jsonb),
        ('producao', 'SP', $1, $4::jsonb, '55', '4.00', 12000, $5::jsonb)`,
      [
        CNPJ_TESTE,
        JSON.stringify({
          statusServico: "https://127.0.0.1:9/homologacao/status",
          autorizacao: "https://127.0.0.1:9/homologacao/autorizacao",
        }),
        JSON.stringify({ marker: MARKER, lado: "homologacao" }),
        JSON.stringify({
          statusServico: "https://127.0.0.1:9/producao/status",
          autorizacao: "https://127.0.0.1:9/producao/autorizacao",
        }),
        JSON.stringify({ marker: MARKER, lado: "producao" }),
      ],
    );
    report.steps.push({ step: "insert_ambientes", ok: true });

    const rows = await client.query(
      `SELECT ambiente, uf, cnpj_instalacao, urls, timeout_ms, parametros
       FROM fiscal_ambiente_comunicacao
       WHERE parametros->>'marker' = $1
       ORDER BY ambiente`,
      [MARKER],
    );
    if (rows.rowCount !== 2) throw new Error("Esperado 2 ambientes de teste");
    const homolog = rows.rows.find((r) => r.ambiente === "homologacao");
    const producao = rows.rows.find((r) => r.ambiente === "producao");
    if (!homolog || !producao) throw new Error("Ambientes incompletos");
    if (homolog.urls.statusServico === producao.urls.statusServico) {
      throw new Error("URLs de homologação e produção não podem coincidir");
    }
    if (homolog.timeout_ms === producao.timeout_ms) {
      throw new Error("Timeouts devem ser independentes por ambiente");
    }
    if (homolog.cnpj_instalacao !== CNPJ_TESTE || producao.cnpj_instalacao !== CNPJ_TESTE) {
      throw new Error("CNPJ de instalação divergente");
    }
    report.steps.push({
      step: "separacao_ambientes",
      ok: true,
      homologUrl: homolog.urls.statusServico,
      producaoUrl: producao.urls.statusServico,
      timeouts: { homologacao: homolog.timeout_ms, producao: producao.timeout_ms },
    });

    let misturou = false;
    try {
      await client.query(
        `INSERT INTO fiscal_ambiente_comunicacao
          (ambiente, uf, cnpj_instalacao, urls, modelo_documento, versao_leiaute, timeout_ms, parametros)
         VALUES ('homologacao', 'RJ', $1, '{}'::jsonb, '55', '4.00', 5000, $2::jsonb)`,
        [CNPJ_TESTE, JSON.stringify({ marker: MARKER, lado: "dup" })],
      );
      misturou = true;
    } catch {
      misturou = false;
    }
    if (misturou) throw new Error("PK por ambiente deveria impedir duplicata de homologação");
    report.steps.push({ step: "pk_ambiente_unica", ok: true });

    await client.query(
      `INSERT INTO fiscal_comunicacao_eventos
        (ambiente, endpoint, resultado, codigo_erro, mensagem, http_status, duracao_ms, detalhes)
       VALUES
        ('homologacao', 'statusServico', 'sucesso', NULL, 'ok-homolog', 200, 12, $1::jsonb),
        ('producao', 'statusServico', 'falha', 'TIMEOUT', 'timeout-prod', NULL, 12000, $2::jsonb)`,
      [
        JSON.stringify({ marker: MARKER, ambiente: "homologacao" }),
        JSON.stringify({ marker: MARKER, ambiente: "producao" }),
      ],
    );

    const eventos = await client.query(
      `SELECT ambiente, resultado, codigo_erro, mensagem, detalhes
       FROM fiscal_comunicacao_eventos
       WHERE detalhes->>'marker' = $1
       ORDER BY ambiente`,
      [MARKER],
    );
    if (eventos.rowCount !== 2) throw new Error("Eventos de auditoria incompletos");
    const msgs = eventos.rows.map((r) => r.mensagem).join("|");
    if (/senha|privateKey|CSC|pfx|certificado\.bin/i.test(msgs)) {
      throw new Error("Mensagens de auditoria contêm indício de segredo");
    }
    report.steps.push({
      step: "eventos_auditoria",
      ok: true,
      ambientes: eventos.rows.map((r) => r.ambiente),
    });

    report.ok = true;
  } catch (error) {
    report.ok = false;
    report.error = error.message;
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
  } finally {
    try {
      const delEventos = await client.query(
        `DELETE FROM fiscal_comunicacao_eventos WHERE detalhes->>'marker' = $1`,
        [MARKER],
      );
      const delAmbientes = await client.query(
        `DELETE FROM fiscal_ambiente_comunicacao WHERE parametros->>'marker' = $1`,
        [MARKER],
      );
      const leftEventos = await client.query(
        `SELECT count(*)::int AS c FROM fiscal_comunicacao_eventos WHERE detalhes->>'marker' = $1`,
        [MARKER],
      );
      const leftAmbientes = await client.query(
        `SELECT count(*)::int AS c FROM fiscal_ambiente_comunicacao WHERE parametros->>'marker' = $1`,
        [MARKER],
      );
      const totalAmbientes = await client.query(
        "SELECT count(*)::int AS c FROM fiscal_ambiente_comunicacao",
      );
      const totalEventos = await client.query(
        "SELECT count(*)::int AS c FROM fiscal_comunicacao_eventos",
      );
      report.cleanup = {
        ok: leftEventos.rows[0].c === 0 && leftAmbientes.rows[0].c === 0,
        deletedEventos: delEventos.rowCount,
        deletedAmbientes: delAmbientes.rowCount,
        leftMarkerEventos: leftEventos.rows[0].c,
        leftMarkerAmbientes: leftAmbientes.rows[0].c,
        totalAmbientes: totalAmbientes.rows[0].c,
        totalEventos: totalEventos.rows[0].c,
      };
    } catch (cleanupError) {
      report.cleanup = { ok: false, error: cleanupError.message };
    }
    await client.end();
  }

  console.log(JSON.stringify(report, null, 2));
  if (!report.ok || !report.cleanup.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message }));
  process.exit(1);
});
