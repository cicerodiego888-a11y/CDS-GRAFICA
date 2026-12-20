/**
 * CG-INSTALACAO-04 — Gate de inicialização do serviço (somente leitura).
 * Ativado quando CDS_REQUIRE_DB_READY=1 (WinSW). Dev local sem a flag não exige READY.
 */

import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { describeDatabaseUrlPresence, redactSecrets } from "../server/lib/redact.mjs";
import {
  APP_ROLE,
  lerDatabaseUrlDoEnv,
} from "./postgres-provision.mjs";
import {
  caminhoReady,
  interpretarSaidaCheck,
  exigirCheckPronto,
  lerMarcadorReady,
} from "./orchestrate.mjs";
import { avaliarPoliticaIdentidade } from "./install-identity.mjs";

const { Client } = pg;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function gateAtivoNoAmbiente(env = process.env) {
  return String(env.CDS_REQUIRE_DB_READY || "").trim() === "1";
}

export function validarEstruturaMarcador(marker) {
  if (!marker || typeof marker !== "object") {
    return { ok: false, codigo: "READY_AUSENTE", message: "Marcador READY ausente ou ilegível." };
  }
  if (marker.status !== "ready") {
    return { ok: false, codigo: "READY_INVALIDO", message: "Marcador READY com status inválido." };
  }
  if (marker.migrationsPending !== 0) {
    return {
      ok: false,
      codigo: "MIGRATIONS_PENDENTES",
      message: `Marcador indica migrations pendentes=${marker.migrationsPending}.`,
    };
  }
  for (const campo of ["database", "host", "port", "appRole", "schema"]) {
    if (marker[campo] == null || marker[campo] === "") {
      return { ok: false, codigo: "READY_INVALIDO", message: `Marcador READY sem campo ${campo}.` };
    }
  }
  if (marker.appRole !== APP_ROLE) {
    return {
      ok: false,
      codigo: "IDENTIDADE_INCOMPATIVEL",
      message: `Role do marcador (${marker.appRole}) difere de ${APP_ROLE}.`,
    };
  }
  return { ok: true };
}

export function compararIdentidadeMarcadorComUrl(marker, databaseUrl) {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return { ok: false, codigo: "DATABASE_URL_INVALIDA", message: "DATABASE_URL inválida." };
  }
  const user = decodeURIComponent(parsed.username);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const host = parsed.hostname;
  const port = Number(parsed.port || 5432);

  if (user !== APP_ROLE) {
    return {
      ok: false,
      codigo: "IDENTIDADE_INCOMPATIVEL",
      message: `Conexão efetiva não usa a role ${APP_ROLE}.`,
    };
  }
  if (user !== marker.appRole || database !== marker.database) {
    return {
      ok: false,
      codigo: "IDENTIDADE_INCOMPATIVEL",
      message: "Identidade database/role do marcador diverge da conexão efetiva.",
    };
  }
  if (host !== marker.host || port !== Number(marker.port)) {
    return {
      ok: false,
      codigo: "IDENTIDADE_INCOMPATIVEL",
      message: "Host/porta do marcador divergem da conexão efetiva.",
    };
  }
  return { ok: true, parsed: { host, port, database, user } };
}

export async function verificarConectividadeSomenteLeitura(databaseUrl, deps = {}) {
  if (typeof deps.connect === "function") {
    return deps.connect(databaseUrl);
  }
  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 8_000 });
  try {
    await client.connect();
    await client.query("SELECT 1 AS ok");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      codigo: "BANCO_INACESSIVEL",
      message: redactSecrets(`PostgreSQL inacessível: ${error.message}`),
    };
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
  }
}

async function lerComentarioBancoServico(databaseUrl, deps = {}) {
  if (typeof deps.lerComentarioBanco === "function") {
    return deps.lerComentarioBanco(databaseUrl);
  }
  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 8_000 });
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const consulta = await client.query(`
      SELECT current_database() AS database,
             current_user AS usuario,
             COALESCE(shobj_description(d.oid, 'pg_database'), '') AS comment
      FROM pg_database d
      WHERE d.datname = current_database()
    `);
    await client.query("ROLLBACK");
    return { ok: true, ...consulta.rows[0] };
  } catch (error) {
    return {
      ok: false,
      codigo: "BANCO_INACESSIVEL",
      message: redactSecrets(`PostgreSQL inacessível: ${error.message}`),
    };
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
  }
}

