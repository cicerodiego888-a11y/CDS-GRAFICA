import { app, BrowserWindow, session } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { canLoadApplication, probeServerAvailability, type ServerAvailability } from "./availability";
import { loadElectronConfig, type ElectronShellConfig } from "./config";
import { registerDesktopIpc } from "./ipc";
import { createSecureWebPreferences } from "./security";

let mainWindow: BrowserWindow | null = null;
let nextProcess: ChildProcess | null = null;
let shuttingDown = false;
let lastAvailability: ServerAvailability | null = null;
let config: ElectronShellConfig = loadShellConfig();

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

function shellPagePath(fileName: "offline.html" | "configure.html"): string {
  const besideMain = path.join(__dirname, fileName);
  if (existsSync(besideMain)) return besideMain;
  return path.join(projectRoot(), "electron", fileName);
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

async function waitForNextReadyInDev(): Promise<ServerAvailability> {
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

function spawnNextDev(): ChildProcess {
  const root = projectRoot();
  const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const env = { ...process.env };
  delete env.CDS_FISCAL_ENCRYPTION_KEY;
  const child = spawn(process.execPath, [nextCli, "dev", "--hostname", "127.0.0.1", "--port", "3000"], {
    cwd: root,
    env,
    stdio: "inherit",
    windowsHide: true,
  });

  child.on("exit", (code, signal) => {
    nextProcess = null;
    if (!shuttingDown && code && code !== 0) {
      console.error(`Next.js encerrou inesperadamente (code=${code}, signal=${signal ?? "none"}).`);
      app.quit();
    }
  });

  return child;
}

function stopNextProcess(): void {
  if (!nextProcess || nextProcess.killed) return;
  const child = nextProcess;
  nextProcess = null;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  child.kill("SIGTERM");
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

  // Bloqueia navegação para origens fora do servidor configurado (e páginas locais file:).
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

async function connectToConfiguredServer(): Promise<ServerAvailability> {
  if (!config.serverOrigin) {
    throw new Error("connect sem serverOrigin");
  }

  if (config.mode === "dev" && config.allowSpawnNext) {
    const initial = await probeOnce();
    if (!canLoadApplication(initial)) {
      nextProcess = spawnNextDev();
    } else {
      console.log(`Next.js já responde em ${config.serverOrigin}; spawn omitido.`);
    }
    return waitForNextReadyInDev();
  }

  // Modo estação (ou open sem spawn): uma verificação clara, sem fallback para localhost.
  const availability = await probeOnce();
  if (!canLoadApplication(availability)) {
    console.error(availability.message);
    console.error("Modo estação: sem fallback silencioso para outro host/porta (ex.: 127.0.0.1:3000).");
  }
  return availability;
}

async function retryConnectionFromRenderer() {
  // Relê env/arquivos — permite corrigir cds-station.json sem reiniciar o processo.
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

  const availability = await probeOnce();
  if (canLoadApplication(availability)) {
    await showApplication(availability);
    return {
      ok: true,
      origin: config.serverOrigin,
      message: availability.message,
      availability,
    };
  }
  await showOfflinePage(availability);
  return {
    ok: false,
    origin: config.serverOrigin,
    message: availability.message,
    availability,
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
    stopNextProcess();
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
  });
  shuttingDown = true;
  stopNextProcess();
  app.exit(0);
}

async function bootstrap(): Promise<void> {
  // Sem permissões privilegiadas extras; sessão padrão do Electron preserva cookies httpOnly do Next.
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

  const availability = await connectToConfiguredServer();

  if (canLoadApplication(availability)) {
    await showApplication(availability);
  } else if (config.mode === "station") {
    await showOfflinePage(availability);
  } else {
    throw new Error(availability.message);
  }

  if (process.env.CDS_ELECTRON_SMOKE === "1") {
    await runSmokeChecks();
  }
}

app.whenReady().then(() => {
  bootstrap().catch((error) => {
    console.error("Falha ao iniciar o shell Electron:", error);
    stopNextProcess();
    app.exit(1);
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

app.on("before-quit", () => {
  shuttingDown = true;
  stopNextProcess();
});

app.on("will-quit", () => {
  stopNextProcess();
});
