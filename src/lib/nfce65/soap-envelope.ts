/**
 * CG-NFCE65-OFICIAL Etapa D — montagem de envelopes SOAP 1.2.
 * Sem SOAP Header, conforme leiaute 4.00.
 */

import { ErroNfce65 } from "./erros.ts";
import {
  NFE_NS,
  SERVICOS_SOAP_NFCE65,
  SOAP12_NS,
  type ServicoSoapNfce65,
} from "./soap-contratos.ts";

function exigirXml(valor: string, campo: string): string {
  const texto = valor.trim();
  if (!texto) throw new ErroNfce65("XML_DADOS_INCOMPLETOS", `${campo} ausente para o envelope SOAP.`);
  return texto;
}

export function montarEnvelopeSoap12(servico: ServicoSoapNfce65, dadosMsg: string): string {
  const wsdl = SERVICOS_SOAP_NFCE65[servico].wsdl;
  return `<?xml version="1.0" encoding="utf-8"?>`
    + `<soap12:Envelope xmlns:soap12="${SOAP12_NS}">`
    + `<soap12:Body>`
    + `<nfeDadosMsg xmlns="${wsdl}">${exigirXml(dadosMsg, "nfeDadosMsg")}</nfeDadosMsg>`
    + `</soap12:Body></soap12:Envelope>`;
}

export function montarEnviNFe(input: { idLote: string; xmlAssinado: string; indSinc?: "0" | "1" }): string {
  if (!/^\d{1,15}$/.test(input.idLote)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "idLote deve ter de 1 a 15 dígitos.");
  }
  const nfe = exigirXml(input.xmlAssinado, "NFe assinada").replace(/^<\?xml[^?]*\?>/, "");
  if (!/<NFe[\s>]/.test(nfe) || !/<Signature[\s>]/.test(nfe)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "A autorização exige NFC-e assinada.");
  }
  return `<enviNFe versao="4.00" xmlns="${NFE_NS}"><idLote>${input.idLote}</idLote><indSinc>${input.indSinc ?? "1"}</indSinc>${nfe}</enviNFe>`;
}

export function montarConsReciNFe(input: { tpAmb: "1" | "2"; nRec: string }): string {
  if (!/^\d{1,15}$/.test(input.nRec)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "nRec inválido para consulta de recibo.");
  }
  return `<consReciNFe versao="4.00" xmlns="${NFE_NS}"><tpAmb>${input.tpAmb}</tpAmb><nRec>${input.nRec}</nRec></consReciNFe>`;
}

export function montarConsSitNFe(input: { tpAmb: "1" | "2"; chNFe: string }): string {
  if (!/^[0-9]{6}[0-9A-Z]{12}[0-9]{26}$/.test(input.chNFe)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Chave de acesso inválida para consulta de protocolo.");
  }
  return `<consSitNFe versao="4.00" xmlns="${NFE_NS}"><tpAmb>${input.tpAmb}</tpAmb><xServ>CONSULTAR</xServ><chNFe>${input.chNFe}</chNFe></consSitNFe>`;
}

export function montarConsStatServ(input: { tpAmb: "1" | "2"; cUF: string }): string {
  if (!/^\d{2}$/.test(input.cUF)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "cUF inválido para status do serviço.");
  }
  return `<consStatServ versao="4.00" xmlns="${NFE_NS}"><tpAmb>${input.tpAmb}</tpAmb><cUF>${input.cUF}</cUF><xServ>STATUS</xServ></consStatServ>`;
}

export function montarSoapAutorizacao(input: { idLote: string; xmlAssinado: string; indSinc?: "0" | "1" }): string {
  return montarEnvelopeSoap12("autorizacao", montarEnviNFe(input));
}

export function montarSoapRetAutorizacao(input: { tpAmb: "1" | "2"; nRec: string }): string {
  return montarEnvelopeSoap12("retAutorizacao", montarConsReciNFe(input));
}

export function montarSoapConsultaProtocolo(input: { tpAmb: "1" | "2"; chNFe: string }): string {
  return montarEnvelopeSoap12("consultaProtocolo", montarConsSitNFe(input));
}

export function montarSoapStatusServico(input: { tpAmb: "1" | "2"; cUF: string }): string {
  return montarEnvelopeSoap12("statusServico", montarConsStatServ(input));
}