export async function verificarInstallIdDoServico(marker, databaseUrl, runtimeDir, deps = {}) {
  if (typeof deps.verificarInstallId === "function") {
    return deps.verificarInstallId(marker, databaseUrl, runtimeDir);
  }

  const identidade = await lerComentarioBancoServico(databaseUrl, deps);
  if (identidade.ok === false) return identidade;

  if (identidade.database && identidade.database !== marker.database) {
    return {
      ok: false,
      codigo: "IDENTIDADE_INCOMPATIVEL",
      message: "Banco ou usuário conectado diverge da instalação pronta.",
    };
  }
  if (identidade.usuario && identidade.usuario !== marker.appRole) {
    return {
      ok: false,
      codigo: "IDENTIDADE_INCOMPATIVEL",
      message: "Banco ou usuário conectado diverge da instalação pronta.",
    };
  }

  const politica = avaliarPoliticaIdentidade({
    marker,
    runtimeDir,
    comment: identidade.comment || "",
    database: identidade.database || marker.database,
  });
  if (!politica.ok) {
    return {
      ok: false,
      codigo: "IDENTIDADE_INCOMPATIVEL",
      message: politica.message,
    };
  }
  return { ok: true, modo: politica.modo };
}

export function verificarMigrationsPendentesViaCheck(databaseUrl, deps = {}) {
  if (typeof deps.runCheck === "function") {
    return deps.runCheck(databaseUrl);
  }
  const result = spawnSync(
    process.execPath,
    [resolve(root, "scripts/db/bootstrap.mjs"), "--check", "--schema", "public"],
    {
      cwd: root,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: "utf8",
      windowsHide: true,
    },
  );
  if (result.status !== 0) {
    return {
      ok: false,
      codigo: "CHECK_FALHOU",
      message: redactSecrets(
        `db:check falhou (exit ${result.status}): ${(result.stderr || result.stdout || "").slice(0, 300)}`,
      ),
    };
  }
  try {
    const parsed = interpretarSaidaCheck(result.stdout || "");
    exigirCheckPronto(parsed);
    if (parsed.pendentes !== 0) {
      return {
        ok: false,
        codigo: "MIGRATIONS_PENDENTES",
        message: `Migrations pendentes=${parsed.pendentes}.`,
      };
    }
    return { ok: true, check: parsed };
  } catch (error) {
    return {
      ok: false,
      codigo: "MIGRATIONS_PENDENTES",
      message: redactSecrets(error.message),
    };
  }
}

/**
 * Validação completa para start do serviço. Somente leitura. Sem provision/migrations write.
 */
export async function validarReadyParaServico(opcoes = {}, deps = {}) {
  const runtimeDir = resolve(opcoes.runtimeDir || resolve(root, "runtime"));
  const envPath = resolve(opcoes.envPath || resolve(root, ".env.local"));
  const env = opcoes.env || process.env;

  if (!gateAtivoNoAmbiente(env)) {
    return { ok: true, skipped: true, reason: "CDS_REQUIRE_DB_READY não ativo (dev local)." };
  }

  let marker;
  try {
    marker = typeof deps.lerMarcador === "function"
      ? deps.lerMarcador(runtimeDir)
      : lerMarcadorReady(runtimeDir);
  } catch (error) {
    return { ok: false, codigo: "READY_INVALIDO", message: redactSecrets(error.message) };
  }
  if (!marker) {
    const path = caminhoReady(runtimeDir);
    if (!existsSync(path)) {
      return {
        ok: false,
        codigo: "READY_AUSENTE",
        message: "runtime/install-ready.json ausente. Execute pnpm db:install antes de iniciar o serviço.",
      };
    }
    return {
      ok: false,
      codigo: "READY_INVALIDO",
      message: "Marcador READY presente mas inválido (status/pendentes).",
    };
  }

  const estrutura = validarEstruturaMarcador(marker);
  if (!estrutura.ok) return estrutura;

  let databaseUrl = opcoes.databaseUrl || env.DATABASE_URL || null;
  if (!databaseUrl && existsSync(envPath)) {
    databaseUrl = lerDatabaseUrlDoEnv(readFileSync(envPath, "utf8"));
  }
  if (!databaseUrl) {
    return {
      ok: false,
      codigo: "DATABASE_URL_AUSENTE",
      message: "DATABASE_URL da aplicação ausente para validar o READY.",
    };
  }

  const identidade = compararIdentidadeMarcadorComUrl(marker, databaseUrl);
  if (!identidade.ok) return identidade;

  const conn = await verificarConectividadeSomenteLeitura(databaseUrl, deps);
  if (!conn.ok) return conn;

  const vinculo = await verificarInstallIdDoServico(marker, databaseUrl, runtimeDir, deps);
  if (!vinculo.ok) return vinculo;

  if (opcoes.skipMigrationCheck !== true) {
    const mig = verificarMigrationsPendentesViaCheck(databaseUrl, deps);
    if (!mig.ok) return mig;
  }

  return {
    ok: true,
    marker,
    databaseSummary: describeDatabaseUrlPresence(databaseUrl).summary,
  };
}
