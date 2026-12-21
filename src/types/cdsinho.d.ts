export {};

type CdsinhoApi = {
  init: (opcoes?: Record<string, unknown>) => void;
  sucesso: (mensagem?: string) => void;
  erro: (mensagem?: string, titulo?: string) => void;
  transmitindoNFCe: (mensagem?: string) => void;
  nfceAutorizada: (mensagem?: string) => void;
  acenar: (mensagem?: string) => void;
  falar: (mensagem?: string, tempoMs?: number) => void;
  destruir: () => void;
};

declare global {
  interface Window {
    CDSinho?: CdsinhoApi;
  }
}
