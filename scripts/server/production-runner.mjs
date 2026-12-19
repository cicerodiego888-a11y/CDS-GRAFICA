import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { recuperarChaveFiscal } from "../fiscal-key/provisioner.mjs";
import { caminhoStore, diretorioStorePadrao } from "../fiscal-key/store.mjs";
import { createLogger, DEFAULT_LOG_MAX_BYTES, DEFAULT_LOG_MAX_FILES } from "./lib/logger.mjs";
import { acquireProcessLock } from "./lib/process-lock.mjs";
import { describeDatabaseUrlPresence, redactSecrets } from "./lib/redact.mjs";
import { gateAtivoNoAmbiente, validarReadyParaServico } from "../install/ready-gate.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDirectory = process.env.CDS_SERVER_RUNTIME_DIR
  ? path.resolve(process.env.CDS_SERVER_RUNTIME_DIR)
  : path.join(root, "runtime");
const logDirectory = process.env.CDS_SERVER_LOG_DIR
  ? path.resolve(process.env.CDS_SERVER_LOG_DIR)
  : path.join(root, "logs");

function envLocalContemChaveFiscal() {
  const envPath = path.join(root, ".env.local");
  if (!existsSync(envPath)) return false;
  return readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .some((line) => /^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/.test(line));
}

if (envLocalContemChaveFiscal()) {
  console.error("[cds-fiscal-key] .env.local contém CDS_FISCAL_ENCRYPTION_KEY. A chave não pode residir nesse arquivo.");
  process.exit(1);
}

// Env do servidor: padrão .env.local. Isolamento homolog: CDS_SERVER_ENV_FILE=caminho
// (somente path não sensível; nunca gravar DATABASE_URL no XML WinSW).
const serverEnvFile = process.env.CDS_SERVER_ENV_FILE
  ? path.resolve(process.env.CDS_SERVER_ENV_FILE)
  : path.join(root, ".env.local");
loadEnv({ path: serverEnvFile, quiet: true });

const logger = createLogger(logDirectory, "cds-grafica-next.log", {
  maxBytes: Number(process.env.CDS_SERVER_LOG_MAX_BYTES) || DEFAULT_LOG_MAX_BYTES,
  maxFiles: Number(process.env.CDS_SERVER_LOG_MAX_FILES) || DEFAULT_LOG_MAX_FILES,
});
const host = process.env.CDS_SERVER_HOST || process.env.HOSTNAME || "0.0.0.0";
const port = String(process.env.CDS_SERVER_PORT || process.env.PORT || "3000");
const healthPath = process.env.CDS_SERVER_HEALTH_PATH || "/api/health";
const healthIntervalMs = Number(process.env.CDS_SERVER_HEALTH_INTERVAL_MS || 60_000);
const preferStandalone = process.env.CDS_SERVER_MODE === "standalone";

let child = null;
let shuttingDown = false;
let lock = null;
let healthTimer = null;

function resolveStartCommand() {
  // Gancho exclusivo de teste: processo filho inerte (não usa Next/Postgres).
  if (process.env.CDS_SERVER_TEST_CHILD === "1") {
    return {
      mode: "test-child",
      command: process.execPath,
      args: ["-e", "setInterval(() => {}, 1000); process.on('SIGTERM', () => process.exit(0));"],
      cwd: root,
    };
  }

  const standaloneServer = path.join(root, ".next", "standalone", "server.js");
  const packageNameServer = path.join(root, ".next", "standalone", "nextjs-postgresql-template", "server.js");
  const standaloneCandidate = [standaloneServer, packageNameServer].find((candidate) => existsSync(candidate));

  if (preferStandalone && standaloneCandidate) {
    return {
      mode: "standalone",
      command: process.execPath,
      args: [standaloneCandidate],
      cwd: path.dirname(standaloneCandidate),
    };
  }

  const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(nextCli)) {
    throw new Error("CLI do Next.js não encontrada. Execute pnpm install e pnpm build.");
  }
  return {
    mode: "next-start",
    command: process.execPath,
    args: [nextCli, "start", "--hostname", host, "--port", port],
    cwd: root,
  };
}

async function probeHealthOnce() {
  const origin = `http://127.0.0.1:${port}`;
  const url = new URL(healthPath, origin).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: "manual" });
    let bodyOk = null;
    try {
      const json = await response.json();
      bodyOk = json?.ok === true;
    } catch {
      bodyOk = null;
    }
    if (response.ok && bodyOk === true) {
      logger.info("health online", { status: response.status });
      return;
    }
    // Next respondeu: não encerra o serviço por falha de banco.
    logger.warn("health degradado (servidor alcançável; possível falha de banco)", {
      status: response.status,
      bodyOk,
    });
  } catch (error) {
    logger.warn("health inacessível no loopback local", {
      detail: redactSecrets(error instanceof Error ? error.message : String(error)),
    });
  } finally {
    clearTimeout(timer);
  }
}

function startHealthMonitor() {
  if (!Number.isFinite(healthIntervalMs) || healthIntervalMs <= 0) return;
  healthTimer = setInterval(() => {
    probeHealthOnce().catch((error) => {
      logger.warn("falha ao consultar health", { detail: String(error) });
    });
  }, healthIntervalMs);
  if (typeof healthTimer.unref === "function") healthTimer.unref();
}

function stopHealthMonitor() {
  if (healthTimer) clearInterval(healthTimer);
  healthTimer = null;
}

