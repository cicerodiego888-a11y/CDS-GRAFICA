export {};

type CdsDesktopApi = {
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

declare global {
  interface Window {
    cdsDesktop?: CdsDesktopApi;
  }
}
