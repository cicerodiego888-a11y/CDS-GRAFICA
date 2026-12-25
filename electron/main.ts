import { app, BrowserWindow, session } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { canLoadApplication, probeServerAvailability, type ServerAvailability } from "./availability";
import { loadElectronConfig, type ElectronShellConfig } from "./config";
import { registerDesktopIpc } from "./ipc";
import {
  diretorioIdentidadeEstacao,
  inicializarIdentidadeEstacao,
  inspecionarIdentidadeEstacao,
} from "./estacao-identidade";
import { executarOperacaoEstacao, statusEstacaoLocal } from "./estacao-http";
import {
  abrirOuFocarPdv,
  notificarF12Alterado,
  obterPdvWindow,
  remetenteConfiavel,
} from "./pdv-window";
import {
  clearDesktopPid,
  isPidAlive,
  probeLocalPostgres,
  readDesktopPid,
  reclaimDesktopOrphanPid,
  spawnNextWithFiscalKey,
  stopProcessTreeGracefully,
  writeDesktopPid,
  type LocalBackendProbe,
} from "./local-backend";
import { createSecureWebPreferences } from "./security";

let mainWindow: BrowserWindow | null = null;
let nextProcess: ChildProcess | null = null;
let shuttingDown = false;
let handlingUncaughtException = false;
let lastAvailability: ServerAvailability | null = null;
let lastLocalProbe: LocalBackendProbe | null = null;
let config: ElectronShellConfig;

function projectRoot(): string {
  return path.resolve(__dirname, "..");
}

function logDesktopStart(
  stage: string,
  event: string,
  result: string,
  details: Record<string, string | number | boolean | null> = {},
): void {
  const logPath = path.join(projectRoot(), "runtime", "logs", "cds-desktop-start.log");
  const record = {
    timestamp: new Date().toISOString(),
    stage,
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

function errorFields(error: unknown): {
  errorName: string;
  errorCode: string | null;
} {
  const errorName = error instanceof Error ? error.name : "Error";
  const rawCode =
    error && typeof error === "object" && "code" in error ? error.code : null;
  const errorCode =
    typeof rawCode === "string" && /^[A-Z0-9_-]{1,64}$/i.test(rawCode)
      ? rawCode
      : null;
  return { errorName, errorCode };
}

logDesktopStart("electron_main", "module_load", "started");
config = loadShellConfig();

const gotSingleInstanceLock = app.requestSingleInstanceLock();
logDesktopStart(
  "electron_main",
  "single_instance_lock",
  gotSingleInstanceLock ? "acquired" : "rejected",
);
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      return;
    }
    const pdv = obterPdvWindow();
    if (pdv) {
      if (pdv.isMinimized()) pdv.restore();
      pdv.focus();
      return;
    }
    if (app.isReady()) {
      bootstrap().catch((error) => {
        const fields = errorFields(error);
        logDesktopStart("electron_main", "second_instance_bootstrap", "failed", fields);
        console.error("[cds-start-log] Falha ao reabrir após segunda instância.", fields);
      });
    }
  });
}

function loadShellConfig(): ElectronShellConfig {
  return loadElectronConfig({
    packaged: app.isPackaged,
    exeDir: path.dirname(process.execPath),
    userDataDir: app.isPackaged ? app.getPath("userData") : null,
  });
}

function preloadPath(): string {
  return path.join(__dirname, "preload.js");
}

function shellPagePath(
  fileName: "offline.html" | "configure.html" | "local-backend.html",
): string {
  const besideMain = path.join(__dirname, fileName);
  if (existsSync(besideMain)) return besideMain;
  return path.join(projectRoot(), "electron", fileName);
}

let stopInFlight: Promise<void> | null = null;

async function stopNextProcess(): Promise<void> {
  if (stopInFlight) return stopInFlight;
  stopInFlight = (async () => {
    const child = nextProcess;
    nextProcess = null;
    const pid = child?.pid ?? readDesktopPid(projectRoot());
    logDesktopStart("next_backend", "stop", "started", { pid: pid ?? null });
    if (pid && isPidAlive(pid)) {
      await stopProcessTreeGracefully(pid);
      logDesktopStart("next_backend", "stop", "completed", { pid });
    } else {
      logDesktopStart("next_backend", "stop", "not_running", { pid: pid ?? null });
    }
    clearDesktopPid(projectRoot());
  })().finally(() => {
    stopInFlight = null;
  });
  return stopInFlight;
}

