/**
 * CG-NFCE65-OFICIAL Etapa D — SOAP 1.2, parser e simulador local.
 * Sem SVRS, sem SEFAZ, sem A1 real e sem banco oficial.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  CATALOGO_SVRS_NFCE65,
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  assinarXmlNfce65,
  autorizarNfce65Soap,
  consultarProtocoloNfce65Soap,
  consultarReciboNfce65Soap,
  emitirNfce65Oficial,
  exigirDestinoTransporteNfce65,
  gerarXmlNfce65,
  interpretarRetornoFiscalNfce65,
  limparTentativasSoapNfce65,
  montarQrCodeNfce65,
  montarSoapAutorizacao,
  montarSoapConsultaProtocolo,
  montarSoapRetAutorizacao,
  montarSoapStatusServico,
  parseSoapFiscalNfce65,
  podeRetransmitirAposConsulta,
  statusServicoNfce65Soap,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";
import { a1FixtureValido } from "./fixtures/nfce65-etapa-c-a1.mjs";
import { iniciarSimuladorNfce65 } from "./fixtures/nfce65-etapa-d-simulador.mjs";
import {
  CHAVE_FIXTURE_NFCE65,
  NPROT_FIXTURE,
  NREC_FIXTURE,
  soapAutorizacaoAutorizada,
  soapAutorizacaoRecibo,
  soapAutorizacaoRejeitada,
  soapConsultaAutorizada,
  soapIncompleto,
  soapRetAutorizacaoAutorizada,
  soapStatusServico,
  xmlRetEnviNFeAutorizado,
  xmlRetEnviNFeRecibo,
} from "./fixtures/nfce65-etapa-d-soap.mjs";

const saida = path.resolve("docs/auditoria/nfce65-etapa-d");
const cscFixture = {
  ambiente: "homologacao",
  identificadorCsc: "000001",
  csc: "CSCFIXTUREETAPAC01",
};

async function gravar(nome, xml) {
  await mkdir(saida, { recursive: true });
  await writeFile(path.join(saida, nome), xml, "utf8");
}

function xmlAssinadoFixture() {
  const a1 = a1FixtureValido();
  const comQr = montarQrCodeNfce65({
    xml: gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao).xml,
    ambiente: "homologacao",
    ambienteCsc: "homologacao",
    ...cscFixture,
  });
  return {
    a1,
    xml: assinarXmlNfce65(comQr.xmlComSupl, {
      pkcs12: a1.pkcs12,
      senha: a1.senha,
      cnpjEmitente: a1.cnpj,
    }),
  };
}

function tlsDe(a1, ca) {
  return { pfx: a1.pkcs12, senha: a1.senha, ca };
}

test("envelopes SOAP 1.2 usam nfeDadosMsg e os quatro serviços oficiais", async () => {
  const { xml } = xmlAssinadoFixture();
  const autorizacao = montarSoapAutorizacao({ idLote: "1", xmlAssinado: xml, indSinc: "1" });
  const recibo = montarSoapRetAutorizacao({ tpAmb: "2", nRec: NREC_FIXTURE });
  const consulta = montarSoapConsultaProtocolo({ tpAmb: "2", chNFe: CHAVE_FIXTURE_NFCE65 });
  const status = montarSoapStatusServico({ tpAmb: "2", cUF: "23" });
  await gravar("req-autorizacao.xml", autorizacao);
  await gravar("req-ret-autorizacao.xml", recibo);
  await gravar("req-consulta.xml", consulta);
  await gravar("req-status.xml", status);
  for (const envelope of [autorizacao, recibo, consulta, status]) {
    assert.match(envelope, /soap12:Envelope/);
    assert.match(envelope, /nfeDadosMsg/);
    assert.doesNotMatch(envelope, /soap12:Header/);
  }
  assert.match(autorizacao, /NFeAutorizacao4/);
  assert.match(autorizacao, /<enviNFe /);
  assert.match(autorizacao, /<indSinc>1<\/indSinc>/);
  assert.match(recibo, /NFeRetAutorizacao4/);
  assert.match(recibo, /<consReciNFe /);
  assert.match(consulta, /NFeConsultaProtocolo4/);
  assert.match(consulta, /<xServ>CONSULTAR<\/xServ>/);
  assert.match(status, /NFeStatusServico4/);
  assert.match(status, /<xServ>STATUS<\/xServ>/);
});

test("parser distingue HTTP implícito, recibo, autorização e rejeição", async () => {
  const autorizado = parseSoapFiscalNfce65(soapAutorizacaoAutorizada(CHAVE_FIXTURE_NFCE65));
  const recibo = parseSoapFiscalNfce65(soapAutorizacaoRecibo());
  const rejeitado = parseSoapFiscalNfce65(soapAutorizacaoRejeitada());
  const consulta = parseSoapFiscalNfce65(soapConsultaAutorizada(CHAVE_FIXTURE_NFCE65));
  const status = parseSoapFiscalNfce65(soapStatusServico());
  await gravar("resp-autorizacao.xml", soapAutorizacaoAutorizada(CHAVE_FIXTURE_NFCE65));
  await gravar("resp-recibo.xml", soapAutorizacaoRecibo());
  await gravar("resp-rejeicao.xml", soapAutorizacaoRejeitada());
  await gravar("resp-consulta.xml", soapConsultaAutorizada(CHAVE_FIXTURE_NFCE65));
  await gravar("resp-status.xml", soapStatusServico());
  await gravar("resp-ret-autorizacao.xml", soapRetAutorizacaoAutorizada(CHAVE_FIXTURE_NFCE65));

  assert.equal(autorizado.cStat, "104");
  assert.equal(autorizado.cStatProt, "100");
  assert.equal(autorizado.nProt, NPROT_FIXTURE);
  assert.equal(autorizado.autorizado, true);
  assert.equal(autorizado.reciboLote, false);

  assert.equal(recibo.cStat, "103");
  assert.equal(recibo.nRec, NREC_FIXTURE);
  assert.equal(recibo.nProt, null);
  assert.equal(recibo.reciboLote, true);
  assert.equal(recibo.autorizado, false);

  assert.equal(rejeitado.cStat, "215");
  assert.equal(rejeitado.rejeitado, true);
  assert.equal(rejeitado.autorizado, false);

  assert.equal(consulta.autorizado, true);
  assert.equal(consulta.nProt, NPROT_FIXTURE);
  assert.equal(status.cStat, "107");
  assert.equal(status.autorizado, false);

  const soHttp = interpretarRetornoFiscalNfce65(xmlRetEnviNFeRecibo());
  assert.equal(soHttp.autorizado, false);
  assert.notEqual(xmlRetEnviNFeAutorizado().includes(NREC_FIXTURE), true);
});

test("parser recusa XML inválido e resposta incompleta", () => {
  assert.throws(
    () => parseSoapFiscalNfce65("nao-e-xml"),
    (error) => error instanceof ErroNfce65 && error.codigo === "SOAP_INVALIDO",
  );
  assert.throws(
    () => parseSoapFiscalNfce65(soapIncompleto()),
    (error) => error instanceof ErroNfce65 && error.codigo === "RESPOSTA_INCOMPLETA",
  );
});

test("transporte recusa SVRS, produção e HTTP enquanto o gate permanece fechado", () => {
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.throws(
    () => exigirDestinoTransporteNfce65(CATALOGO_SVRS_NFCE65.homologacao.autorizacao, "homologacao"),
    (error) => error instanceof ErroNfce65 && error.codigo === "GATE_HOMOLOGACAO_FECHADO",
  );
  assert.throws(
    () => exigirDestinoTransporteNfce65(CATALOGO_SVRS_NFCE65.producao.autorizacao, "homologacao"),
    (error) => error instanceof ErroNfce65 && error.codigo === "PRODUCAO_BLOQUEADA",
  );
  assert.throws(
    () => exigirDestinoTransporteNfce65("https://127.0.0.1:9/ws", "producao"),
    (error) => error instanceof ErroNfce65 && error.codigo === "PRODUCAO_BLOQUEADA",
  );
  assert.throws(
    () => exigirDestinoTransporteNfce65("http://127.0.0.1:9/ws", "homologacao"),
    (error) => error instanceof ErroNfce65 && error.codigo === "ENDPOINT_INVALIDO",
  );
});

test("simulador local autoriza, apresenta A1 e não trata recibo como protocolo", async () => {
  limparTentativasSoapNfce65();
  const sim = await iniciarSimuladorNfce65({ modo: "autorizacao" });
  const { a1, xml } = xmlAssinadoFixture();
  try {
    const autorizado = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 20,
      idLote: "1",
      xmlAssinado: xml,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(autorizado.httpStatus, 200);
    assert.equal(autorizado.incerto, false);
    assert.equal(autorizado.retorno?.autorizado, true);
    assert.equal(autorizado.retorno?.nProt, NPROT_FIXTURE);
    assert.equal(sim.estado.certificadoClienteRecebido, true);

    limparTentativasSoapNfce65();
    sim.definirModo("recibo");
    const recibo = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 21,
      idLote: "2",
      xmlAssinado: xml,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(recibo.httpStatus, 200);
    assert.equal(recibo.retorno?.reciboLote, true);
    assert.equal(recibo.retorno?.autorizado, false);
    assert.equal(recibo.retorno?.nRec, NREC_FIXTURE);
    assert.equal(recibo.retorno?.nProt, null);

    const processado = await consultarReciboNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      nRec: NREC_FIXTURE,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(processado.retorno?.autorizado, true);
    assert.equal(processado.retorno?.nProt, NPROT_FIXTURE);

    const status = await statusServicoNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(status.retorno?.cStat, "107");
  } finally {
    await sim.fechar();
  }
});

test("simulador local devolve rejeição sem autorizar", async () => {
  limparTentativasSoapNfce65();
  const sim = await iniciarSimuladorNfce65({ modo: "rejeicao" });
  const { a1, xml } = xmlAssinadoFixture();
  try {
    const resultado = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 22,
      idLote: "3",
      xmlAssinado: xml,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(resultado.httpStatus, 200);
    assert.equal(resultado.retorno?.rejeitado, true);
    assert.equal(resultado.retorno?.autorizado, false);
  } finally {
    await sim.fechar();
  }
});

test("timeout, queda de conexão, TLS, XML inválido e HTTP 200 incompleto ficam incertos", async () => {
  const { a1, xml } = xmlAssinadoFixture();
  const sim = await iniciarSimuladorNfce65({ modo: "autorizacao", atrasoMs: 400 });
  try {
    limparTentativasSoapNfce65();
    const timeout = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 30,
      idLote: "4",
      xmlAssinado: xml,
      tls: tlsDe(a1, sim.ca),
      timeoutMs: 80,
    });
    assert.equal(timeout.incerto, true);
    assert.equal(timeout.motivoIncerto, "timeout");
    assert.equal(timeout.retransmitir, false);
    await assert.rejects(
      () => autorizarNfce65Soap({
        url: sim.url,
        ambiente: "homologacao",
        empresaId: 1,
        vendaId: 30,
        idLote: "4",
        xmlAssinado: xml,
        tls: tlsDe(a1, sim.ca),
      }),
      (error) => error instanceof ErroNfce65 && error.codigo === "RETRANSMISSAO_SEM_CONSULTA",
    );

    limparTentativasSoapNfce65();
    sim.definirModo("drop");
    const queda = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 31,
      idLote: "5",
      xmlAssinado: xml,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(queda.incerto, true);
    assert.equal(queda.motivoIncerto, "indisponibilidade");

    limparTentativasSoapNfce65();
    sim.definirModo("xml_invalido");
    const xmlRuim = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 32,
      idLote: "6",
      xmlAssinado: xml,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(xmlRuim.httpStatus, 200);
    assert.equal(xmlRuim.incerto, true);
    assert.equal(xmlRuim.retorno, null);

    limparTentativasSoapNfce65();
    sim.definirModo("incompleto");
    const incompleto = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 33,
      idLote: "7",
      xmlAssinado: xml,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(incompleto.httpStatus, 200);
    assert.equal(incompleto.incerto, true);

    limparTentativasSoapNfce65();
    sim.definirModo("autorizacao");
    const tlsFalho = await autorizarNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      empresaId: 1,
      vendaId: 34,
      idLote: "8",
      xmlAssinado: xml,
      tls: tlsDe(a1, Buffer.from("-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n")),
    });
    assert.equal(tlsFalho.incerto, true);
    assert.equal(tlsFalho.motivoIncerto, "indisponibilidade");
  } finally {
    await sim.fechar();
  }
});

test("consulta de protocolo alimenta a reconciliação e bloqueia reenvio incerto", async () => {
  limparTentativasSoapNfce65();
  const sim = await iniciarSimuladorNfce65({ modo: "consulta_nao_encontrada" });
  const { a1 } = xmlAssinadoFixture();
  try {
    const ausente = await consultarProtocoloNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      chaveAcesso: CHAVE_FIXTURE_NFCE65,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(ausente.situacao, "nao_encontrada");
    assert.equal(podeRetransmitirAposConsulta("reconciliacao", ausente), true);

    sim.definirModo("auto");
    const autorizada = await consultarProtocoloNfce65Soap({
      url: sim.url,
      ambiente: "homologacao",
      chaveAcesso: CHAVE_FIXTURE_NFCE65,
      tls: tlsDe(a1, sim.ca),
    });
    assert.equal(autorizada.situacao, "autorizada");
    assert.equal(autorizada.protocolo, NPROT_FIXTURE);
    assert.equal(podeRetransmitirAposConsulta("reconciliacao", autorizada), false);
  } finally {
    await sim.fechar();
  }
});

test("Etapa D não transmite pelo motor e não abre o gate", () => {
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.throws(
    () => emitirNfce65Oficial(pedidoXmlFixture()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );
});
