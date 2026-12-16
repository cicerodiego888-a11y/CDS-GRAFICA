import {
  appendFileSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
  existsSync,
} from "node:fs";
import path from "node:path";
import { redactSecrets } from "./redact.mjs";

export const DEFAULT_LOG_MAX_BYTES = 10 * 1024 * 1024; // 10 MiB
export const DEFAULT_LOG_MAX_FILES = 8; // históricos (além do arquivo atual)

function rotateLogFile(logFile, maxFiles) {
  const dir = path.dirname(logFile);
  const base = path.basename(logFile);

  const oldest = path.join(dir, `${base}.${maxFiles}`);
  if (existsSync(oldest)) {
    try { unlinkSync(oldest); } catch { /* ignore */ }
  }

  for (let index = maxFiles - 1; index >= 1; index -= 1) {
    const source = path.join(dir, `${base}.${index}`);
    const target = path.join(dir, `${base}.${index + 1}`);
    if (!existsSync(source)) continue;
    try {
      renameSync(source, target);
    } catch {
      // Se rename falhar, mantém o arquivo fonte para não apagar histórico.
    }
  }

  if (existsSync(logFile)) {
    try {
      renameSync(logFile, path.join(dir, `${base}.1`));
    } catch {
      // Sem rename do atual, a próxima escrita continua no arquivo vigente
      // (evita perder o buffer em memória; o caller ainda faz append).
    }
  }
}

function shouldRotate(logFile, maxBytes) {
  try {
    return statSync(logFile).size >= maxBytes;
  } catch {
    return false;
  }
}

/**
 * Logger com rotação por tamanho e retenção de arquivos históricos.
 * Independente do WinSW.
 */
export function createLogger(logDirectory, logFileName = "cds-grafica-next.log", options = {}) {
  mkdirSync(logDirectory, { recursive: true });
  const logFile = path.join(logDirectory, logFileName);
  const maxBytes = Number(options.maxBytes) > 0 ? Number(options.maxBytes) : DEFAULT_LOG_MAX_BYTES;
  const maxFiles = Number(options.maxFiles) > 0 ? Number(options.maxFiles) : DEFAULT_LOG_MAX_FILES;

  function write(level, message, extra) {
    const safeMessage = redactSecrets(message);
    let safeExtra;
    if (extra != null) {
      if (typeof extra === "object") {
        safeExtra = {};
        for (const [key, value] of Object.entries(extra)) {
          safeExtra[key] = typeof value === "string" || typeof value === "object"
            ? redactSecrets(value)
            : value;
        }
      } else {
        safeExtra = redactSecrets(extra);
      }
    }

    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      message: safeMessage,
      ...(safeExtra !== undefined
        ? (typeof safeExtra === "object" && safeExtra && !Array.isArray(safeExtra)
          ? safeExtra
          : { detail: safeExtra })
        : {}),
    });
    const text = `${line}\n`;

    try {
      if (shouldRotate(logFile, maxBytes)) {
        rotateLogFile(logFile, maxFiles);
      }
      appendFileSync(logFile, text, "utf8");
    } catch {
      // mantém stdout mesmo se o arquivo falhar
    }

    const stream = level === "error" ? process.stderr : process.stdout;
    const consoleExtra = safeExtra !== undefined
      ? ` ${typeof safeExtra === "string" ? safeExtra : JSON.stringify(safeExtra)}`
      : "";
    stream.write(`[cds-server] ${level}: ${safeMessage}${consoleExtra}\n`);
  }

  return {
    logFile,
    maxBytes,
    maxFiles,
    info: (message, extra) => write("info", message, extra),
    warn: (message, extra) => write("warn", message, extra),
    error: (message, extra) => write("error", message, extra),
  };
}