function stopChild(signal = "SIGTERM") {
  if (!child || child.killed) return;
  const current = child;
  try {
    if (process.platform === "win32" && current.pid) {
      spawn("taskkill", ["/pid", String(current.pid), "/t", "/f"], {
        stdio: "ignore",
        windowsHide: true,
      });
    } else {
      current.kill(signal);
    }
  } catch (error) {
    logger.error("falha ao sinalizar processo filho", { detail: String(error) });
  }
}

function shutdown(reason, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("encerramento controlado", { reason, code });
  stopHealthMonitor();
  stopChild("SIGTERM");
  const finalize = () => {
    if (lock) lock.release();
    process.exit(code);
  };
  setTimeout(finalize, 4_000).unref?.();
  if (!child) finalize();
  else child.once("exit", finalize);
}

async function main() {
  // DATABASE_URL: carregada só do ambiente do processo / .env.local do servidor.
  // Nunca é escrita no XML WinSW; logs usam apenas presença/host sem senha.
  const dbPresence = describeDatabaseUrlPresence(process.env.DATABASE_URL);
  if (!dbPresence.configured) {
    logger.warn("DATABASE_URL ausente no ambiente do runner (o Next pode falhar ao atender rotas).");
  } else {
    logger.info("DATABASE_URL no ambiente do runner", { status: dbPresence.summary });
  }

  // Gate READY: apenas quando CDS_REQUIRE_DB_READY=1 (serviço WinSW). Dev local não exige.
  if (gateAtivoNoAmbiente(process.env) && process.env.CDS_SERVER_TEST_CHILD !== "1") {
    logger.info("gate READY ativo (serviço instalado)");
    const gate = await validarReadyParaServico({
      runtimeDir: runtimeDirectory,
      envPath: serverEnvFile,
      databaseUrl: process.env.DATABASE_URL || null,
    });
    if (!gate.ok) {
      logger.error("inicialização recusada pelo gate READY", {
        codigo: gate.codigo,
        detail: redactSecrets(gate.message || "READY inválido"),
      });
      process.exit(1);
      return;
    }
    logger.info("gate READY OK", { database: gate.databaseSummary });
  } else if (!gateAtivoNoAmbiente(process.env)) {
    logger.info("gate READY inativo (desenvolvimento / sem CDS_REQUIRE_DB_READY)");
  }

  try {
    lock = acquireProcessLock(runtimeDirectory);
  } catch (error) {
    logger.error("inicialização recusada: processo duplicado", {
      detail: redactSecrets(error instanceof Error ? error.message : String(error)),
      code: error && error.code,
      pid: error && error.pid,
    });
    process.exit(2);
    return;
  }

  const start = resolveStartCommand();
  logger.info("iniciando Next.js em produção", {
    mode: start.mode,
    host,
    port,
    cwd: start.cwd,
    pid: process.pid,
  });

  const childEnv = {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: host,
    PORT: port,
  };
  delete childEnv.CDS_FISCAL_ENCRYPTION_KEY;
  if (process.env.CDS_SERVER_TEST_CHILD !== "1") {
    const storePath = caminhoStore(diretorioStorePadrao());
    if (existsSync(storePath)) {
      try {
        childEnv.CDS_FISCAL_ENCRYPTION_KEY = recuperarChaveFiscal();
        logger.info("chave fiscal recuperada para a memória do processo Next", { status: "presente" });
      } catch (error) {
        logger.error("recuperação da chave fiscal recusada", {
          code: error && error.code ? error.code : "FISCAL_CHAVE_PROVISIONAMENTO_FALHOU",
        });
        if (lock) lock.release();
        process.exit(1);
        return;
      }
    } else {
      logger.info("store da chave fiscal ausente; Next inicia sem a variável", { status: "ausente" });
    }
  }

  child = spawn(start.command, start.args, {
    cwd: start.cwd,
    env: childEnv,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  child.stdout.on("data", (chunk) => {
    const text = redactSecrets(chunk.toString());
    process.stdout.write(text);
    logger.info("next.stdout", { text: text.trimEnd() });
  });
  child.stderr.on("data", (chunk) => {
    const text = redactSecrets(chunk.toString());
    process.stderr.write(text);
    logger.warn("next.stderr", { text: text.trimEnd() });
  });
  child.on("exit", (code, signal) => {
    logger.info("processo Next encerrado", { code, signal });
    child = null;
    if (!shuttingDown) {
      // Falha real do processo — deixa o gerenciador de serviço decidir restart.
      // Health degradado de banco NÃO chega aqui se o Next permanecer vivo.
      if (lock) lock.release();
      process.exit(code && code !== 0 ? code : 1);
    }
  });

  if (process.env.CDS_SERVER_TEST_CHILD !== "1") {
    startHealthMonitor();
    setTimeout(() => {
      probeHealthOnce().catch(() => {});
    }, 3_000).unref?.();
  }
}

process.on("SIGINT", () => shutdown("SIGINT", 0));
process.on("SIGTERM", () => shutdown("SIGTERM", 0));
process.on("SIGHUP", () => shutdown("SIGHUP", 0));
process.on("SIGBREAK", () => shutdown("SIGBREAK", 0));
process.on("uncaughtException", (error) => {
  logger.error("uncaughtException", {
    detail: redactSecrets(error instanceof Error ? error.stack || error.message : String(error)),
  });
  shutdown("uncaughtException", 1);
});

main().catch((error) => {
  try {
    logger.error("falha na inicialização do runner", {
      detail: redactSecrets(error instanceof Error ? error.stack || error.message : String(error)),
    });
  } catch {
    console.error(redactSecrets(error instanceof Error ? error.message : String(error)));
  }
  process.exit(1);
});
