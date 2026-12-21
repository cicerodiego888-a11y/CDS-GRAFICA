/**
 * Backend local do desktop CDS Gráfica (CG-INSTALACAO-05F/05G).
 * Electron main NÃO lê URL de banco no renderer — apenas o processo principal
 * usa o arquivo de env do servidor (padrão .env.local; isolamento via CDS_SERVER_ENV_FILE).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export type LocalBackendProbe = {
  ok: boolean;
  code:
    | "OK"
    | "ENV_AUSENTE"
    | "URL_AUSENTE"
    | "PG_INACESSIVEL"
    | "READY_AUSENTE"
    | "READY_INVALIDO"
    | "BANCO_DIVERGENTE"
    | "JOURNAL_AUSENTE"
    | "MIGRATIONS_PENDENTES"
    | "CHECKSUM_DIVERGENTE"
    | "ESTRUTURA_INCOMPATIVEL"
    | "CHECK_FALHOU"
    | "NODE_RUNTIME_INVALIDO"
    | "NODE_RUNTIME_AUSENTE";
  message: string;
  diagnostics?: {
    validatorRuntime: "node" | "unavailable";
    validatorRuntimeSource: "CDS_NODE_BINARY" | "npm_node_execpath" | "NODE_EXE" | "PATH" | "none";
    validatorNodeVersion: string | null;
    validatorExitCode: number | null;
    validatorSignal: NodeJS.Signals | null;
    validatorErrorCode: string | null;
    validatorTimedOut: boolean;
  };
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

type ValidatorNodeSource = "CDS_NODE_BINARY" | "npm_node_execpath" | "NODE_EXE" | "PATH";

type ValidatorNodeResolution =
  | { ok: true; executable: string; version: string; source: ValidatorNodeSource }
  | { ok: false; code: "NODE_RUNTIME_INVALIDO" | "NODE_RUNTIME_AUSENTE"; source: ValidatorNodeSource | "none" };

function nodeRuntimeVersion(executable: string): string | null {
  if (!/^(node|node\.exe)$/i.test(path.basename(executable))) return null;
  if (
    process.versions.electron
    && path.resolve(executable).toLowerCase() === path.resolve(process.execPath).toLowerCase()
  ) {
    return null;
  }
  if ((path.isAbsolute(executable) || executable.includes(path.sep)) && !existsSync(executable)) {
    return null;
  }

  const childEnv = { ...process.env };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  const check = spawnSync(
    executable,
    ["-p", "JSON.stringify({node:process.versions.node,electron:process.versions.electron||null})"],
    {
      encoding: "utf8",
      timeout: 5_000,
      windowsHide: true,
      env: childEnv,
    },
  );
  if (check.error || check.status !== 0) return null;

  try {
    const result = JSON.parse((check.stdout || "").trim()) as {
      node?: unknown;
      electron?: unknown;
    };
    if (
      typeof result.node === "string"
      && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(result.node)
      && result.electron === null
    ) {
      return result.node;
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveValidatorNodeRuntime(
  env: NodeJS.ProcessEnv = process.env,
): ValidatorNodeResolution {
  const configured = env.CDS_NODE_BINARY?.trim();
  if (configured) {
    const version = nodeRuntimeVersion(configured);
    return version
      ? { ok: true, executable: configured, version, source: "CDS_NODE_BINARY" }
      : { ok: false, code: "NODE_RUNTIME_INVALIDO", source: "CDS_NODE_BINARY" };
  }

  const candidates: Array<[string | undefined, Exclude<ValidatorNodeSource, "CDS_NODE_BINARY" | "PATH">]> = [
    [env.npm_node_execpath, "npm_node_execpath"],
    [env.NODE_EXE, "NODE_EXE"],
  ];
  for (const [candidate, source] of candidates) {
    const executable = candidate?.trim();
    if (!executable) continue;
    const version = nodeRuntimeVersion(executable);
    if (version) return { ok: true, executable, version, source };
  }

  const executable = process.platform === "win32" ? "node.exe" : "node";
  const version = nodeRuntimeVersion(executable);
  return version
    ? { ok: true, executable, version, source: "PATH" }
    : { ok: false, code: "NODE_RUNTIME_AUSENTE", source: "none" };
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

  const runtimeDir = resolveServerRuntimeDir(root, env);
  const validator = path.join(root, "scripts", "db", "validate-desktop-start.mjs");
  if (!existsSync(validator)) {
    return {
      ok: false,
      code: "CHECK_FALHOU",
      message: "Validador de start do banco ausente. A inicialização foi bloqueada.",
    };
  }

  const runtime = resolveValidatorNodeRuntime({ ...process.env, ...env });
  if (!runtime.ok) {
    return {
      ok: false,
      code: runtime.code,
      message: runtime.code === "NODE_RUNTIME_INVALIDO"
        ? "CDS_NODE_BINARY não aponta para um executável Node.js válido."
        : "Nenhum executável Node.js válido está disponível para executar o validador.",
      diagnostics: {
        validatorRuntime: "unavailable",
        validatorRuntimeSource: runtime.source,
        validatorNodeVersion: null,
        validatorExitCode: null,
        validatorSignal: null,
        validatorErrorCode: runtime.code,
        validatorTimedOut: false,
      },
    };
  }

  const check = spawnSync(
    runtime.executable,
    [validator, "--env-file", envPath, "--runtime-dir", runtimeDir],
    {
      cwd: root,
      encoding: "utf8",
      timeout: 60_000,
      windowsHide: true,
      env: { ...process.env, ...env },
    },
  );
  const bruto = (check.stdout || "").trim().split(/\r?\n/).filter(Boolean).at(-1) || "";
  try {
    const parsed = JSON.parse(bruto) as LocalBackendProbe;
    if (parsed && typeof parsed.ok === "boolean" && parsed.code && parsed.message) {
      if (!parsed.ok && parsed.code === "READY_AUSENTE" && isolated) {
        return {
          ok: false,
          code: "READY_AUSENTE",
          message: "Banco ainda não marcado como pronto (install-ready.json ausente no runtime isolado).",
          diagnostics: {
            validatorRuntime: "node",
            validatorRuntimeSource: runtime.source,
            validatorNodeVersion: runtime.version,
            validatorExitCode: check.status,
            validatorSignal: check.signal,
            validatorErrorCode: null,
            validatorTimedOut: false,
          },
        };
      }
      return {
        ...parsed,
        diagnostics: {
          validatorRuntime: "node",
          validatorRuntimeSource: runtime.source,
          validatorNodeVersion: runtime.version,
          validatorExitCode: check.status,
          validatorSignal: check.signal,
          validatorErrorCode: null,
          validatorTimedOut: false,
        },
      };
    }
  } catch {
    /* cai no bloqueio abaixo */
  }
  const rawErrorCode =
    check.error && "code" in check.error ? check.error.code : null;
  return {
    ok: false,
    code: "CHECK_FALHOU",
    message: "Validação do banco no start falhou. A inicialização foi bloqueada.",
    diagnostics: {
      validatorRuntime: "node",
      validatorRuntimeSource: runtime.source,
      validatorNodeVersion: runtime.version,
      validatorExitCode: check.status,
      validatorSignal: check.signal,
      validatorErrorCode:
        typeof rawErrorCode === "string" && /^[A-Z0-9_-]{1,64}$/i.test(rawErrorCode)
          ? rawErrorCode
          : null,
      validatorTimedOut: rawErrorCode === "ETIMEDOUT",
    },
  };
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
