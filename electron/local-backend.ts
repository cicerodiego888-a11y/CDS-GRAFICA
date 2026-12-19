/**
 * Backend local do desktop CDS Gráfica (CG-INSTALACAO-05F/05G).
 * Electron main NÃO lê URL de banco no renderer — apenas o processo principal
 * usa o arquivo de env do servidor (padrão .env.local; isolamento via CDS_SERVER_ENV_FILE).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

export type LocalBackendProbe = {
  ok: boolean;
  code:
    | "OK"
    | "ENV_AUSENTE"
    | "URL_AUSENTE"
    | "PG_INACESSIVEL"
    | "READY_AUSENTE"
    | "READY_INVALIDO";
  message: string;
};

const DESKTOP_PID_NAME = "cds-grafica-desktop-next.pid";
const GRACEFUL_WAIT_MS = 8_000;
const FORCE_WAIT_MS = 3_000;

export function resolveServerEnvFile(root: string, env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.CDS_SERVER_ENV_FILE?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(root, configured);
  }
  return path.join(root, ".env.local");
}

export function resolveServerRuntimeDir(root: string, env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.CDS_SERVER_RUNTIME_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(root, configured);
  }
  return path.join(root, "runtime");
}

export function desktopPidPath(root: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveServerRuntimeDir(root, env), DESKTOP_PID_NAME);
}

function envFileContemChaveFiscal(envPath: string): boolean {
  if (!existsSync(envPath)) return false;
  return readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .some((line) => /^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/.test(line));
}

function lerUrlDoEnvFile(envPath: string): string | null {
  if (!existsSync(envPath)) return null;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[1].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value || null;
  }
  return null;
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return Boolean(error && typeof error === "object" && "code" in error && error.code === "EPERM");
  }
}

export function readDesktopPid(root: string, env: NodeJS.ProcessEnv = process.env): number | null {
  const pidPath = desktopPidPath(root, env);
  if (!existsSync(pidPath)) return null;
  try {
    const pid = Number.parseInt(readFileSync(pidPath, "utf8").trim(), 10);
    return Number.isInteger(pid) ? pid : null;
  } catch {
    return null;
  }
}

export function writeDesktopPid(root: string, pid: number, env: NodeJS.ProcessEnv = process.env): void {
  const runtimeDir = resolveServerRuntimeDir(root, env);
  mkdirSync(runtimeDir, { recursive: true });
  writeFileSync(desktopPidPath(root, env), String(pid), "utf8");
}

export function clearDesktopPid(root: string, env: NodeJS.ProcessEnv = process.env): void {
  try {
    unlinkSync(desktopPidPath(root, env));
  } catch {
    /* ignore */
  }
}

/** Remove PID órfão quando o processo gravado já não existe. */
export function reclaimDesktopOrphanPid(root: string, env: NodeJS.ProcessEnv = process.env): void {
  const pid = readDesktopPid(root, env);
  if (pid == null) {
    clearDesktopPid(root, env);
    return;
  }
  if (!isPidAlive(pid)) {
    clearDesktopPid(root, env);
  }
}

export async function probeLocalPostgres(
  root: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<LocalBackendProbe> {
  const envPath = resolveServerEnvFile(root, env);
  const isolated = Boolean(env.CDS_SERVER_ENV_FILE?.trim());
  if (!existsSync(envPath)) {
    return {
      ok: false,
      code: "ENV_AUSENTE",
      message: isolated
        ? `Arquivo de ambiente do servidor ausente (${path.basename(envPath)}). Confira CDS_SERVER_ENV_FILE.`
        : "Arquivo .env.local ausente. Execute a instalação do banco (pnpm db:install) antes de iniciar o CDS Gráfica.",
    };
  }
  if (envFileContemChaveFiscal(envPath)) {
    return {
      ok: false,
      code: "ENV_AUSENTE",
      message: "O arquivo de ambiente do servidor contém CDS_FISCAL_ENCRYPTION_KEY. A chave não pode residir nesse arquivo.",
    };
  }

  const url = lerUrlDoEnvFile(envPath);
  if (!url) {
    return {
      ok: false,
      code: "URL_AUSENTE",
      message:
        "Conexão com o banco local não configurada. Execute pnpm db:install e tente novamente.",
    };
  }

  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();
    await client.query("SELECT 1 AS ok");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      code: "PG_INACESSIVEL",
      message:
        "PostgreSQL local inacessível. Inicie o serviço PostgreSQL no Windows e tente novamente. "
        + `(${detail.slice(0, 160)})`,
    };
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
  }

  const readyPath = path.join(resolveServerRuntimeDir(root, env), "install-ready.json");
  if (!existsSync(readyPath)) {
    return {
      ok: false,
      code: "READY_AUSENTE",
      message: isolated
        ? "Banco ainda não marcado como pronto (install-ready.json ausente no runtime isolado)."
        : "Banco ainda não marcado como pronto (runtime/install-ready.json ausente). Execute pnpm db:install.",
    };
  }
  try {
    const marker = JSON.parse(readFileSync(readyPath, "utf8")) as {
      status?: string;
      migrationsPending?: number;
    };
    if (marker.status !== "ready" || Number(marker.migrationsPending) !== 0) {
      return {
        ok: false,
        code: "READY_INVALIDO",
        message: "Marcador READY inválido. Reexecute pnpm db:install --check.",
      };
    }
  } catch {
    return {
      ok: false,
      code: "READY_INVALIDO",
      message: "Marcador READY ilegível. Reexecute pnpm db:install.",
    };
  }

  return { ok: true, code: "OK", message: "PostgreSQL local pronto." };
}

