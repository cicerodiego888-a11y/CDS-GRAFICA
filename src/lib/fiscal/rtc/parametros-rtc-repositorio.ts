import type { StatusParametroRtc } from "./validar-parametros-rtc.ts";

export type VersaoParametroRtc = {
  id: number;
  empresaId: number;
  codigoVersao: string;
  vigenciaInicio: string;
  vigenciaFim: string | null;
  aliquotaIbsUf: string | null;
  aliquotaIbsMun: string | null;
  aliquotaCbs: string | null;
  reducaoBasePercentual: string | null;
  fonteInformacao: string | null;
  informadoPor: number;
  substituiId: number | null;
  status: StatusParametroRtc;
  ativadoPor: number | null;
  ativadoEm: string | null;
  encerradoPor: number | null;
  encerradoEm: string | null;
};

export type NovaVersaoParametroRtc = Omit<VersaoParametroRtc, "id">;

export interface RepositorioParametrosRtc {
  emTransacao<T>(empresaId: number, trabalho: (repo: RepositorioParametrosRtc) => Promise<T>): Promise<T>;
  listarDaEmpresa(empresaId: number): Promise<VersaoParametroRtc[]>;
  obterDaEmpresa(empresaId: number, id: number): Promise<VersaoParametroRtc | null>;
  inserir(versao: NovaVersaoParametroRtc): Promise<VersaoParametroRtc>;
  atualizar(versao: VersaoParametroRtc): Promise<VersaoParametroRtc>;
}
