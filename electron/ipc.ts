import { app, ipcMain } from "electron";
import type { ServerAvailability } from "./availability";
import type { ElectronShellMode } from "./config";

const CHANNEL_GET_INFO = "cds:desktop:getInfo";
const CHANNEL_GET_CONNECTION = "cds:desktop:getConnection";
const CHANNEL_RETRY = "cds:desktop:retryConnection";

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
};

/**
 * IPC mínimo e allowlisted. Sem filesystem, sem PostgreSQL, sem credenciais.
 */
export function registerDesktopIpc(handlers: DesktopIpcHandlers): void {
  ipcMain.removeHandler(CHANNEL_GET_INFO);
  ipcMain.removeHandler(CHANNEL_GET_CONNECTION);
  ipcMain.removeHandler(CHANNEL_RETRY);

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
}

export const DESKTOP_IPC_CHANNELS = [
  CHANNEL_GET_INFO,
  CHANNEL_GET_CONNECTION,
  CHANNEL_RETRY,
] as const;
