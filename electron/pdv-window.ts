import { BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { createSecureWebPreferences } from "./security";

export type AbrirPdvResultado = {
  ok: boolean;
  criada: boolean;
  focada: boolean;
  message: string;
};

type PdvWindowDeps = {
  getMainWindow: () => BrowserWindow | null;
  getServerOrigin: () => string | null;
  preloadPath: () => string;
};

let pdvWindow: BrowserWindow | null = null;

function origemPermitida(url: string, serverOrigin: string | null): boolean {
  if (!serverOrigin) return false;
  if (url.startsWith("file:")) return true;
  try {
    return new URL(url).origin === new URL(serverOrigin).origin;
  } catch {
    return false;
  }
}

function anexarPoliticas(win: BrowserWindow, getServerOrigin: () => string | null): void {
  win.webContents.on("will-navigate", (event, url) => {
    if (!origemPermitida(url, getServerOrigin())) {
      event.preventDefault();
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
}

export function obterPdvWindow(): BrowserWindow | null {
  if (pdvWindow && !pdvWindow.isDestroyed()) return pdvWindow;
  return null;
}

export function abrirOuFocarPdv(deps: PdvWindowDeps): AbrirPdvResultado {
  const origin = deps.getServerOrigin();
  if (!origin) {
    return { ok: false, criada: false, focada: false, message: "Origem do servidor não configurada." };
  }

  const existente = obterPdvWindow();
  if (existente) {
    if (existente.isMinimized()) existente.restore();
    if (!existente.isMaximized()) existente.maximize();
    existente.show();
    existente.focus();
    return { ok: true, criada: false, focada: true, message: "Janela PDV já aberta; foco restaurado." };
  }

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    autoHideMenuBar: true,
    title: "CDS-PDV",
    webPreferences: createSecureWebPreferences(deps.preloadPath()),
  });
  win.on("page-title-updated", (event) => {
    event.preventDefault();
    win.setTitle("CDS-PDV");
  });

  pdvWindow = win;
  win.once("ready-to-show", () => {
    if (!win.isMaximized()) win.maximize();
    win.show();
  });
  win.on("closed", () => {
    if (pdvWindow === win) pdvWindow = null;
  });
  anexarPoliticas(win, deps.getServerOrigin);

  const destino = new URL("/pdv", origin).toString();
  void win.loadURL(destino);

  return { ok: true, criada: true, focada: true, message: "Janela PDV criada." };
}

export function janelasDesktop(): BrowserWindow[] {
  return BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed());
}

export function notificarF12Alterado(): void {
  for (const win of janelasDesktop()) {
    win.webContents.send("cds:f12:alterado");
  }
}

export function remetenteConfiavel(
  event: IpcMainInvokeEvent,
  serverOrigin: string | null,
  permitidas: Array<BrowserWindow | null>,
): boolean {
  const sender = event.sender;
  const autorizada = permitidas.some((win) => win && !win.isDestroyed() && win.webContents === sender);
  if (!autorizada) return false;
  if (event.senderFrame && event.senderFrame !== sender.mainFrame) return false;
  return origemPermitida(sender.getURL(), serverOrigin);
}
