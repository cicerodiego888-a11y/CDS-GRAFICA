import type { EmpresaConfig } from "@/db/schema";

export type ConfiguracaoFiscalPublica = Pick<
  NonNullable<EmpresaConfig["fiscal"]>,
  | "ambiente"
  | "serieNfe"
  | "proximoNumeroNfe"
  | "serieNfce"
  | "proximoNumeroNfce"
  | "serieNfse"
  | "proximoNumeroNfse"
  | "provedorNfse"
  | "cfopPadrao"
  | "aliquotaIss"
  | "codigoServicoPadrao"
>;

export function projetarConfiguracaoFiscalPublica(
  fiscal: EmpresaConfig["fiscal"] | null | undefined,
): ConfiguracaoFiscalPublica {
  return {
    ambiente: fiscal?.ambiente,
    serieNfe: fiscal?.serieNfe,
    proximoNumeroNfe: fiscal?.proximoNumeroNfe,
    serieNfce: fiscal?.serieNfce,
    proximoNumeroNfce: fiscal?.proximoNumeroNfce,
    serieNfse: fiscal?.serieNfse,
    proximoNumeroNfse: fiscal?.proximoNumeroNfse,
    provedorNfse: fiscal?.provedorNfse,
    cfopPadrao: fiscal?.cfopPadrao,
    aliquotaIss: fiscal?.aliquotaIss,
    codigoServicoPadrao: fiscal?.codigoServicoPadrao,
  };
}
