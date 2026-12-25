/**
 * CG-NFCE-HOMOLOGACAO-REAL-01 — testes sem transmissão.
 * Sem SEFAZ, sem produção e sem gravar no banco oficial.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CATALOGO_SVRS_NFCE65,
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  assinarXmlNfce65,
  avaliarProntidaoHomologacaoNfce65,
  classificarAmbienteOperacaoNfce65,
  emitirNfce65Oficial,
  exigirDestinoTransporteNfce65,
  exigirHomologacaoNaoApresentadaComoProducao,
  gerarXmlNfce65,
  montarQrCodeNfce65,
  parseSoapFiscalNfce65,
  rotuloAmbienteOperacaoNfce65,
  validarXsdOficialNfce65,
  verificarAssinaturaNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";
import forge from "node-forge";
import { a1FixtureValido } from "./fixtures/nfce65-etapa-c-a1.mjs";
import {
  soapAutorizacaoAutorizada,
  soapAutorizacaoRejeitada,
  soapStatusServico,
} from "./fixtures/nfce65-etapa-d-soap.mjs";

const cscFixture = {
  ambiente: "homologacao",
  identificadorCsc: "000001",
  csc: "CSCFIXTUREETAPAC01",
};

test("ambientes de simulação, homologação e produção ficam distintos", () => {
  assert.equal(classificarAmbienteOperacaoNfce65({ ambiente: "homologacao", url: "https://127.0.0.1:9443/soap" }), "simulacao_local");
  assert.equal(
    classificarAmbienteOperacaoNfce65({
      ambiente: "homologacao",
      url: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
    }),
    "homologacao_sefaz",
  );
  assert.equal(
    classificarAmbienteOperacaoNfce65({
      ambiente: "producao",
      url: CATALOGO_SVRS_NFCE65.producao.autorizacao,
    }),
    "producao",
  );
  assert.equal(rotuloAmbienteOperacaoNfce65("simulacao_local"), "Simulação local");
  assert.equal(rotuloAmbienteOperacaoNfce65("homologacao_sefaz"), "Homologação SEFAZ");
  assert.equal(rotuloAmbienteOperacaoNfce65("producao"), "Produção");
});

test("gate fechado recusa SVRS e produção permanece bloqueada", () => {
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.throws(
    () => exigirDestinoTransporteNfce65(CATALOGO_SVRS_NFCE65.homologacao.autorizacao, "homologacao"),
    (erro) => erro instanceof ErroNfce65 && erro.codigo === "GATE_HOMOLOGACAO_FECHADO",
  );
  assert.throws(
    () => exigirDestinoTransporteNfce65(CATALOGO_SVRS_NFCE65.producao.autorizacao, "homologacao"),
    (erro) => erro instanceof ErroNfce65 && erro.codigo === "PRODUCAO_BLOQUEADA",
  );
  const local = exigirDestinoTransporteNfce65("https://127.0.0.1:9443/soap", "homologacao");
  assert.equal(local.hostname, "127.0.0.1");
  assert.throws(
    () => exigirDestinoTransporteNfce65(
      CATALOGO_SVRS_NFCE65.homologacao.statusServico,
      "homologacao",
      { comunicacaoHomologacaoLiberada: true },
    ),
    (erro) => erro instanceof ErroNfce65 && erro.codigo === "GATE_HOMOLOGACAO_FECHADO",
  );
});

test("homologação sem resposta da SEFAZ não pode ser tratada como autorizada", () => {
  assert.throws(
    () => exigirHomologacaoNaoApresentadaComoProducao({
      ambienteOperacao: "homologacao_sefaz",
      respostaSefazRecebida: false,
      autorizado: true,
    }),
    (erro) => erro instanceof ErroNfce65,
  );
  exigirHomologacaoNaoApresentadaComoProducao({
    ambienteOperacao: "simulacao_local",
    respostaSefazRecebida: false,
    autorizado: false,
  });
});

function a1ComSequenciaExtraNoSubject(cnpj = "11222333000181") {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date("2026-01-01T00:00:00Z");
  cert.validity.notAfter = new Date("2027-12-31T00:00:00Z");
  const attrs = [
    { name: "organizationalUnitName", value: "AR 12345678901234" },
    { name: "commonName", value: `CDS FIXTURE HOMOLOGACAO:${cnpj}` },
    { name: "countryName", value: "BR" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const senha = "fixture-homologacao-real";
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], senha, { algorithm: "3des" });
  return {
    pkcs12: Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary"),
    senha,
    cnpj,
  };
}

test("assinatura usa o CNPJ do titular mesmo com outra sequência de 14 dígitos no subject", () => {
  const xml = gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao).xml;
  const a1 = a1ComSequenciaExtraNoSubject();
  const assinado = assinarXmlNfce65(xml, { pkcs12: a1.pkcs12, senha: a1.senha, cnpjEmitente: a1.cnpj });
  assert.equal(verificarAssinaturaNfce65(assinado).ok, true);
});

test("XML 65, XSD oficial, assinatura fixture e QR Code de homologação", () => {
  const xml = gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao).xml;
  assert.match(xml, /<mod>65<\/mod>/);
  assert.match(xml, /<tpAmb>2<\/tpAmb>/);
  assert.match(xml, /<CRT>1<\/CRT>/);
  const xsd = validarXsdOficialNfce65(xml);
  assert.equal(xsd.ok, false);
  const a1 = a1FixtureValido();
  const assinado = assinarXmlNfce65(xml, { pkcs12: a1.pkcs12, senha: a1.senha, cnpjEmitente: a1.cnpj });
  assert.equal(verificarAssinaturaNfce65(assinado).ok, true);
  const qr = montarQrCodeNfce65({
    xml: assinado,
    ambiente: "homologacao",
    ambienteCsc: "homologacao",
    identificadorCsc: cscFixture.identificadorCsc,
    csc: cscFixture.csc,
  });
  assert.match(qr.qrCode, /nfceh\.sefaz\.ce\.gov\.br/);
  assert.equal(qr.qrCode.includes(cscFixture.csc), false);
  const xsdAssinado = validarXsdOficialNfce65(qr.xmlComSupl);
  assert.equal(xsdAssinado.ok, true);
});

test("parser interpreta autorização, rejeição e status sem transmitir", () => {
  const autorizado = parseSoapFiscalNfce65(soapAutorizacaoAutorizada());
  assert.equal(autorizado.autorizado, true);
  const rejeitado = parseSoapFiscalNfce65(soapAutorizacaoRejeitada());
  assert.equal(rejeitado.rejeitado, true);
  const status = parseSoapFiscalNfce65(soapStatusServico());
  assert.equal(status.cStat, "107");
});

test("CRT ausente resolve no backend e a prontidão lista os bloqueios da primeira transmissão", async () => {
  const composicao = await readFile(new URL("../src/lib/nfce65/composicao-venda.ts", import.meta.url), "utf8");
  assert.equal(composicao.includes("crtDe("), false);
  assert.match(composicao, /resolverCrtNfce65/);
  const prontidao = avaliarProntidaoHomologacaoNfce65({
    certificadoPresente: true,
    certificadoVigente: true,
    cnpjCertificadoConfere: true,
    cscHomologacaoPresente: true,
    cscHomologacaoValidadoLocalmente: true,
    crtPersistido: false,
    mapaPagamentosAprovado: false,
    itensComClassificacaoCompleta: false,
    schemaNumeracaoOficialPresente: false,
    endpointsHomologacaoPersistidos: false,
    autorizacaoPoTransmissao: false,
  });
  assert.equal(prontidao.prontoParaTransmissao, false);
  assert.equal(prontidao.gateAberto, false);
  assert.equal(prontidao.bloqueios.some((item) => item.codigo === "CRT_NAO_DETERMINADO"), false);
  assert.ok(prontidao.bloqueios.some((item) => item.codigo === "TRANSMISSAO_AGUARDA_PO"));
  assert.throws(
    () => emitirNfce65Oficial(pedidoXmlFixture()),
    (erro) => erro instanceof ErroNfce65 && erro.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );
});
