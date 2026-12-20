/**
 * CG-DB-BOOTSTRAP-05 — validação somente leitura do banco no start desktop.
 * Não aplica migration, não altera journal, schema ou READY.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { redactSecrets } from "../server/lib/redact.mjs";
import { interpretarSaidaCheck } from "../install/orchestrate.mjs";
import { avaliarPoliticaIdentidade } from "../install/install-identity.mjs";

const { Client } = pg;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function parseArgs(argv) {
  let envFile = null;
  let runtimeDir = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--env-file") envFile = argv[++i];
    else if (argv[i] === "--runtime-dir") runtimeDir = argv[++i];
  }
  return {
    envFile: resolve(envFile || resolve(root, ".env.local")),
    runtimeDir: resolve(runtimeDir || resolve(root, "runtime")),
  };
}

function lerUrlDoEnvFile(envPath) {
  if (!existsSync(envPath)) return null;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*DATABASE_URL\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[1].trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value || null;
  }
  return null;
}

function resultado(ok, code, message, extra = {}) {
  return { ok, code, message: redactSecrets(message), ...extra };
}

function lerMarcador(runtimeDir) {
  const readyPath = resolve(runtimeDir, "install-ready.json");
  if (!existsSync(readyPath)) {
    return resultado(
      false,
      "READY_AUSENTE",
      "Banco ainda não marcado como pronto (install-ready.json ausente). Execute pnpm db:install.",
    );
  }
  try {
    const raw = readFileSync(readyPath, "utf8");
    if (/password|DATABASE_URL|postgresql:\/\//i.test(raw)) {
      return resultado(false, "READY_INVALIDO", "Marcador READY contém dados sensíveis e foi recusado.");
    }
    const marker = JSON.parse(raw);
    if (marker.status !== "ready" || Number(marker.migrationsPending) !== 0) {
      return resultado(false, "READY_INVALIDO", "Marcador READY inválido. Reexecute a instalação controlada.");
    }
    if (!marker.database || !marker.appRole) {
      return resultado(false, "READY_INVALIDO", "Marcador READY sem identidade do banco provisionado.");
    }
    return { ok: true, marker };
  } catch {
    return resultado(false, "READY_INVALIDO", "Marcador READY ilegível. Reexecute pnpm db:install.");
  }
}

function classificarFalhaCheck(stdout, stderr) {
  const texto = `${stdout || ""}\n${stderr || ""}`;
  if (/Journal de migrations inconsistente/i.test(texto)) {
    return resultado(
      false,
      "CHECKSUM_DIVERGENTE",
      "Checksum de migration divergente. A inicialização foi bloqueada. É necessária atualização controlada, mediante autorização do Product Owner.",
    );
  }
  if (/Validacao estrutural falhou|ausente|tipo=|nulabilidade=|default=/i.test(texto)) {
    return resultado(
      false,
      "ESTRUTURA_INCOMPATIVEL",
      "Estrutura física incompleta ou incompatível. A inicialização foi bloqueada. É necessária atualização controlada, mediante autorização do Product Owner.",
    );
  }
  if (/sem journal|instalacao legada|Journal encontrado sem/i.test(texto)) {
    return resultado(
      false,
      "JOURNAL_AUSENTE",
      "Journal de migrations ausente ou inconsistente. A inicialização foi bloqueada.",
    );
  }
  return resultado(
    false,
    "CHECK_FALHOU",
    `Validação estrutural falhou. ${redactSecrets((stderr || stdout || "db:check recusou o banco.").slice(0, 280))}`,
  );
}

export async function validarBancoParaStartDesktop(opcoes = {}) {
  const envFile = resolve(opcoes.envFile || opcoes.envPath || resolve(root, ".env.local"));
  const runtimeDir = resolve(opcoes.runtimeDir || resolve(root, "runtime"));

  if (!existsSync(envFile)) {
    return resultado(false, "ENV_AUSENTE", "Arquivo de ambiente do servidor ausente.");
  }
  const databaseUrl = lerUrlDoEnvFile(envFile);
  if (!databaseUrl) {
    return resultado(false, "URL_AUSENTE", "Conexão com o banco local não configurada.");
  }

  const marcador = lerMarcador(runtimeDir);
  if (!marcador.ok) return marcador;
  const marker = marcador.marker;

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return resultado(false, "URL_AUSENTE", "DATABASE_URL inválida.");
  }
  const urlDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const urlUser = decodeURIComponent(parsed.username || "");
  if (urlDatabase !== marker.database) {
    return resultado(
      false,
      "BANCO_DIVERGENTE",
      `Banco da configuração (${urlDatabase || "ausente"}) difere do banco provisionado (${marker.database}).`,
    );
  }
  if (urlUser && marker.appRole && urlUser !== marker.appRole) {
    return resultado(
      false,
      "BANCO_DIVERGENTE",
      "Usuário da conexão difere do usuário provisionado para esta instalação.",
    );
  }

  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 5_000 });
  let identidade;
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const consulta = await client.query(`
      SELECT current_database() AS database,
             current_user AS usuario,
             current_schema() AS schema,
             current_setting('transaction_read_only') AS somente_leitura,
             COALESCE(shobj_description(d.oid, 'pg_database'), '') AS comment
      FROM pg_database d
      WHERE d.datname = current_database()
    `);
    identidade = consulta.rows[0];
    await client.query("ROLLBACK");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return resultado(
      false,
      "PG_INACESSIVEL",
      `PostgreSQL local inacessível. Inicie o serviço PostgreSQL e tente novamente. (${detail.slice(0, 160)})`,
    );
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
  }

  if (!identidade?.database || identidade.somente_leitura !== "on") {
    return resultado(false, "CHECK_FALHOU", "Falha ao identificar o banco conectado em modo somente leitura.");
  }
  if (identidade.database !== marker.database) {
    return resultado(
      false,
      "BANCO_DIVERGENTE",
      `Banco conectado (${identidade.database}) difere do banco provisionado (${marker.database}).`,
    );
  }
  if (identidade.usuario !== marker.appRole) {
    return resultado(
      false,
      "BANCO_DIVERGENTE",
      "Usuário conectado difere do usuário provisionado para esta instalação.",
    );
  }
  if (marker.schema && identidade.schema && identidade.schema !== marker.schema) {
    return resultado(
      false,
      "BANCO_DIVERGENTE",
      `Schema conectado (${identidade.schema}) difere do schema provisionado (${marker.schema}).`,
    );
  }
  const politica = avaliarPoliticaIdentidade({
    marker,
    runtimeDir,
    comment: identidade.comment,
    database: identidade.database,
  });
  if (!politica.ok) {
    return resultado(
      false,
      "BANCO_DIVERGENTE",
      politica.message,
    );
  }

  const check = spawnSync(
    process.execPath,
    [resolve(root, "scripts/db/bootstrap.mjs"), "--check", "--schema", marker.schema || "public"],
    {
      cwd: root,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: "utf8",
      timeout: 60_000,
      windowsHide: true,
    },
  );
  if (check.error) {
    return resultado(false, "CHECK_FALHOU", `Falha ao executar a validação estrutural: ${check.error.message}`);
  }
  if (check.status !== 0) {
    return classificarFalhaCheck(check.stdout, check.stderr);
  }

  const saida = `${check.stdout || ""}\n${check.stderr || ""}`;
  if (!saida.includes(`database=${identidade.database}`)) {
    return resultado(false, "BANCO_DIVERGENTE", "A validação não confirmou o banco conectado.");
  }
  if (/vazio;\s*pronto para bootstrap|instalacao legada|inexistente;\s*pronto para bootstrap/i.test(saida)) {
    return resultado(
      false,
      "JOURNAL_AUSENTE",
      "Journal de migrations ausente. A inicialização foi bloqueada. O sistema não cria journal automaticamente.",
    );
  }

  const parsedCheck = interpretarSaidaCheck(check.stdout || "");
  if (parsedCheck.pendentes == null) {
    return resultado(false, "CHECK_FALHOU", "A validação não informou a quantidade de migrations pendentes.");
  }
  if (parsedCheck.pendentes !== 0) {
    return resultado(
      false,
      "MIGRATIONS_PENDENTES",
      `Há ${parsedCheck.pendentes} migration(s) pendente(s). É necessária uma atualização controlada, mediante autorização do Product Owner. O sistema não aplica migrations automaticamente.`,
    );
  }
  if (!/estrutura=ok/.test(saida) || !parsedCheck.inicializado) {
    return resultado(
      false,
      "ESTRUTURA_INCOMPATIVEL",
      "Pós-check estrutural não confirmou o banco. A inicialização foi bloqueada.",
    );
  }

  return resultado(true, "OK", "PostgreSQL local pronto.", {
    database: identidade.database,
    usuario: identidade.usuario,
    schema: identidade.schema,
  });
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const args = parseArgs(process.argv.slice(2));
  const resultadoFinal = await validarBancoParaStartDesktop(args);
  process.stdout.write(`${JSON.stringify(resultadoFinal)}\n`);
  process.exit(resultadoFinal.ok ? 0 : 1);
}
