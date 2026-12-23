import { app, ipcMain, type IpcMainInvokeEvent } from "electron";
import type { ServerAvailability } from "./availability";
import type { ElectronShellMode } from "./config";
import type { EstadoEstacaoPublico } from "./estacao-identidade";

const CHANNEL_GET_INFO = "cds:desktop:getInfo";
const CHANNEL_GET_CONNECTION = "cds:desktop:getConnection";
const CHANNEL_RETRY = "cds:desktop:retryConnection";
const CHANNEL_PDV_ABRIR = "cds:pdv:abrir";
const CHANNEL_F12_NOTIFICAR = "cds:f12:notificar";
const CHANNEL_ESTACAO_STATUS = "cds:estacao:status";
const CHANNEL_ESTACAO_AUTENTICAR = "cds:estacao:autenticar";
const CHANNEL_ESTACAO_VINCULAR = "cds:estacao:vincular";
const CHANNEL_ESTACAO_REVOGAR = "cds:estacao:revogar";
const CHANNEL_ESTACAO_RENOVAR = "cds:estacao:renovar";
const CHANNEL_ESTACAO_NOMEAR = "cds:estacao:nomear";
const CHANNEL_ESTACAO_SOLICITAR = "cds:estacao:solicitar";
const CHANNEL_ESTACAO_CONSULTAR = "cds:estacao:consultar";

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

export type EstacaoOperacaoResultado = {
  ok: boolean;
  codigo?: string;
  message: string;
  dados?: unknown;
};

type DesktopIpcHandlers = {
  getConnection: () => DesktopConnectionInfo;
  retryConnection: () => Promise<RetryConnectionResult>;
  abrirPdv: (event: IpcMainInvokeEvent) => { ok: boolean; criada: boolean; focada: boolean; message: string };
  notificarF12: (event: IpcMainInvokeEvent, payload: unknown) => { ok: boolean };
  statusEstacao: (event: IpcMainInvokeEvent) => EstadoEstacaoPublico;
  autenticarEstacao: (event: IpcMainInvokeEvent) => Promise<EstacaoOperacaoResultado>;
  vincularEstacao: (event: IpcMainInvokeEvent, terminalId: unknown) => Promise<EstacaoOperacaoResultado>;
  revogarEstacao: (event: IpcMainInvokeEvent) => Promise<EstacaoOperacaoResultado>;
  renovarEstacao: (event: IpcMainInvokeEvent) => Promise<EstacaoOperacaoResultado>;
  nomearEstacao: (event: IpcMainInvokeEvent, nome: unknown) => Promise<EstacaoOperacaoResultado>;
  solicitarEstacao: (event: IpcMainInvokeEvent, nome: unknown) => Promise<EstacaoOperacaoResultado>;
  consultarEstacao: (event: IpcMainInvokeEvent) => Promise<EstacaoOperacaoResultado>;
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
  ipcMain.removeHandler(CHANNEL_ESTACAO_STATUS);
  ipcMain.removeHandler(CHANNEL_ESTACAO_AUTENTICAR);
  ipcMain.removeHandler(CHANNEL_ESTACAO_VINCULAR);
  ipcMain.removeHandler(CHANNEL_ESTACAO_REVOGAR);
  ipcMain.removeHandler(CHANNEL_ESTACAO_RENOVAR);
  ipcMain.removeHandler(CHANNEL_ESTACAO_NOMEAR);
  ipcMain.removeHandler(CHANNEL_ESTACAO_SOLICITAR);
  ipcMain.removeHandler(CHANNEL_ESTACAO_CONSULTAR);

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
  ipcMain.handle(CHANNEL_ESTACAO_STATUS, (event) => handlers.statusEstacao(event));
  ipcMain.handle(CHANNEL_ESTACAO_AUTENTICAR, (event) => handlers.autenticarEstacao(event));
  ipcMain.handle(CHANNEL_ESTACAO_VINCULAR, (event, terminalId) => handlers.vincularEstacao(event, terminalId));
  ipcMain.handle(CHANNEL_ESTACAO_REVOGAR, (event) => handlers.revogarEstacao(event));
  ipcMain.handle(CHANNEL_ESTACAO_RENOVAR, (event) => handlers.renovarEstacao(event));
  ipcMain.handle(CHANNEL_ESTACAO_NOMEAR, (event, nome) => handlers.nomearEstacao(event, nome));
  ipcMain.handle(CHANNEL_ESTACAO_SOLICITAR, (event, nome) => handlers.solicitarEstacao(event, nome));
  ipcMain.handle(CHANNEL_ESTACAO_CONSULTAR, (event) => handlers.consultarEstacao(event));
}

export const DESKTOP_IPC_CHANNELS = [
  CHANNEL_GET_INFO,
  CHANNEL_GET_CONNECTION,
  CHANNEL_RETRY,
  CHANNEL_PDV_ABRIR,
  CHANNEL_F12_NOTIFICAR,
  CHANNEL_ESTACAO_STATUS,
  CHANNEL_ESTACAO_AUTENTICAR,
  CHANNEL_ESTACAO_VINCULAR,
  CHANNEL_ESTACAO_REVOGAR,
  CHANNEL_ESTACAO_RENOVAR,
  CHANNEL_ESTACAO_NOMEAR,
  CHANNEL_ESTACAO_SOLICITAR,
  CHANNEL_ESTACAO_CONSULTAR,
] as const;
