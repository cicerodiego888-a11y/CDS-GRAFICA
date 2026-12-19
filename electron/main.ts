import { app, BrowserWindow, session } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { canLoadApplication, probeServerAvailability, type ServerAvailability } from "./availability";
import { loadElectronConfig, type ElectronShellConfig } from "./config";
import { registerDesktopIpc } from "./ipc";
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
let lastAvailability: ServerAvailability | null = null;
let lastLocalProbe: LocalBackendProbe | null = null;
let config: ElectronShellConfig = loadShellConfig();

const gotSingleInstanceLock = app.requestSingleInstanceLock();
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
        console.error("Falha ao reabrir após segunda instância:", error);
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

function projectRoot(): string {
  return path.resolve(__dirname, "..");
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
    if (pid && isPidAlive(pid)) {
      await stopProcessTreeGracefully(pid);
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
  const availability = await probeServerAvailability({
    origin: config.serverOrigin,
    readinessPath: config.readinessPath,
    timeoutMs: config.probeTimeoutMs,
  });
  lastAvailability = availability;
  return availability;
}

async function waitForNextReady(): Promise<ServerAvailability> {
  const started = Date.now();
  let last: ServerAvailability | null = null;

  while (Date.now() - started < config.readinessTimeoutMs) {
    last = await probeOnce();
    if (canLoadApplication(last)) return last;
    await new Promise((resolve) => setTimeout(resolve, config.readinessPollMs));
  }

  throw new Error(
    last?.message
      ?? `Next.js não respondeu em ${config.serverOrigin} (${config.readinessTimeoutMs}ms).`,
  );
}

function spawnLocalNextBackend(): ChildProcess {
  const root = projectRoot();
  reclaimDesktopOrphanPid(root);
  const child = spawnNextWithFiscalKey({
    root,
    preferProductionStart: false,
    hostname: "127.0.0.1",
    port: "3000",
    stdio: "inherit",
  });

  if (child.pid) {
    writeDesktopPid(root, child.pid);
  }

  child.on("exit", (code, signal) => {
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
  const win = new BrowserWindow({
    width: config.windowWidth,
    height: config.windowHeight,
    show: false,
    autoHideMenuBar: true,
    webPreferences: createSecureWebPreferences(preloadPath()),
  });

  win.once("ready-to-show", () => {
    win.show();
  });

  win.on("closed", () => {
    mainWindow = null;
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
  await mainWindow.loadURL(config.serverOrigin);
}

async function ensureLocalBackendReady(): Promise<
  { ok: true; availability: ServerAvailability } | { ok: false; probe: LocalBackendProbe }
> {
  reclaimDesktopOrphanPid(projectRoot());
  const probe = await probeLocalPostgres(projectRoot());
  lastLocalProbe = probe;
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
    console.log(`Next.js já responde em ${config.serverOrigin}; spawn omitido (pid=${adopted}).`);
  } else {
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
  shuttingDown = true;
  await stopNextProcess();
  app.exit(0);
}

async function bootstrap(): Promise<void> {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  config = loadShellConfig();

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
      const id = payload && typeof payload === "object" && "caixaSessaoId" in payload
        ? Number((payload as { caixaSessaoId: unknown }).caixaSessaoId)
        : NaN;
      if (!Number.isInteger(id) || id <= 0) return { ok: false };
      notificarF12Alterado(id);
      return { ok: true };
    },
  });

  console.log(
    `Electron mode=${config.mode} packaged=${config.packaged} server=${config.serverOrigin ?? "(none)"} source=${config.serverOriginSource} spawn=${config.allowSpawnNext}`,
  );

  if (config.configIssue || !config.serverOrigin) {
    console.error(config.configIssue?.message ?? "Configuração da estação ausente.");
    await showConfigurePage();
    if (process.env.CDS_ELECTRON_SMOKE === "1") {
      await runSmokeChecks();
    }
    return;
  }

  const connected = await connectToConfiguredServer();

  if (connected.kind === "ready") {
    await showApplication(connected.availability);
  } else if (connected.kind === "local_backend") {
    await showLocalBackendPage(connected.probe);
  } else if (config.mode === "station") {
    await showOfflinePage(connected.availability);
  } else {
    throw new Error(connected.availability.message);
  }

  if (process.env.CDS_ELECTRON_SMOKE === "1") {
    await runSmokeChecks();
  }
}

if (gotSingleInstanceLock) {
  app.whenReady().then(() => {
    bootstrap().catch((error) => {
      console.error("Falha ao iniciar o shell Electron:", error);
      void stopNextProcess().finally(() => app.exit(1));
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0 && app.isReady()) {
      bootstrap().catch((error) => {
        console.error("Falha ao reabrir janela Electron:", error);
      });
    }
  });

  app.on("before-quit", (event) => {
    if (shuttingDown && !stopInFlight) return;
    event.preventDefault();
    shuttingDown = true;
    void stopNextProcess()
      .catch((error) => {
        console.error("Falha no encerramento gracioso do backend:", error);
        stopNextProcessSyncFallback();
      })
      .finally(() => {
        app.exit(0);
      });
  });

  app.on("will-quit", () => {
    const pid = readDesktopPid(projectRoot());
    if (pid && isPidAlive(pid)) {
      stopNextProcessSyncFallback();
    } else {
      clearDesktopPid(projectRoot());
    }
  });
}
