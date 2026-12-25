/**
 * CG-NFCE65-OFICIAL Etapa D — parser de SOAP, XML e retornos fiscais.
 * HTTP 200 não autoriza documento. Recibo de lote não é protocolo.
 */

import type { ConsultaReconciliacaoNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

export type RetornoFiscalNfce65 = {
  servico: "autorizacao" | "retAutorizacao" | "consultaProtocolo" | "statusServico" | "desconhecido";
  cStat: string | null;
  xMotivo: string | null;
  tpAmb: string | null;
  nRec: string | null;
  nProt: string | null;
  chNFe: string | null;
  cStatProt: string | null;
  xMotivoProt: string | null;
  reciboLote: boolean;
  autorizado: boolean;
  rejeitado: boolean;
  denegado: boolean;
  loteEmProcessamento: boolean;
  xmlInterno: string | null;
};

function textoTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<(?:[A-Za-z0-9]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9]+:)?${tag}>`));
  return match?.[1]?.trim() || null;
}

function bloco(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<(?:[A-Za-z0-9]+:)?${tag}(?:\\s[^>]*)?>[\\s\\S]*?</(?:[A-Za-z0-9]+:)?${tag}>`));
  return match?.[0] ?? null;
}

export function xmlSoapPareceValido(xml: string): boolean {
  const texto = xml.trim();
  if (!texto.startsWith("<")) return false;
  const abre = (texto.match(/</g) ?? []).length;
  const fecha = (texto.match(/>/g) ?? []).length;
  return abre > 0 && abre === fecha;
}

export function extrairNfeResultMsg(soap: string): string {
  if (!xmlSoapPareceValido(soap)) {
    throw new ErroNfce65("SOAP_INVALIDO", "Resposta SOAP/XML inválida.");
  }
  if (/<(?:[A-Za-z0-9]+:)?Fault[\s>]/.test(soap)) {
    throw new ErroNfce65("SOAP_INVALIDO", "A resposta SOAP contém Fault.");
  }
  const result = textoTag(soap, "nfeResultMsg");
  if (!result) {
    throw new ErroNfce65("RESPOSTA_INCOMPLETA", "A resposta SOAP não contém nfeResultMsg.");
  }
  return result
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&amp;/g, "&");
}

function servicoDe(xml: string): RetornoFiscalNfce65["servico"] {
  if (/<(?:[A-Za-z0-9]+:)?retEnviNFe[\s>]/.test(xml)) return "autorizacao";
  if (/<(?:[A-Za-z0-9]+:)?retConsReciNFe[\s>]/.test(xml)) return "retAutorizacao";
  if (/<(?:[A-Za-z0-9]+:)?retConsSitNFe[\s>]/.test(xml)) return "consultaProtocolo";
  if (/<(?:[A-Za-z0-9]+:)?retConsStatServ[\s>]/.test(xml)) return "statusServico";
  return "desconhecido";
}

export function interpretarRetornoFiscalNfce65(xml: string): RetornoFiscalNfce65 {
  if (!xmlSoapPareceValido(xml)) {
    throw new ErroNfce65("SOAP_INVALIDO", "XML fiscal de retorno inválido.");
  }
  const prot = bloco(xml, "infProt") ?? bloco(xml, "protNFe");
  const cStat = textoTag(xml, "cStat");
  const nRec = textoTag(xml, "nRec");
  const nProt = prot ? textoTag(prot, "nProt") : null;
  const cStatProt = prot ? textoTag(prot, "cStat") : null;
  if (!cStat) {
    throw new ErroNfce65("RESPOSTA_INCOMPLETA", "Retorno fiscal sem cStat.");
  }
  const autorizadoProt = (cStatProt === "100" || cStatProt === "150") && Boolean(nProt);
  const denegado = cStatProt === "110" || cStat === "110" || cStat === "301" || cStat === "302" || cStat === "205";
  const reciboLote = Boolean(nRec) && cStat === "103" && !nProt;
  const loteEmProcessamento = cStat === "105";
  const servicoOk = cStat === "107";
  const loteProcessado = cStat === "104";
  const rejeitadoProt = Boolean(cStatProt) && !autorizadoProt && cStatProt !== "110";
  return {
    servico: servicoDe(xml),
    cStat,
    xMotivo: textoTag(xml, "xMotivo"),
    tpAmb: textoTag(xml, "tpAmb"),
    nRec,
    nProt,
    chNFe: (prot ? textoTag(prot, "chNFe") : null) ?? textoTag(xml, "chNFe"),
    cStatProt,
    xMotivoProt: prot ? textoTag(prot, "xMotivo") : null,
    reciboLote,
    autorizado: autorizadoProt,
    rejeitado: rejeitadoProt || (!autorizadoProt && !denegado && !reciboLote && !loteEmProcessamento && !servicoOk && !loteProcessado),
    denegado,
    loteEmProcessamento,
    xmlInterno: xml,
  };
}

export function parseSoapFiscalNfce65(soap: string): RetornoFiscalNfce65 {
  return interpretarRetornoFiscalNfce65(extrairNfeResultMsg(soap));
}

export function consultaReconciliacaoDeRetorno(retorno: RetornoFiscalNfce65): ConsultaReconciliacaoNfce65 {
  if (retorno.autorizado) {
    return { consultaConcluida: true, cStat: retorno.cStatProt ?? retorno.cStat, protocolo: retorno.nProt, situacao: "autorizada" };
  }
  if (retorno.denegado) {
    return { consultaConcluida: true, cStat: retorno.cStatProt ?? retorno.cStat, protocolo: retorno.nProt, situacao: "denegada" };
  }
  if (retorno.cStat === "217" || retorno.cStat === "106") {
    return { consultaConcluida: true, cStat: retorno.cStat, protocolo: null, situacao: "nao_encontrada" };
  }
  if (retorno.loteEmProcessamento || retorno.cStat === "105") {
    return { consultaConcluida: true, cStat: retorno.cStat, protocolo: null, situacao: "ainda_incerta" };
  }
  if (retorno.rejeitado) {
    return { consultaConcluida: true, cStat: retorno.cStatProt ?? retorno.cStat, protocolo: retorno.nProt, situacao: "rejeitada" };
  }
  return { consultaConcluida: false, cStat: retorno.cStat, protocolo: retorno.nProt, situacao: "ainda_incerta" };
}
