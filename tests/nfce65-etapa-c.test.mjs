/**
 * CG-NFCE65-OFICIAL Etapa C — assinatura A1, QR Code e XSD oficial.
 * Sem banco oficial, sem certificado real e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  assinarXmlNfce65,
  emitirNfce65Oficial,
  gerarXmlNfce65,
  hashQrCodeOnlineV2,
  montarQrCodeNfce65,
  validarQrCodeNfce65,
  validarXsdOficialNfce65,
  verificarAssinaturaNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";
import {
  a1FixtureCnpjDivergente,
  a1FixtureExpirado,
  a1FixtureIncompativel,
  a1FixtureSemChave,
  a1FixtureValido,
} from "./fixtures/nfce65-etapa-c-a1.mjs";

const saida = path.resolve("docs/auditoria/nfce65-etapa-c");
const cscFixture = {
  ambiente: "homologacao",
  identificadorCsc: "000001",
  csc: "CSCFIXTUREETAPAC01",
};

async function gravar(nome, xml) {
  await mkdir(saida, { recursive: true });
  await writeFile(path.join(saida, nome), xml, "utf8");
}

function xmlHomologacao() {
  return gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao).xml;
}

test("hash do QR Code versão 2 confere o exemplo oficial do manual DANFE", () => {
  assert.equal(
    hashQrCodeOnlineV2({
      chave: "28170800156225000131650110000151341562040824",
      tpAmb: "1",
      identificadorCsc: "1",
      csc: "SEU-CODIGO-CSC-CONTRIBUINTE-36-CARACTERES",
    }),
    "DC6AE2C2B9A992BE59679AC365E29922DE6B7511",
  );
});

test("assinatura A1 de fixture é verificável e o XML completo passa no XSD oficial", async () => {
  const a1 = a1FixtureValido();
  const comQr = montarQrCodeNfce65({
    xml: xmlHomologacao(),
    ambiente: "homologacao",
    ambienteCsc: "homologacao",
    ...cscFixture,
  });
  const assinado = assinarXmlNfce65(comQr.xmlComSupl, {
    pkcs12: a1.pkcs12,
    senha: a1.senha,
    cnpjEmitente: a1.cnpj,
  });
  await gravar("valido-assinado-qrcode.xml", assinado);
  const verificacao = verificarAssinaturaNfce65(assinado);
  assert.equal(verificacao.ok, true, verificacao.ok ? "" : verificacao.motivo);
  const qr = validarQrCodeNfce65({
    xml: assinado,
    ambiente: "homologacao",
    identificadorCsc: cscFixture.identificadorCsc,
    csc: cscFixture.csc,
  });
  assert.equal(qr.ok, true, qr.ok ? "" : qr.motivo);
  const xsd = validarXsdOficialNfce65(assinado);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
  assert.match(assinado, /<infNFeSupl>/);
  assert.match(assinado, /rsa-sha1/);
  assert.match(assinado, /<tpAmb>2<\/tpAmb>/);
});

test("XML alterado depois da assinatura falha na verificação", async () => {
  const a1 = a1FixtureValido();
  const comQr = montarQrCodeNfce65({
    xml: xmlHomologacao(),
    ambiente: "homologacao",
    ambienteCsc: "homologacao",
    ...cscFixture,
  });
  const assinado = assinarXmlNfce65(comQr.xmlComSupl, {
    pkcs12: a1.pkcs12,
    senha: a1.senha,
    cnpjEmitente: a1.cnpj,
  });
  const adulterado = assinado.replace("<vNF>10.00</vNF>", "<vNF>10.01</vNF>");
  await gravar("invalido-assinatura-adulterada.xml", adulterado);
  const verificacao = verificarAssinaturaNfce65(adulterado);
  assert.equal(verificacao.ok, false);
});

test("certificado inválido, expirado, sem chave ou incompatível é recusado", () => {
  const xml = xmlHomologacao();
  assert.throws(
    () => assinarXmlNfce65(xml, { pkcs12: Buffer.from("nao-e-pfx"), senha: "x", cnpjEmitente: "11222333000181" }),
    (error) => error instanceof ErroNfce65 && error.codigo === "CERTIFICADO_INVALIDO",
  );
  const expirado = a1FixtureExpirado();
  assert.throws(
    () => assinarXmlNfce65(xml, { pkcs12: expirado.pkcs12, senha: expirado.senha, cnpjEmitente: expirado.cnpj }),
    (error) => error instanceof ErroNfce65 && error.codigo === "CERTIFICADO_EXPIRADO",
  );
  const semChave = a1FixtureSemChave();
  assert.throws(
    () => assinarXmlNfce65(xml, { pkcs12: semChave.pkcs12, senha: semChave.senha, cnpjEmitente: semChave.cnpj }),
    (error) => error instanceof ErroNfce65 && (error.codigo === "CERTIFICADO_SEM_CHAVE" || error.codigo === "CERTIFICADO_INVALIDO"),
  );
  const incompativel = a1FixtureIncompativel();
  assert.throws(
    () => assinarXmlNfce65(xml, { pkcs12: incompativel.pkcs12, senha: incompativel.senha, cnpjEmitente: incompativel.cnpj }),
    (error) => error instanceof ErroNfce65 && (error.codigo === "CERTIFICADO_INCOMPATIVEL" || error.codigo === "CERTIFICADO_INVALIDO"),
  );
  const divergente = a1FixtureCnpjDivergente();
  assert.throws(
    () => assinarXmlNfce65(xml, { pkcs12: divergente.pkcs12, senha: divergente.senha, cnpjEmitente: "11222333000181" }),
    (error) => error instanceof ErroNfce65 && error.codigo === "CERTIFICADO_INCOMPATIVEL",
  );
});

test("CSC incorreto falha na validação independente do QR Code", () => {
  const comQr = montarQrCodeNfce65({
    xml: xmlHomologacao(),
    ambiente: "homologacao",
    ambienteCsc: "homologacao",
    ...cscFixture,
  });
  const qr = validarQrCodeNfce65({
    xml: comQr.xmlComSupl,
    ambiente: "homologacao",
    identificadorCsc: cscFixture.identificadorCsc,
    csc: "CSCINCORRETOETAPAC01",
  });
  assert.equal(qr.ok, false);
});

test("homologação e produção permanecem separadas", () => {
  assert.throws(
    () => montarQrCodeNfce65({
      xml: xmlHomologacao(),
      ambiente: "homologacao",
      ambienteCsc: "producao",
      ...cscFixture,
    }),
    (error) => error instanceof ErroNfce65 && (error.codigo === "PRODUCAO_BLOQUEADA" || error.codigo === "CSC_AMBIENTE_INCORRETO"),
  );
  assert.throws(
    () => montarQrCodeNfce65({
      xml: xmlHomologacao().replace("<tpAmb>2</tpAmb>", "<tpAmb>1</tpAmb>"),
      ambiente: "producao",
      ambienteCsc: "producao",
      ...cscFixture,
    }),
    (error) => error instanceof ErroNfce65 && error.codigo === "PRODUCAO_BLOQUEADA",
  );
  const a1 = a1FixtureValido();
  assert.throws(
    () => assinarXmlNfce65(xmlHomologacao().replace("<tpAmb>2</tpAmb>", "<tpAmb>1</tpAmb>"), {
      pkcs12: a1.pkcs12,
      senha: a1.senha,
      cnpjEmitente: a1.cnpj,
    }),
    (error) => error instanceof ErroNfce65 && error.codigo === "PRODUCAO_BLOQUEADA",
  );
});

test("Etapa C não transmite e não abre o gate", () => {
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.throws(
    () => emitirNfce65Oficial(pedidoXmlFixture()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );
});