function stopNextProcessSyncFallback(): void {
  const pid = nextProcess?.pid ?? readDesktopPid(projectRoot());
  nextProcess = null;
  if (pid && process.platform === "win32") {
    spawn("taskkill", ["/pid", String(pid), "/t", "/f"], {
      stdio: "ignore",
      windowsHide: true,
    });
  } else if (pid) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* ignore */
    }
  }
  clearDesktopPid(projectRoot());
}

async function probeOnce(): Promise<ServerAvailability> {
  if (!config.serverOrigin) {
    throw new Error("probe sem serverOrigin configurado");
  }
  logDesktopStart("readiness", "health_probe", "started");
  try {
    const availability = await probeServerAvailability({
      origin: config.serverOrigin,
      readinessPath: config.readinessPath,
      timeoutMs: config.probeTimeoutMs,
    });
    lastAvailability = availability;
    logDesktopStart("readiness", "health_probe", availability.kind, {
      httpStatus: "httpStatus" in availability ? availability.httpStatus : null,
    });
    return availability;
  } catch (error) {
    logDesktopStart("readiness", "health_probe", "failed", errorFields(error));
    throw error;
  }
}

async function waitForNextReady(): Promise<ServerAvailability> {
  const started = Date.now();
  let last: ServerAvailability | null = null;

  while (Date.now() - started < config.readinessTimeoutMs) {
    last = await probeOnce();
    if (canLoadApplication(last)) return last;
    await new Promise((resolve) => setTimeout(resolve, config.readinessPollMs));
  }

  logDesktopStart("readiness", "timeout", "failed", {
    timeoutMs: config.readinessTimeoutMs,
    lastResult: last?.kind ?? "no_probe_result",
  });
  throw new Error(
    last?.message
      ?? `Next.js não respondeu em ${config.serverOrigin} (${config.readinessTimeoutMs}ms).`,
  );
}

function spawnLocalNextBackend(): ChildProcess {
  const root = projectRoot();
  reclaimDesktopOrphanPid(root);
  logDesktopStart("next_backend", "spawn", "started", {
    hostname: "127.0.0.1",
    port: 3000,
    mode: "dev",
  });
  let child: ChildProcess;
  try {
    child = spawnNextWithFiscalKey({
      root,
      preferProductionStart: false,
      hostname: "127.0.0.1",
      port: "3000",
      stdio: "inherit",
    });
  } catch (error) {
    logDesktopStart("next_backend", "spawn", "failed", errorFields(error));
    throw error;
  }

  if (child.pid) {
    writeDesktopPid(root, child.pid);
    logDesktopStart("next_backend", "spawn", "process_started", { pid: child.pid });
  }

  child.on("error", (error) => {
    logDesktopStart("next_backend", "spawn_error", "failure", errorFields(error));
  });

  child.on("exit", (code, signal) => {
    logDesktopStart("next_backend", "exit", code === 0 && !signal ? "success" : "failure", {
      exitCode: code,
      signal,
    });
    nextProcess = null;
    clearDesktopPid(root);
    if (!shuttingDown && code && code !== 0) {
      console.error(
        `Next.js (inicializador fiscal) encerrou inesperadamente (code=${code}, signal=${signal ?? "none"}).`,
      );
      app.quit();
    }
  });

  return child;
}

