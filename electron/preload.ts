import { contextBridge, ipcRenderer } from "electron";

/**
 * Preload isolado: só expõe metadados, conexão e abertura controlada do PDV.
 * Sem require dinâmico, sem filesystem, sem PostgreSQL, sem env de banco.
 * Nenhuma URL arbitrária é enviada ao processo principal.
 */

const CHANNEL_GET_INFO = "cds:desktop:getInfo";
const CHANNEL_GET_CONNECTION = "cds:desktop:getConnection";
const CHANNEL_RETRY = "cds:desktop:retryConnection";
const CHANNEL_PDV_ABRIR = "cds:pdv:abrir";
const CHANNEL_F12_NOTIFICAR = "cds:f12:notificar";
const CHANNEL_F12_ALTERADO = "cds:f12:alterado";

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
    serverOrigin: string;
    availability: unknown;
  }>;
  retryConnection: () => Promise<{
    ok: boolean;
    origin: string;
    message: string;
    availability: unknown;
  }>;
  abrirPdv: () => Promise<{
    ok: boolean;
    criada: boolean;
    focada: boolean;
    message: string;
  }>;
  notificarF12Alterado: (caixaSessaoId: number) => Promise<{ ok: boolean }>;
  onF12Alterado: (listener: (payload: { caixaSessaoId: number }) => void) => () => void;
};

const api: CdsDesktopApi = {
  isDesktop: true,
  getInfo: () => ipcRenderer.invoke(CHANNEL_GET_INFO),
  getConnection: () => ipcRenderer.invoke(CHANNEL_GET_CONNECTION),
  retryConnection: () => ipcRenderer.invoke(CHANNEL_RETRY),
  abrirPdv: () => ipcRenderer.invoke(CHANNEL_PDV_ABRIR),
  notificarF12Alterado: (caixaSessaoId: number) =>
    ipcRenderer.invoke(CHANNEL_F12_NOTIFICAR, { caixaSessaoId }),
  onF12Alterado: (listener) => {
    const wrapped = (_event: unknown, payload: { caixaSessaoId: number }) => {
      listener(payload);
    };
    ipcRenderer.on(CHANNEL_F12_ALTERADO, wrapped);
    return () => {
      ipcRenderer.removeListener(CHANNEL_F12_ALTERADO, wrapped);
    };
  },
};

contextBridge.exposeInMainWorld("cdsDesktop", api);
