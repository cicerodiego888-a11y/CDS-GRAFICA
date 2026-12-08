export type FiscalEditableSettings = {
  serieNfe: string;
  proximoNumeroNfe: number;
  serieNfce: string;
  proximoNumeroNfce: number;
  serieNfse: string;
  proximoNumeroNfse: number;
  cfopPadrao: string;
  aliquotaIss: number;
  codigoServicoPadrao: string;
};

const numeroFiscalValido = (value: number) =>
  Number.isSafeInteger(value) && value >= 1 && value <= 999_999_999;

export function validarConfiguracaoFiscalEditavel(settings: FiscalEditableSettings): string | null {
  if (!/^\d{1,3}$/.test(settings.serieNfe)) return "A série NF-e deve conter de 1 a 3 dígitos.";
  if (!numeroFiscalValido(settings.proximoNumeroNfe)) return "O próximo número NF-e deve estar entre 1 e 999999999.";
  if (!/^\d{1,3}$/.test(settings.serieNfce)) return "A série NFC-e deve conter de 1 a 3 dígitos.";
  if (!numeroFiscalValido(settings.proximoNumeroNfce)) return "O próximo número NFC-e deve estar entre 1 e 999999999.";
  if (!/^[\p{L}\p{N}_-]{1,10}$/u.test(settings.serieNfse)) return "A série RPS deve conter de 1 a 10 letras ou números.";
  if (!numeroFiscalValido(settings.proximoNumeroNfse)) return "O próximo número RPS deve estar entre 1 e 999999999.";
  if (!/^\d{4}$/.test(settings.cfopPadrao)) return "O CFOP padrão deve conter 4 dígitos.";
  if (!Number.isFinite(settings.aliquotaIss) || settings.aliquotaIss < 0 || settings.aliquotaIss > 100) {
    return "A alíquota de ISS deve estar entre 0 e 100.";
  }
  if (Math.round(settings.aliquotaIss * 100) !== settings.aliquotaIss * 100) {
    return "A alíquota de ISS pode ter no máximo 2 casas decimais.";
  }
  if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(settings.codigoServicoPadrao)) {
    return "O código de serviço deve seguir o formato da lista LC 116, por exemplo 13.05.";
  }
  return null;
}

export function validarProvedorNfse(value: string, supported: readonly string[]) {
  return supported.includes(value);
}
