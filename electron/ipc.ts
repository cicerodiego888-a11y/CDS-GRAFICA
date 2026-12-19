import { app, ipcMain, type IpcMainInvokeEvent } from "electron";
import type { ServerAvailability } from "./availability";
import type { ElectronShellMode } from "./config";

const CHANNEL_GET_INFO = "cds:desktop:getInfo";
const CHANNEL_GET_CONNECTION = "cds:desktop:getConnection";
const CHANNEL_RETRY = "cds:desktop:retryConnection";
const CHANNEL_PDV_ABRIR = "cds:pdv:abrir";
const CHANNEL_F12_NOTIFICAR = "cds:f12:notificar";

export type DesktopInfo = {
  shell: "electron";
  isDesktop: true;
  platform: NodeJS.Platform;
  electronVersion: string;
  appName: string;
  appVersion: string;
};

export type DesktopConnectionInfo = {
  mode: ElectronShellMode;
  /** Vazio quando empacotado sem configuração válida. */
  serverOrigin: string;
  availability: ServerAvailability | null;
};

export type RetryConnectionResult = {
  ok: boolean;
  origin: string;
  message: string;
  availability: ServerAvailability;
};

type DesktopIpcHandlers = {
  getConnection: () => DesktopConnectionInfo;
  retryConnection: () => Promise<RetryConnectionResult>;
  abrirPdv: (event: IpcMainInvokeEvent) => { ok: boolean; criada: boolean; focada: boolean; message: string };
  notificarF12: (event: IpcMainInvokeEvent, payload: unknown) => { ok: boolean };
};

/**
 * IPC mínimo e allowlisted. Sem filesystem, sem PostgreSQL, sem credenciais.
 */
export function registerDesktopIpc(handlers: DesktopIpcHandlers): void {
  ipcMain.removeHandler(CHANNEL_GET_INFO);
  ipcMain.removeHandler(CHANNEL_GET_CONNECTION);
  ipcMain.removeHandler(CHANNEL_RETRY);
  ipcMain.removeHandler(CHANNEL_PDV_ABRIR);
  ipcMain.removeHandler(CHANNEL_F12_NOTIFICAR);

  ipcMain.handle(CHANNEL_GET_INFO, (): DesktopInfo => ({
    shell: "electron",
    isDesktop: true,
    platform: process.platform,
    electronVersion: process.versions.electron ?? "unknown",
    appName: app.getName(),
    appVersion: app.getVersion(),
  }));

  ipcMain.handle(CHANNEL_GET_CONNECTION, (): DesktopConnectionInfo => handlers.getConnection());
  ipcMain.handle(CHANNEL_RETRY, async (): Promise<RetryConnectionResult> => handlers.retryConnection());
  ipcMain.handle(CHANNEL_PDV_ABRIR, (event) => handlers.abrirPdv(event));
  ipcMain.handle(CHANNEL_F12_NOTIFICAR, (event, payload) => handlers.notificarF12(event, payload));
}

export const DESKTOP_IPC_CHANNELS = [
  CHANNEL_GET_INFO,
  CHANNEL_GET_CONNECTION,
  CHANNEL_RETRY,
  CHANNEL_PDV_ABRIR,
  CHANNEL_F12_NOTIFICAR,
] as const;
