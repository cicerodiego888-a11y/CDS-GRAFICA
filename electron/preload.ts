import { contextBridge, ipcRenderer } from "electron";

/**
 * Preload isolado: só expõe metadados, conexão e abertura controlada do PDV.
 * Sem require dinâmico, sem filesystem, sem PostgreSQL, sem env de banco.
 * Nenhuma URL arbitrária é enviada ao processo principal.
 * A identidade da estação expõe só estado público; a credencial permanece no processo principal.
 */

const CHANNEL_GET_INFO = "cds:desktop:getInfo";
const CHANNEL_GET_CONNECTION = "cds:desktop:getConnection";
const CHANNEL_RETRY = "cds:desktop:retryConnection";
const CHANNEL_PDV_ABRIR = "cds:pdv:abrir";
const CHANNEL_F12_NOTIFICAR = "cds:f12:notificar";
const CHANNEL_F12_ALTERADO = "cds:f12:alterado";
const CHANNEL_ESTACAO_STATUS = "cds:estacao:status";
const CHANNEL_ESTACAO_AUTENTICAR = "cds:estacao:autenticar";
const CHANNEL_ESTACAO_VINCULAR = "cds:estacao:vincular";
const CHANNEL_ESTACAO_REVOGAR = "cds:estacao:revogar";
const CHANNEL_ESTACAO_RENOVAR = "cds:estacao:renovar";
const CHANNEL_ESTACAO_NOMEAR = "cds:estacao:nomear";
const CHANNEL_ESTACAO_SOLICITAR = "cds:estacao:solicitar";
const CHANNEL_ESTACAO_CONSULTAR = "cds:estacao:consultar";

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
  notificarF12Alterado: () => Promise<{ ok: boolean }>;
  onF12Alterado: (listener: () => void) => () => void;
  getEstacaoStatus: () => Promise<{
    estado: "pronta" | "ausente" | "corrompida" | "indisponivel";
    estacaoId: string | null;
  }>;
  autenticarEstacao: () => Promise<{ ok: boolean; codigo?: string; message: string; dados?: unknown }>;
  vincularEstacao: (terminalId: number) => Promise<{ ok: boolean; codigo?: string; message: string; dados?: unknown }>;
  revogarEstacao: () => Promise<{ ok: boolean; codigo?: string; message: string; dados?: unknown }>;
  renovarEstacao: () => Promise<{ ok: boolean; codigo?: string; message: string; dados?: unknown }>;
  nomearEstacao: (nome: string) => Promise<{ ok: boolean; codigo?: string; message: string; dados?: unknown }>;
  solicitarEstacao: (nome: string) => Promise<{ ok: boolean; codigo?: string; message: string; dados?: unknown }>;
  consultarEstacao: () => Promise<{ ok: boolean; codigo?: string; message: string; dados?: unknown }>;
};

const api: CdsDesktopApi = {
  isDesktop: true,
  getInfo: () => ipcRenderer.invoke(CHANNEL_GET_INFO),
  getConnection: () => ipcRenderer.invoke(CHANNEL_GET_CONNECTION),
  retryConnection: () => ipcRenderer.invoke(CHANNEL_RETRY),
  abrirPdv: () => ipcRenderer.invoke(CHANNEL_PDV_ABRIR),
  notificarF12Alterado: () => ipcRenderer.invoke(CHANNEL_F12_NOTIFICAR),
  onF12Alterado: (listener) => {
    const wrapped = () => {
      listener();
    };
    ipcRenderer.on(CHANNEL_F12_ALTERADO, wrapped);
    return () => {
      ipcRenderer.removeListener(CHANNEL_F12_ALTERADO, wrapped);
    };
  },
  getEstacaoStatus: () => ipcRenderer.invoke(CHANNEL_ESTACAO_STATUS),
  autenticarEstacao: () => ipcRenderer.invoke(CHANNEL_ESTACAO_AUTENTICAR),
  vincularEstacao: (terminalId) => ipcRenderer.invoke(CHANNEL_ESTACAO_VINCULAR, terminalId),
  revogarEstacao: () => ipcRenderer.invoke(CHANNEL_ESTACAO_REVOGAR),
  renovarEstacao: () => ipcRenderer.invoke(CHANNEL_ESTACAO_RENOVAR),
  nomearEstacao: (nome) => ipcRenderer.invoke(CHANNEL_ESTACAO_NOMEAR, nome),
  solicitarEstacao: (nome) => ipcRenderer.invoke(CHANNEL_ESTACAO_SOLICITAR, nome),
  consultarEstacao: () => ipcRenderer.invoke(CHANNEL_ESTACAO_CONSULTAR),
};

contextBridge.exposeInMainWorld("cdsDesktop", api);
