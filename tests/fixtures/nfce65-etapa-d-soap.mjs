/** Respostas SOAP 1.2 controladas da Etapa D. Sem SVRS e sem SEFAZ. */

export const CHAVE_FIXTURE_NFCE65 = "23261211222333000181650010000000071123456783";
export const NREC_FIXTURE = "232000000000001";
export const NPROT_FIXTURE = "223260000000001";

export function nProtDeChave(chNFe = CHAVE_FIXTURE_NFCE65) {
  if (!chNFe || chNFe === CHAVE_FIXTURE_NFCE65) return NPROT_FIXTURE;
  return `2${String(chNFe).replace(/\D/g, "").slice(-14)}`;
}

export function envelopeSoapResposta(wsdl, xmlInterno) {
  return `<?xml version="1.0" encoding="utf-8"?>`
    + `<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">`
    + `<soap12:Body>`
    + `<nfeResultMsg xmlns="${wsdl}">${xmlInterno}</nfeResultMsg>`
    + `</soap12:Body></soap12:Envelope>`;
}

export function xmlRetEnviNFeAutorizado(chNFe = CHAVE_FIXTURE_NFCE65) {
  return `<retEnviNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><cStat>104</cStat>`
    + `<xMotivo>Lote processado</xMotivo><cUF>23</cUF>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto>`
    + `<protNFe versao="4.00"><infProt>`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><chNFe>${chNFe}</chNFe>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto><nProt>${nProtDeChave(chNFe)}</nProt>`
    + `<digVal>AAAAAAAAAAAAAAAAAAAAAAAAAAA=</digVal><cStat>100</cStat>`
    + `<xMotivo>Autorizado o uso da NF-e</xMotivo>`
    + `</infProt></protNFe></retEnviNFe>`;
}

export function xmlRetEnviNFeRecibo() {
  return `<retEnviNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><cStat>103</cStat>`
    + `<xMotivo>Lote recebido com sucesso</xMotivo><cUF>23</cUF>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto>`
    + `<infRec><nRec>${NREC_FIXTURE}</nRec><tMed>1</tMed></infRec></retEnviNFe>`;
}

export function xmlRetEnviNFeRejeitado() {
  return `<retEnviNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><cStat>215</cStat>`
    + `<xMotivo>Rejeicao: Falha no schema XML</xMotivo><cUF>23</cUF>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto></retEnviNFe>`;
}

export function xmlRetConsReciNFeAutorizado(chNFe = CHAVE_FIXTURE_NFCE65) {
  return `<retConsReciNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><nRec>${NREC_FIXTURE}</nRec>`
    + `<cStat>104</cStat><xMotivo>Lote processado</xMotivo><cUF>23</cUF>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto>`
    + `<protNFe versao="4.00"><infProt>`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><chNFe>${chNFe}</chNFe>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto><nProt>${nProtDeChave(chNFe)}</nProt>`
    + `<digVal>AAAAAAAAAAAAAAAAAAAAAAAAAAA=</digVal><cStat>100</cStat>`
    + `<xMotivo>Autorizado o uso da NF-e</xMotivo>`
    + `</infProt></protNFe></retConsReciNFe>`;
}

export function xmlRetConsSitNFeAutorizado(chNFe = CHAVE_FIXTURE_NFCE65) {
  return `<retConsSitNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><cStat>100</cStat>`
    + `<xMotivo>Autorizado o uso da NF-e</xMotivo><cUF>23</cUF>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto><chNFe>${chNFe}</chNFe>`
    + `<protNFe versao="4.00"><infProt>`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><chNFe>${chNFe}</chNFe>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto><nProt>${nProtDeChave(chNFe)}</nProt>`
    + `<digVal>AAAAAAAAAAAAAAAAAAAAAAAAAAA=</digVal><cStat>100</cStat>`
    + `<xMotivo>Autorizado o uso da NF-e</xMotivo>`
    + `</infProt></protNFe></retConsSitNFe>`;
}

export function xmlRetConsSitNFeNaoEncontrada(chNFe = CHAVE_FIXTURE_NFCE65) {
  return `<retConsSitNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><cStat>217</cStat>`
    + `<xMotivo>Rejeicao: NF-e nao consta na base de dados da SEFAZ</xMotivo>`
    + `<cUF>23</cUF><dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto>`
    + `<chNFe>${chNFe}</chNFe></retConsSitNFe>`;
}

export function xmlRetConsStatServ() {
  return `<retConsStatServ versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">`
    + `<tpAmb>2</tpAmb><verAplic>SVRS-SIM</verAplic><cStat>107</cStat>`
    + `<xMotivo>Servico em Operacao</xMotivo><cUF>23</cUF>`
    + `<dhRecbto>2026-12-23T22:00:00-03:00</dhRecbto><tMed>1</tMed></retConsStatServ>`;
}

export function soapAutorizacaoAutorizada(chNFe) {
  return envelopeSoapResposta(
    "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4",
    xmlRetEnviNFeAutorizado(chNFe),
  );
}

export function soapAutorizacaoRecibo() {
  return envelopeSoapResposta(
    "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4",
    xmlRetEnviNFeRecibo(),
  );
}

export function soapAutorizacaoRejeitada() {
  return envelopeSoapResposta(
    "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4",
    xmlRetEnviNFeRejeitado(),
  );
}

export function soapRetAutorizacaoAutorizada(chNFe) {
  return envelopeSoapResposta(
    "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRetAutorizacao4",
    xmlRetConsReciNFeAutorizado(chNFe),
  );
}

export function soapConsultaAutorizada(chNFe) {
  return envelopeSoapResposta(
    "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4",
    xmlRetConsSitNFeAutorizado(chNFe),
  );
}

export function soapConsultaNaoEncontrada(chNFe) {
  return envelopeSoapResposta(
    "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4",
    xmlRetConsSitNFeNaoEncontrada(chNFe),
  );
}

export function soapStatusServico() {
  return envelopeSoapResposta(
    "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4",
    xmlRetConsStatServ(),
  );
}

export function soapIncompleto() {
  return `<?xml version="1.0" encoding="utf-8"?>`
    + `<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">`
    + `<soap12:Body><nfeResultMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4">`
    + `<retEnviNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"><tpAmb>2</tpAmb></retEnviNFe>`
    + `</nfeResultMsg></soap12:Body></soap12:Envelope>`;
}
