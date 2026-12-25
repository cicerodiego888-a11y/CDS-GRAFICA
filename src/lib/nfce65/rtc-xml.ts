/**
 * Serialização XML RTC da NFC-e.
 * Origem: CDS Sistemas `rtc/rtcXmlNfce.js` e `rtc/rtcXmlNfeVenda.js`.
 * Não recalcula tributos. Não inventa CST, cClassTrib nem alíquota.
 * Padrão desligado. Com RTC habilitado e dados incompletos, o chamador bloqueia.
 */

import type { TributosRtcXmlNfce65 } from "./contratos.ts";

export const RTC_XML_NFCE_HABILITADO_PADRAO = false;
const ZERO_RTC_NAO_CALCULADO = "0.00";

function ehNumeroFinito(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor);
}

function formatNumber(valor: number, casas: number): string {
  return valor.toFixed(casas);
}

function round2(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export function resolverRtcXmlNfceHabilitado(habilitado: boolean | undefined): boolean {
  if (habilitado === true) return true;
  if (habilitado === false) return false;
  return RTC_XML_NFCE_HABILITADO_PADRAO;
}

export function resultadoRtcItemValido(resultado: TributosRtcXmlNfce65 | null | undefined): resultado is TributosRtcXmlNfce65 {
  if (resultado == null || typeof resultado !== "object") return false;
  if (typeof resultado.cstIbsCbs !== "string" || !/^\d{3}$/.test(resultado.cstIbsCbs)) return false;
  if (typeof resultado.cClassTrib !== "string" || !/^\d{6}$/.test(resultado.cClassTrib)) return false;
  return (
    ehNumeroFinito(resultado.baseCalculoUtilizada)
    && ehNumeroFinito(resultado.aliquotaIbsUf)
    && ehNumeroFinito(resultado.aliquotaIbsMun)
    && ehNumeroFinito(resultado.aliquotaCbs)
    && ehNumeroFinito(resultado.ibsUf)
    && ehNumeroFinito(resultado.ibsMunicipio)
    && ehNumeroFinito(resultado.ibsTotal)
    && ehNumeroFinito(resultado.cbs)
  );
}

export function montarXmlIsItem(resultadoRtc: TributosRtcXmlNfce65 | null | undefined): string {
  if (!resultadoRtcItemValido(resultadoRtc)) return "";
  const bloco = resultadoRtc.is;
  if (!bloco || bloco.aplicavel !== true) return "";
  if (typeof bloco.cstIs !== "string" || !/^\d{3}$/.test(bloco.cstIs)) return "";
  if (typeof bloco.cClassTribIs !== "string" || !/^\d{6}$/.test(bloco.cClassTribIs)) return "";
  if (!ehNumeroFinito(bloco.baseCalculoUtilizada) || !ehNumeroFinito(bloco.aliquota) || !ehNumeroFinito(bloco.valor)) {
    return "";
  }
  return `<IS><CSTIS>${bloco.cstIs}</CSTIS><cClassTribIS>${bloco.cClassTribIs}</cClassTribIS>`
    + `<vBCIS>${formatNumber(bloco.baseCalculoUtilizada, 2)}</vBCIS>`
    + `<pIS>${formatNumber(bloco.aliquota, 4)}</pIS>`
    + `<vIS>${formatNumber(bloco.valor, 2)}</vIS></IS>`;
}

export function montarXmlIbscbsItem(resultadoRtc: TributosRtcXmlNfce65 | null | undefined): string {
  if (!resultadoRtcItemValido(resultadoRtc)) return "";
  return `<IBSCBS><CST>${resultadoRtc.cstIbsCbs}</CST><cClassTrib>${resultadoRtc.cClassTrib}</cClassTrib>`
    + `<gIBSCBS><vBC>${formatNumber(resultadoRtc.baseCalculoUtilizada, 2)}</vBC>`
    + `<gIBSUF><pIBSUF>${formatNumber(resultadoRtc.aliquotaIbsUf, 4)}</pIBSUF>`
    + `<vIBSUF>${formatNumber(resultadoRtc.ibsUf, 2)}</vIBSUF></gIBSUF>`
    + `<gIBSMun><pIBSMun>${formatNumber(resultadoRtc.aliquotaIbsMun, 4)}</pIBSMun>`
    + `<vIBSMun>${formatNumber(resultadoRtc.ibsMunicipio, 2)}</vIBSMun></gIBSMun>`
    + `<vIBS>${formatNumber(resultadoRtc.ibsTotal, 2)}</vIBS>`
    + `<gCBS><pCBS>${formatNumber(resultadoRtc.aliquotaCbs, 4)}</pCBS>`
    + `<vCBS>${formatNumber(resultadoRtc.cbs, 2)}</vCBS></gCBS></gIBSCBS></IBSCBS>`;
}

export function montarXmlImpostoRtcItem(resultadoRtc: TributosRtcXmlNfce65 | null | undefined): string {
  if (!resultadoRtcItemValido(resultadoRtc)) return "";
  return `${montarXmlIsItem(resultadoRtc)}${montarXmlIbscbsItem(resultadoRtc)}`;
}

export function montarXmlTotaisRtcNfce(
  resultadosRtcItens: readonly TributosRtcXmlNfce65[],
  vNFLegado: string,
): string {
  const lista = resultadosRtcItens.filter(resultadoRtcItemValido);
  if (lista.length === 0) return "";

  let vBCIBSCBS = 0;
  let vIBSUF = 0;
  let vIBSMun = 0;
  let vIBS = 0;
  let vCBS = 0;
  let vIS = 0;
  for (const item of lista) {
    vBCIBSCBS = round2(vBCIBSCBS + item.baseCalculoUtilizada);
    vIBSUF = round2(vIBSUF + item.ibsUf);
    vIBSMun = round2(vIBSMun + item.ibsMunicipio);
    vIBS = round2(vIBS + item.ibsTotal);
    vCBS = round2(vCBS + item.cbs);
    if (item.is && item.is.aplicavel === true && ehNumeroFinito(item.is.valor)) {
      vIS = round2(vIS + item.is.valor);
    }
  }

  const partes: string[] = [];
  if (vIS > 0 || lista.some((item) => item.is && item.is.aplicavel === true)) {
    partes.push(`<ISTot><vIS>${formatNumber(vIS, 2)}</vIS></ISTot>`);
  }
  partes.push(
    `<IBSCBSTot><vBCIBSCBS>${formatNumber(vBCIBSCBS, 2)}</vBCIBSCBS>`
    + `<gIBS><gIBSUF><vDif>${ZERO_RTC_NAO_CALCULADO}</vDif><vDevTrib>${ZERO_RTC_NAO_CALCULADO}</vDevTrib>`
    + `<vIBSUF>${formatNumber(vIBSUF, 2)}</vIBSUF></gIBSUF>`
    + `<gIBSMun><vDif>${ZERO_RTC_NAO_CALCULADO}</vDif><vDevTrib>${ZERO_RTC_NAO_CALCULADO}</vDevTrib>`
    + `<vIBSMun>${formatNumber(vIBSMun, 2)}</vIBSMun></gIBSMun>`
    + `<vIBS>${formatNumber(vIBS, 2)}</vIBS>`
    + `<vCredPres>${ZERO_RTC_NAO_CALCULADO}</vCredPres>`
    + `<vCredPresCondSus>${ZERO_RTC_NAO_CALCULADO}</vCredPresCondSus></gIBS>`
    + `<gCBS><vDif>${ZERO_RTC_NAO_CALCULADO}</vDif><vDevTrib>${ZERO_RTC_NAO_CALCULADO}</vDevTrib>`
    + `<vCBS>${formatNumber(vCBS, 2)}</vCBS>`
    + `<vCredPres>${ZERO_RTC_NAO_CALCULADO}</vCredPres>`
    + `<vCredPresCondSus>${ZERO_RTC_NAO_CALCULADO}</vCredPresCondSus></gCBS></IBSCBSTot>`,
  );
  const vNFTot = round2(Number(vNFLegado || 0) + vIBS + vCBS + vIS);
  partes.push(`<vNFTot>${formatNumber(vNFTot, 2)}</vNFTot>`);
  return partes.join("");
}