function createMainWindow(): BrowserWindow {
  logDesktopStart("browser_window", "create", "started");
  const win = new BrowserWindow({
    width: config.windowWidth,
    height: config.windowHeight,
    show: false,
    autoHideMenuBar: true,
    title: "CDS-ERP",
    webPreferences: createSecureWebPreferences(preloadPath()),
  });
  win.on("page-title-updated", (event) => {
    event.preventDefault();
    win.setTitle("CDS-ERP");
  });
  logDesktopStart("browser_window", "create", "completed");

  win.once("ready-to-show", () => {
    logDesktopStart("browser_window", "ready_to_show", "completed");
    if (!win.isMaximized()) win.maximize();
    win.show();
  });

  win.on("closed", () => {
    logDesktopStart("browser_window", "closed", "completed");
    mainWindow = null;
  });

  win.webContents.on("did-fail-load", (_event, errorCode, _description, _url, isMainFrame) => {
    logDesktopStart("browser_window", "load_failed", "failure", {
      errorCode,
      mainFrame: isMainFrame,
    });
  });

  win.webContents.on("render-process-gone", (_event, details) => {
    logDesktopStart("renderer", "process_gone", "failure", {
      reason: details.reason,
      exitCode: details.exitCode,
    });
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("file:")) return;
    if (!config.serverOrigin) {
      event.preventDefault();
      return;
    }
    try {
      const target = new URL(url);
      const allowed = new URL(config.serverOrigin);
      if (target.origin !== allowed.origin) {
        event.preventDefault();
        console.warn(`Navegação bloqueada para origem não configurada: ${target.origin}`);
      }
    } catch {
      event.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  return win;
}

async function showConfigurePage(): Promise<void> {
  if (!mainWindow) mainWindow = createMainWindow();
  const issue = config.configIssue;
  const query = new URLSearchParams({
    kind: issue?.kind ?? "missing",
    message:
      issue?.message
      ?? "Defina a URL do Next.js central antes de usar esta estação.",
    exePath: config.exeConfigPath ?? "—",
    userPath: config.userDataConfigPath ?? "—",
  });
  await mainWindow.loadFile(shellPagePath("configure.html"), { search: query.toString() });
}

async function showOfflinePage(availability: ServerAvailability): Promise<void> {
  if (!mainWindow) mainWindow = createMainWindow();
  const query = new URLSearchParams({
    origin: config.serverOrigin ?? "—",
    message: availability.message,
  });
  await mainWindow.loadFile(shellPagePath("offline.html"), { search: query.toString() });
}

async function showLocalBackendPage(probe: LocalBackendProbe): Promise<void> {
  if (!mainWindow) mainWindow = createMainWindow();
  const query = new URLSearchParams({
    code: probe.code,
    message: probe.message,
  });
  await mainWindow.loadFile(shellPagePath("local-backend.html"), { search: query.toString() });
}

async function showApplication(availability: ServerAvailability): Promise<void> {
  if (!mainWindow) mainWindow = createMainWindow();
  if (!config.serverOrigin) {
    await showConfigurePage();
    return;
  }
  if (availability.kind === "reachable_degraded") {
    console.warn(availability.message);
  }
  logDesktopStart("browser_window", "load_url", "started");
  try {
    await mainWindow.loadURL(config.serverOrigin);
    logDesktopStart("browser_window", "load_url", "completed");
  } catch (error) {
    logDesktopStart("browser_window", "load_url", "failed", errorFields(error));
    throw error;
  }
}

async function ensureLocalBackendReady(): Promise<
  { ok: true; availability: ServerAvailability } | { ok: false; probe: LocalBackendProbe }
> {
  reclaimDesktopOrphanPid(projectRoot());
  logDesktopStart("postgres_preflight", "probe", "started");
  const startedAt = Date.now();
  let probe: LocalBackendProbe;
  try {
    probe = await probeLocalPostgres(projectRoot());
  } catch (error) {
    logDesktopStart("postgres_preflight", "probe", "failed", {
      ...errorFields(error),
      durationMs: Date.now() - startedAt,
    });
    throw error;
  }
  lastLocalProbe = probe;
  logDesktopStart(
    "postgres_preflight",
    "probe",
    probe.ok ? "passed" : "blocked",
    {
      reason: probe.code,
      durationMs: Date.now() - startedAt,
      ...(probe.diagnostics ?? {}),
    },
  );
  if (!probe.ok) {
    return { ok: false, probe };
  }

  const initial = await probeOnce();
  if (!canLoadApplication(initial)) {
    if (!nextProcess) {
      nextProcess = spawnLocalNextBackend();
    }
    const availability = await waitForNextReady();
    return { ok: true, availability };
  }

  const adopted = readDesktopPid(projectRoot());
  if (adopted && isPidAlive(adopted)) {
    logDesktopStart("next_backend", "spawn", "skipped_server_ready", {
      pid: adopted,
    });
    console.log(`Next.js já responde em ${config.serverOrigin}; spawn omitido (pid=${adopted}).`);
  } else {
    logDesktopStart("next_backend", "spawn", "skipped_server_ready");
    console.log(`Next.js já responde em ${config.serverOrigin}; spawn omitido.`);
  }
  return { ok: true, availability: initial };
}

async function connectToConfiguredServer(): Promise<
  | { kind: "ready"; availability: ServerAvailability }
  | { kind: "local_backend"; probe: LocalBackendProbe }
  | { kind: "station_offline"; availability: ServerAvailability }
> {
  if (!config.serverOrigin) {
    throw new Error("connect sem serverOrigin");
  }

  if (config.allowSpawnNext) {
    const local = await ensureLocalBackendReady();
    if (!local.ok) {
      return { kind: "local_backend", probe: local.probe };
    }
    return { kind: "ready", availability: local.availability };
  }

  const availability = await probeOnce();
  if (!canLoadApplication(availability)) {
    console.error(availability.message);
    console.error("Modo estação: sem fallback silencioso para outro host/porta (ex.: 127.0.0.1:3000).");
    return { kind: "station_offline", availability };
  }
  return { kind: "ready", availability };
}

async function retryConnectionFromRenderer() {
  config = loadShellConfig();

  if (config.configIssue || !config.serverOrigin) {
    await showConfigurePage();
    return {
      ok: false,
      origin: "",
      message: config.configIssue?.message ?? "Configuração da estação ausente.",
      availability: {
        kind: "unreachable" as const,
        origin: "",
        message: config.configIssue?.message ?? "Configuração da estação ausente.",
        cause: config.configIssue?.kind ?? "missing",
      },
    };
  }

  const connected = await connectToConfiguredServer();
  if (connected.kind === "ready") {
    await showApplication(connected.availability);
    return {
      ok: true,
      origin: config.serverOrigin,
      message: connected.availability.message,
      availability: connected.availability,
    };
  }

  if (connected.kind === "local_backend") {
    await showLocalBackendPage(connected.probe);
    return {
      ok: false,
      origin: config.serverOrigin,
      message: connected.probe.message,
      availability: {
        kind: "unreachable" as const,
        origin: config.serverOrigin,
        message: connected.probe.message,
        cause: connected.probe.code,
      },
    };
  }

  await showOfflinePage(connected.availability);
  return {
    ok: false,
    origin: config.serverOrigin,
    message: connected.availability.message,
    availability: connected.availability,
  };
}

async function runSmokeChecks(): Promise<void> {
  logDesktopStart("smoke_check", "run", "started");
  if (!mainWindow) throw new Error("Janela principal ausente no smoke.");
  const isolation = await mainWindow.webContents.executeJavaScript(`({
    hasRequire: typeof require !== "undefined",
    hasProcess: typeof process !== "undefined",
    hasCdsDesktop: !!(window.cdsDesktop && window.cdsDesktop.isDesktop === true),
    canGetInfo: typeof window.cdsDesktop?.getInfo === "function",
    canGetConnection: typeof window.cdsDesktop?.getConnection === "function",
    canRetry: typeof window.cdsDesktop?.retryConnection === "function"
  })`);

  const ok =
    isolation
    && isolation.hasRequire === false
    && isolation.hasProcess === false
    && isolation.hasCdsDesktop === true
    && isolation.canGetInfo === true
    && isolation.canGetConnection === true
    && isolation.canRetry === true;

  if (!ok) {
    logDesktopStart("smoke_check", "run", "failed");
    console.error("CDS_ELECTRON_SMOKE: isolamento falhou", isolation);
    shuttingDown = true;
    await stopNextProcess();
    app.exit(1);
    return;
  }

  console.log("CDS_ELECTRON_SMOKE: ok", {
    isolation,
    mode: config.mode,
    packaged: config.packaged,
    serverOrigin: config.serverOrigin,
    configIssue: config.configIssue?.kind ?? null,
    availability: lastAvailability?.kind ?? null,
    localProbe: lastLocalProbe?.code ?? null,
  });
  logDesktopStart("smoke_check", "run", "passed");
  shuttingDown = true;
  await stopNextProcess();
  logDesktopStart("electron_main", "app_exit", "requested", { exitCode: 0 });
  app.exit(0);
}

async function bootstrap(): Promise<void> {
  logDesktopStart("electron_main", "bootstrap", "started");
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  config = loadShellConfig();

  const diretorioEstacao = diretorioIdentidadeEstacao(app.getPath("userData"));
  try {
    inicializarIdentidadeEstacao(diretorioEstacao);
  } catch {
    inspecionarIdentidadeEstacao(diretorioEstacao);
  }

  const janelasEstacao = () => [mainWindow, obterPdvWindow()];
  const recusarEstacao = () => ({
    ok: false as const,
    codigo: "IPC_NAO_AUTORIZADO",
    message: "Remetente IPC não autorizado.",
  });

  registerDesktopIpc({
    getConnection: () => ({
      mode: config.mode,
      serverOrigin: config.serverOrigin ?? "",
      availability: lastAvailability,
    }),
    retryConnection: retryConnectionFromRenderer,
    abrirPdv: (event) => {
      if (!remetenteConfiavel(event, config.serverOrigin, [mainWindow])) {
        return { ok: false, criada: false, focada: false, message: "Remetente IPC não autorizado." };
      }
      return abrirOuFocarPdv({
        getMainWindow: () => mainWindow,
        getServerOrigin: () => config.serverOrigin,
        preloadPath,
      });
    },
    notificarF12: (event, payload) => {
      if (!remetenteConfiavel(event, config.serverOrigin, [mainWindow, obterPdvWindow()])) {
        return { ok: false };
      }
      if (payload !== undefined && payload !== null) return { ok: false };
      notificarF12Alterado();
      return { ok: true };
    },
    statusEstacao: (event) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) {
        return { estado: "indisponivel", estacaoId: null };
      }
      return statusEstacaoLocal(diretorioEstacao);
    },
    autenticarEstacao: async (event) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) return recusarEstacao();
      return executarOperacaoEstacao({
        diretorio: diretorioEstacao,
        origin: config.serverOrigin,
        operacao: "autenticar",
      });
    },
    vincularEstacao: async (event, terminalId) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) return recusarEstacao();
      const id = typeof terminalId === "number" ? terminalId : Number(terminalId);
      if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, codigo: "TERMINAL_INVALIDO", message: "Identificador de terminal inválido." };
      }
      return executarOperacaoEstacao({
        diretorio: diretorioEstacao,
        origin: config.serverOrigin,
        operacao: "vincular",
        terminalId: id,
      });
    },
    revogarEstacao: async (event) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) return recusarEstacao();
      return executarOperacaoEstacao({
        diretorio: diretorioEstacao,
        origin: config.serverOrigin,
        operacao: "revogar",
      });
    },
    renovarEstacao: async (event) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) return recusarEstacao();
      return executarOperacaoEstacao({
        diretorio: diretorioEstacao,
        origin: config.serverOrigin,
        operacao: "renovar",
      });
    },
    nomearEstacao: async (event, nome) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) return recusarEstacao();
      if (typeof nome !== "string") {
        return { ok: false, codigo: "NOME_OBRIGATORIO", message: "Informe um nome para identificar este PDV." };
      }
      return executarOperacaoEstacao({
        diretorio: diretorioEstacao,
        origin: config.serverOrigin,
        operacao: "nomear",
        nome,
      });
    },
    solicitarEstacao: async (event, nome) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) return recusarEstacao();
      if (typeof nome !== "string") {
        return { ok: false, codigo: "NOME_OBRIGATORIO", message: "Informe um nome para identificar este PDV." };
      }
      return executarOperacaoEstacao({
        diretorio: diretorioEstacao,
        origin: config.serverOrigin,
        operacao: "solicitar",
        nome,
      });
    },
    consultarEstacao: async (event) => {
      if (!remetenteConfiavel(event, config.serverOrigin, janelasEstacao())) return recusarEstacao();
      return executarOperacaoEstacao({
        diretorio: diretorioEstacao,
        origin: config.serverOrigin,
        operacao: "consultar",
      });
    },
  });

  console.log(
    `Electron mode=${config.mode} packaged=${config.packaged} server=${config.serverOrigin ?? "(none)"} source=${config.serverOriginSource} spawn=${config.allowSpawnNext}`,
  );
  logDesktopStart("electron_main", "configuration", "loaded", {
    mode: config.mode,
    packaged: config.packaged,
    serverOrigin: config.serverOrigin ?? "(none)",
    spawnNext: config.allowSpawnNext,
  });

  if (config.configIssue || !config.serverOrigin) {
    logDesktopStart("electron_main", "configuration", "blocked", {
      reason: config.configIssue?.kind ?? "missing_server_origin",
    });
    console.error(config.configIssue?.message ?? "Configuração da estação ausente.");
    await showConfigurePage();
    if (process.env.CDS_ELECTRON_SMOKE === "1") {
      await runSmokeChecks();
    }
    logDesktopStart("electron_main", "bootstrap", "completed", {
      screen: "configure",
    });
    return;
  }

  const connected = await connectToConfiguredServer();

  if (connected.kind === "ready") {
    logDesktopStart("electron_main", "server_connection", "ready", {
      health: connected.availability.kind,
    });
    await showApplication(connected.availability);
  } else if (connected.kind === "local_backend") {
    logDesktopStart("electron_main", "server_connection", "blocked", {
      reason: connected.probe.code,
    });
    await showLocalBackendPage(connected.probe);
  } else if (config.mode === "station") {
    logDesktopStart("electron_main", "server_connection", "offline", {
      health: connected.availability.kind,
    });
    await showOfflinePage(connected.availability);
  } else {
    throw new Error(connected.availability.message);
  }

  logDesktopStart("electron_main", "bootstrap", "completed", {
    screen: connected.kind,
  });
  if (process.env.CDS_ELECTRON_SMOKE === "1") {
    await runSmokeChecks();
  }
}

