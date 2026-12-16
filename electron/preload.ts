import { contextBridge, ipcRenderer } from "electron";

/**
 * Preload isolado: só expõe metadados e conexão via canais allowlisted.
 * Sem require dinâmico, sem filesystem, sem PostgreSQL, sem env de banco.
 */

const CHANNEL_GET_INFO = "cds:desktop:getInfo";
const CHANNEL_GET_CONNECTION = "cds:desktop:getConnection";
const CHANNEL_RETRY = "cds:desktop:retryConnection";

export type CdsDesktopApi = {
  isDesktop: true;
  getInfo: () => Promise<{
    shell: "electron";
    isDesktop: true;
    platform: string;
    electronVersion: string;
    appName: string;
    appVersion: string;
  }>;
  getConnection: () => Promise<{
    mode: "dev" | "station";
    /** Vazio quando a estação empacotada ainda não tem URL válida. */
    serverOrigin: string;
    availability: unknown;
  }>;
  retryConnection: () => Promise<{
    ok: boolean;
    origin: string;
    message: string;
    availability: unknown;
  }>;
};

const api: CdsDesktopApi = {
  isDesktop: true,
  getInfo: () => ipcRenderer.invoke(CHANNEL_GET_INFO),
  getConnection: () => ipcRenderer.invoke(CHANNEL_GET_CONNECTION),
  retryConnection: () => ipcRenderer.invoke(CHANNEL_RETRY),
};

contextBridge.exposeInMainWorld("cdsDesktop", api);
