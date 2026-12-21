/**
 * CG-INSTALACAO-05F/05G — comando oficial de inicialização desktop local.
 * Compila o shell Electron e sobe o app em modo desktop (Next via inicializador fiscal).
 * Isolamento de homologação (opcional): CDS_SERVER_ENV_FILE + CDS_SERVER_RUNTIME_DIR.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { envSemChaveFiscal } from "./lib/env-sem-chave-fiscal.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const logPath = path.join(root, "runtime", "logs", "cds-desktop-start.log");

function logStartup(event, result, details = {}) {
  const record = {
    timestamp: new Date().toISOString(),
    stage: "launcher",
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

process.on("exit", (exitCode) => {
  logStartup("launcher_exit", exitCode === 0 ? "success" : "failure", { exitCode });
});

function envDesktop() {
  const env = envSemChaveFiscal();
  const next = {
    ...env,
    CDS_ELECTRON_MODE: "desktop",
    CDS_ELECTRON_SPAWN_NEXT: "1",
    CDS_ELECTRON_URL: process.env.CDS_ELECTRON_URL ?? "http://127.0.0.1:3000",
    CDS_NODE_BINARY: process.execPath,
  };
  if (process.env.CDS_SERVER_ENV_FILE) {
    next.CDS_SERVER_ENV_FILE = process.env.CDS_SERVER_ENV_FILE;
  }
  if (process.env.CDS_SERVER_RUNTIME_DIR) {
    next.CDS_SERVER_RUNTIME_DIR = process.env.CDS_SERVER_RUNTIME_DIR;
  }
  delete next.DATABASE_URL;
  delete next.CDS_FISCAL_ENCRYPTION_KEY;
  return next;
}

logStartup("compile_start", "started");
let compile;
try {
  compile = spawn(
    process.execPath,
    [path.join(root, "scripts", "electron-compile.mjs")],
    { cwd: root, stdio: "inherit", env: envSemChaveFiscal() },
  );
} catch (error) {
  logStartup("compile_spawn_error", "failure", errorFields(error));
  process.exit(1);
}

let compileExitSeen = false;
compile.on("error", (error) => {
  logStartup("compile_spawn_error", "failure", errorFields(error));
});

compile.on("exit", (code, signal) => {
  compileExitSeen = true;
  logStartup("compile_exit", code === 0 && !signal ? "success" : "failure", {
    exitCode: code,
    signal,
  });
  if (code !== 0) {
    process.exit(code ?? 1);
    return;
  }

  let electronBinary;
  try {
    electronBinary = require("electron");
  } catch (error) {
    logStartup("electron_binary_resolution", "failure", errorFields(error));
    process.exit(1);
    return;
  }

  logStartup("electron_spawn_start", "started");
  let electron;
  try {
    electron = spawn(electronBinary, ["."], {
      cwd: root,
      stdio: "inherit",
      env: envDesktop(),
    });
  } catch (error) {
    logStartup("electron_spawn_error", "failure", errorFields(error));
    process.exit(1);
  }

  let electronExitSeen = false;
  electron.on("error", (error) => {
    logStartup("electron_spawn_error", "failure", errorFields(error));
  });

  electron.on("exit", (electronCode, signal) => {
    electronExitSeen = true;
    logStartup("electron_exit", electronCode === 0 && !signal ? "success" : "failure", {
      exitCode: electronCode,
      signal,
    });
    process.exit(electronCode ?? 1);
  });

  electron.on("close", (code, signal) => {
    if (electronExitSeen) return;
    logStartup("electron_close_without_exit", "failure", { exitCode: code, signal });
    process.exitCode = 1;
  });
});

compile.on("close", (code, signal) => {
  if (compileExitSeen) return;
  logStartup("compile_close_without_exit", "failure", { exitCode: code, signal });
  process.exitCode = 1;
});