process.on("uncaughtException", (error) => {
  const fields = errorFields(error);
  logDesktopStart("electron_main", "uncaught_exception", "failure", fields);
  console.error("[cds-start-log] Falha não tratada no processo Electron.", fields);
  if (handlingUncaughtException) {
    app.exit(1);
    return;
  }
  handlingUncaughtException = true;
  shuttingDown = true;
  void stopNextProcess()
    .catch((stopError) => {
      logDesktopStart("next_backend", "stop", "failed", errorFields(stopError));
      stopNextProcessSyncFallback();
    })
    .finally(() => {
      logDesktopStart("electron_main", "app_exit", "requested", { exitCode: 1 });
      app.exit(1);
    });
});

process.on("unhandledRejection", (reason) => {
  logDesktopStart("electron_main", "unhandled_rejection", "failure", errorFields(reason));
  setImmediate(() => {
    throw reason instanceof Error ? reason : new Error("Unhandled promise rejection.");
  });
});

process.on("uncaughtExceptionMonitor", (error, origin) => {
  logDesktopStart("electron_main", "uncaught_exception_monitor", "observed", {
    ...errorFields(error),
    origin,
  });
});

app.on("child-process-gone", (_event, details) => {
  logDesktopStart("electron_child_process", "process_gone", "failure", {
    type: details.type,
    reason: details.reason,
    exitCode: details.exitCode,
  });
});

