import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { recuperarChaveFiscal } from "../fiscal-key/provisioner.mjs";
import { caminhoStore, diretorioStorePadrao } from "../fiscal-key/store.mjs";
import { redactSecrets } from "./lib/redact.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const modo = process.argv.includes("--start") ? "start" : "dev";
const logPath = path.join(root, "runtime", "logs", "cds-desktop-start.log");

function logStartup(event, result, details = {}) {
  const record = {
    timestamp: new Date().toISOString(),
    stage: "next_initializer",
    event,
    result,
    ...details,
  };
  try {
    mkdirSync(path.dirname(logPath), { recursive: true });
    appendFileSync(logPath, `${JSON.stringify(record)}\n`, "utf8");
  } catch {
    console.error("[cds-start-log] Não foi possível gravar o log local.");
  }
}

function errorFields(error) {
  const name = error instanceof Error ? error.name : "Error";
  const rawCode =
    error && typeof error === "object" && "code" in error ? error.code : null;
  const errorCode =
    typeof rawCode === "string" && /^[A-Z0-9_-]{1,64}$/i.test(rawCode)
      ? rawCode
      : null;
  return { errorName: name, errorCode };
}

logStartup("initializer_start", "started", { mode: modo });
process.on("exit", (exitCode) => {
  logStartup("initializer_exit", exitCode === 0 ? "success" : "failure", { exitCode });
});
process.on("uncaughtExceptionMonitor", (error, origin) => {
  logStartup("uncaught_exception", "failure", {
    ...errorFields(error),
    origin,
  });
});
process.on("unhandledRejection", (reason) => {
  logStartup("unhandled_rejection", "failure", errorFields(reason));
  setImmediate(() => {
    throw reason instanceof Error ? reason : new Error("Unhandled promise rejection.");
  });
});

function resolveServerEnvFile() {
  const configured = process.env.CDS_SERVER_ENV_FILE?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(root, configured);
  }
  return path.join(root, ".env.local");
}

function envFileContemChaveFiscal(envPath) {
  if (!existsSync(envPath)) return false;
  return readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .some((line) => /^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/.test(line));
}

const serverEnvFile = resolveServerEnvFile();

logStartup("server_env_validation", "started");
if (envFileContemChaveFiscal(serverEnvFile)) {
  logStartup("server_env_validation", "blocked", { reason: "SERVER_ENV_CONTAINS_FISCAL_KEY" });
  console.error(
    `[cds-fiscal-key] ${path.basename(serverEnvFile)} contém CDS_FISCAL_ENCRYPTION_KEY. A chave não pode residir nesse arquivo.`,
  );
  process.exit(1);
}

// Isolamento: com CDS_SERVER_ENV_FILE não carregar .env.local.
if (!process.env.CDS_SERVER_ENV_FILE?.trim() && envFileContemChaveFiscal(path.join(root, ".env.local"))) {
  logStartup("server_env_validation", "blocked", { reason: "DEFAULT_ENV_CONTAINS_FISCAL_KEY" });
  console.error("[cds-fiscal-key] .env.local contém CDS_FISCAL_ENCRYPTION_KEY. A chave não pode residir nesse arquivo.");
  process.exit(1);
}
logStartup("server_env_validation", "passed");

loadEnv({ path: serverEnvFile, override: true, quiet: true });
logStartup("server_env_load", "completed");

const childEnv = { ...process.env };
delete childEnv.CDS_FISCAL_ENCRYPTION_KEY;

const storePath = caminhoStore(diretorioStorePadrao());
if (existsSync(storePath)) {
  logStartup("fiscal_key_recovery", "started");
  try {
    childEnv.CDS_FISCAL_ENCRYPTION_KEY = recuperarChaveFiscal();
    logStartup("fiscal_key_recovery", "completed", { result: "available_in_child_memory" });
    console.error("[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.");
  } catch (error) {
    const fields = errorFields(error);
    logStartup("fiscal_key_recovery", "failed", fields);
    console.error("[cds-fiscal-key] recuperação recusada:", fields.errorCode || "FISCAL_CHAVE_PROVISIONAMENTO_FALHOU");
    process.exit(1);
  }
} else {
  logStartup("fiscal_key_recovery", "skipped", { reason: "STORE_MISSING" });
  console.error("[cds-fiscal-key] store ausente; Next inicia sem chave fiscal.");
}

function argValor(nome) {
  const index = process.argv.indexOf(nome);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");
const host = argValor("--hostname") || process.env.CDS_SERVER_HOST || (modo === "start" ? "0.0.0.0" : "127.0.0.1");
const port = argValor("--port") || process.env.CDS_SERVER_PORT || process.env.PORT || "3000";
const args = modo === "start"
  ? [nextCli, "start", "--hostname", host, "--port", port]
  : [nextCli, "dev", "--webpack", "--hostname", host, "--port", port];

logStartup("next_spawn", "started", { mode: modo, hostname: host, port });
let child;
try {
  child = spawn(process.execPath, args, {
    cwd: root,
    env: childEnv,
    stdio: "inherit",
    windowsHide: true,
  });
} catch (error) {
  logStartup("next_spawn", "failed", errorFields(error));
  process.exit(1);
}

let shuttingDown = false;
let childExitSeen = false;

function stopChild(signal) {
  if (!child.pid || child.killed) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/t"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  try {
    child.kill(signal);
  } catch {
    /* ignore */
  }
}

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logStartup("next_shutdown", "started", { signal });
  stopChild(signal);
  setTimeout(() => {
    if (child.pid && !child.killed) {
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
          stdio: "ignore",
          windowsHide: true,
        });
      } else {
        try { child.kill("SIGKILL"); } catch { /* ignore */ }
      }
    }
  }, 6_000).unref?.();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

child.on("error", (error) => {
  logStartup("next_spawn_error", "failure", errorFields(error));
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  childExitSeen = true;
  logStartup("next_exit", code === 0 && !signal ? "success" : "failure", {
    exitCode: code,
    signal,
  });
  if (signal) {
    console.error(redactSecrets(`[cds-fiscal-key] Next encerrou por sinal ${signal}`));
  }
  process.exit(code ?? 1);
});

child.on("close", (code, signal) => {
  if (childExitSeen) return;
  logStartup("next_close_without_exit", "failure", { exitCode: code, signal });
  process.exitCode = 1;
});
