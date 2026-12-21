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
};

declare global {
  interface Window {
    cdsDesktop?: CdsDesktopApi;
  }
}