export type SpawnLocalNextOptions = {
  root: string;
  /** Preferência: production start se build existir; caso contrário --dev. */
  preferProductionStart?: boolean;
  hostname?: string;
  port?: string;
  stdio?: "inherit" | "ignore";
};

export function resolveNodeBinary(): string {
  const candidates = [
    process.env.CDS_NODE_BINARY,
    process.env.npm_node_execpath,
    process.env.NODE_EXE,
  ];
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value && existsSync(value)) return value;
  }
  return "node";
}

export function resolveNextStartMode(root: string, preferProductionStart: boolean): "dev" | "start" {
  if (!preferProductionStart) return "dev";
  const standalone = path.join(root, ".next", "standalone", "server.js");
  if (existsSync(standalone)) return "start";
  // Sem standalone válido, next start com output:standalone é inseguro no lab.
  return "dev";
}

/**
 * Sobe Next exclusivamente pelo inicializador fiscal oficial (DPAPI → memória do filho).
 * Nunca passa a chave pelo Electron além do processo Node filho.
 */
export function spawnNextWithFiscalKey(options: SpawnLocalNextOptions): ChildProcess {
  const hostname = options.hostname ?? "127.0.0.1";
  const port = options.port ?? "3000";
  const mode = resolveNextStartMode(options.root, options.preferProductionStart === true);
  const script = path.join(options.root, "scripts", "server", "start-next-with-fiscal-key.mjs");
  if (!existsSync(script)) {
    throw new Error(`Inicializador fiscal ausente: ${script}`);
  }

  const env = { ...process.env };
  delete env.CDS_FISCAL_ENCRYPTION_KEY;
  env.CDS_SERVER_HOST = hostname;
  env.CDS_SERVER_PORT = port;

  const args =
    mode === "start"
      ? [script, "--start", "--hostname", hostname, "--port", port]
      : [script, "--dev", "--hostname", hostname, "--port", port];

  return spawn(resolveNodeBinary(), args, {
    cwd: options.root,
    env,
    stdio: options.stdio ?? "inherit",
    windowsHide: true,
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPidExit(pid: number, timeoutMs: number): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (!isPidAlive(pid)) return true;
    await sleep(150);
  }
  return !isPidAlive(pid);
}

function signalPid(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(pid, signal);
  } catch {
    /* ignore */
  }
}

function taskkill(pid: number, force: boolean): void {
  const args = force ? ["/pid", String(pid), "/t", "/f"] : ["/pid", String(pid), "/t"];
  spawn("taskkill", args, { stdio: "ignore", windowsHide: true });
}

/**
 * Encerramento controlado: sinal → espera → taskkill sem /f → fallback /f.
 */
export async function stopProcessTreeGracefully(pid: number): Promise<void> {
  if (!isPidAlive(pid)) return;

  signalPid(pid, process.platform === "win32" ? "SIGINT" : "SIGTERM");
  if (await waitForPidExit(pid, GRACEFUL_WAIT_MS)) return;

  if (process.platform === "win32") {
    taskkill(pid, false);
    if (await waitForPidExit(pid, FORCE_WAIT_MS)) return;
    taskkill(pid, true);
    await waitForPidExit(pid, FORCE_WAIT_MS);
    return;
  }

  signalPid(pid, "SIGKILL");
  await waitForPidExit(pid, FORCE_WAIT_MS);
}
