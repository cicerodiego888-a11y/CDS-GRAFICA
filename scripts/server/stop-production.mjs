import { spawn } from "node:child_process";
import { unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLogger } from "./lib/logger.mjs";
import { readManagedPid } from "./lib/process-lock.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDirectory = process.env.CDS_SERVER_RUNTIME_DIR
  ? path.resolve(process.env.CDS_SERVER_RUNTIME_DIR)
  : path.join(root, "runtime");
const logDirectory = process.env.CDS_SERVER_LOG_DIR
  ? path.resolve(process.env.CDS_SERVER_LOG_DIR)
  : path.join(root, "logs");
const logger = createLogger(logDirectory);
const pidPath = path.join(runtimeDirectory, "cds-grafica-next.pid");
const lockPath = path.join(runtimeDirectory, "cds-grafica-next.lock");

function cleanupRuntimeFiles() {
  for (const filePath of [pidPath, lockPath]) {
    try { unlinkSync(filePath); } catch { /* ignore */ }
  }
}

const pid = readManagedPid(runtimeDirectory);
if (!pid) {
  cleanupRuntimeFiles();
  logger.info("nenhum PID gerenciado encontrado; nada a encerrar");
  process.exit(0);
}

logger.info("solicitando encerramento do runner", { pid });

function finish(code) {
  cleanupRuntimeFiles();
  process.exit(code);
}

if (process.platform === "win32") {
  const child = spawn("taskkill", ["/pid", String(pid), "/t", "/f"], {
    stdio: "inherit",
    windowsHide: true,
  });
  child.on("exit", (code) => finish(code === 128 ? 0 : (code ?? 0)));
} else {
  try {
    process.kill(pid, "SIGTERM");
    finish(0);
  } catch (error) {
    logger.error("falha ao encerrar", { detail: String(error) });
    cleanupRuntimeFiles();
    process.exit(1);
  }
}