if (gotSingleInstanceLock) {
  app.whenReady().then(() => {
    logDesktopStart("electron_main", "app_ready", "completed");
    bootstrap().catch((error) => {
      const fields = errorFields(error);
      logDesktopStart("electron_main", "bootstrap", "failed", fields);
      console.error("[cds-start-log] Falha ao iniciar o shell Electron.", fields);
      void stopNextProcess().finally(() => app.exit(1));
    });
  }).catch((error) => {
    const fields = errorFields(error);
    logDesktopStart("electron_main", "app_ready", "failed", fields);
    console.error("[cds-start-log] Electron não ficou pronto.", fields);
    app.exit(1);
  });

  app.on("window-all-closed", () => {
    logDesktopStart("electron_main", "window_all_closed", "observed", {
      platform: process.platform,
    });
    if (process.platform !== "darwin") app.quit();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0 && app.isReady()) {
      bootstrap().catch((error) => {
        const fields = errorFields(error);
        logDesktopStart("electron_main", "activate_bootstrap", "failed", fields);
        console.error("[cds-start-log] Falha ao reabrir janela Electron.", fields);
      });
    }
  });

  app.on("before-quit", (event) => {
    logDesktopStart("electron_main", "before_quit", "observed", {
      alreadyShuttingDown: shuttingDown,
    });
    if (shuttingDown && !stopInFlight) return;
    event.preventDefault();
    shuttingDown = true;
    void stopNextProcess()
      .catch((error) => {
        logDesktopStart("next_backend", "stop", "failed", errorFields(error));
        console.error("[cds-start-log] Falha no encerramento gracioso do backend.");
        stopNextProcessSyncFallback();
      })
      .finally(() => {
        logDesktopStart("electron_main", "app_exit", "requested", { exitCode: 0 });
        app.exit(0);
      });
  });

  app.on("will-quit", () => {
    logDesktopStart("electron_main", "will_quit", "observed");
    const pid = readDesktopPid(projectRoot());
    if (pid && isPidAlive(pid)) {
      logDesktopStart("next_backend", "stop_fallback", "started", { pid });
      stopNextProcessSyncFallback();
    } else {
      clearDesktopPid(projectRoot());
    }
  });
}
