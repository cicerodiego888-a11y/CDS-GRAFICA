/**
 * CG-NFCE65-OFICIAL Etapa D — contratos SOAP 1.2 da NF-e/NFC-e 4.00.
 * URLs SVRS ficam catalogadas e bloqueadas enquanto o gate estiver fechado.
 */

export const SOAP12_NS = "http://www.w3.org/2003/05/soap-envelope";
export const NFE_NS = "http://www.portalfiscal.inf.br/nfe";
export const SOAP_CONTENT_TYPE = "application/soap+xml; charset=utf-8";

export const SERVICOS_SOAP_NFCE65 = {
  autorizacao: {
    nome: "NFeAutorizacao4",
    metodo: "nfeAutorizacaoLote",
    wsdl: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4",
  },
  retAutorizacao: {
    nome: "NFeRetAutorizacao4",
    metodo: "nfeRetAutorizacaoLote",
    wsdl: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRetAutorizacao4",
  },
  consultaProtocolo: {
    nome: "NfeConsulta4",
    metodo: "nfeConsultaNF",
    wsdl: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4",
  },
  statusServico: {
    nome: "NfeStatusServico4",
    metodo: "nfeStatusServicoNF",
    wsdl: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4",
  },
} as const;

export type ServicoSoapNfce65 = keyof typeof SERVICOS_SOAP_NFCE65;

/** Catálogo oficial SVRS. A Etapa D não chama estes hosts. */
export const CATALOGO_SVRS_NFCE65 = {
  homologacao: {
    autorizacao: "https://nfce-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
    retAutorizacao: "https://nfce-homologacao.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
    consultaProtocolo: "https://nfce-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
    statusServico: "https://nfce-homologacao.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
  },
  producao: {
    autorizacao: "https://nfce.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
    retAutorizacao: "https://nfce.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
    consultaProtocolo: "https://nfce.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
    statusServico: "https://nfce.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
  },
} as const;

export function soapActionNfce65(servico: ServicoSoapNfce65): string {
  const item = SERVICOS_SOAP_NFCE65[servico];
  return `${item.wsdl}/${item.metodo}`;
}
