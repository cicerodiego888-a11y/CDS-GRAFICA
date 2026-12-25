/**
 * CG-NFCE-PARIDADE-CDS-01 — paridade local da montagem NFC-e com o CDS Sistemas.
 * Sem banco oficial, sem SEFAZ e sem consumo de numeração oficial.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { calcularTributosRtc } from "../src/lib/fiscal/rtc/calcular-tributos-rtc.ts";
import {
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  MAPA_TPAG_CDS_SISTEMAS_NFCE65,
  destinatarioNfce65DeDocumento,
  emitirNfce65Oficial,
  gerarXmlNfce65,
  mapaPagamentosNaoAprovadoNfce65,
  montarChaveAcessoNfce65,
  origemMercadoriaValidaNfce65,
  resolverOrigemMercadoriaXmlNfce65,
  validarXsdEtapaBNfce65,
} from "../src/lib/nfce65/index.ts";
import { itemFixture, pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";

const saida = path.resolve("docs/auditoria/nfce65-paridade-cds-01");

const mapaParidade = {
  aprovado: true,
  aprovadoEm: "2026-12-25",
  fonteAprovacao: "fixture-paridade-cds-sistemas",
  codigos: { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 },
};

async function gravar(nome, xml) {
  await mkdir(saida, { recursive: true });
  await writeFile(path.join(saida, nome), xml, "utf8");
}

function pedido(extra = {}) {
  return pedidoXmlFixture({ mapaPagamentos: mapaParidade, ...extra });
}

function rtcValido(base = 10) {
  return calcularTributosRtc({
    cstIbsCbs: "000",
    cClassTrib: "000001",
    baseCalculo: base,
    aliquotaIbsUf: 0.1,
    aliquotaIbsMun: 0.05,
    aliquotaCbs: 0.9,
    parametrosVersao: "parametros-teste-paridade",
    modalidade: "ad_valorem",
    is: { aplicavel: false },
  });
}

test("1. NFC-e sem CPF/CNPJ omite dest quando a identificação é permitida", async () => {
  const gerado = gerarXmlNfce65(pedido({ destinatario: null }), reservaHomologacao);
  await gravar("01-sem-dest.xml", gerado.xml);
  assert.equal(gerado.xml.includes("<dest>"), false);
  assert.equal(destinatarioNfce65DeDocumento(null), null);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("2. NFC-e com CPF inclui dest sem exigir cliente como regra geral", async () => {
  const gerado = gerarXmlNfce65(pedido({
    destinatario: { documento: "39053344705", nome: "CONSUMIDOR FIXTURE", indIEDest: "9" },
  }), reservaHomologacao);
  await gravar("02-com-cpf.xml", gerado.xml);
  assert.match(gerado.xml, /<CPF>39053344705<\/CPF>/);
  assert.match(gerado.xml, /<indIEDest>9<\/indIEDest>/);
  assert.equal(gerado.xml.includes("<CNPJ>39053344705</CNPJ>"), false);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("3. NFC-e com CNPJ inclui dest", async () => {
  const gerado = gerarXmlNfce65(pedido({
    destinatario: { documento: "11222333000181", nome: "EMPRESA FIXTURE", indIEDest: "9" },
  }), reservaHomologacao);
  await gravar("03-com-cnpj.xml", gerado.xml);
  assert.match(gerado.xml, /<dest><CNPJ>11222333000181<\/CNPJ>/);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("4. CRT válido entra no XML; ausente resolve para 1; inválido bloqueia", () => {
  const gerado = gerarXmlNfce65(pedido({ crt: "1" }), reservaHomologacao);
  assert.match(gerado.xml, /<CRT>1<\/CRT>/);
  const ausente = gerarXmlNfce65(pedido({ crt: null }), reservaHomologacao);
  assert.match(ausente.xml, /<CRT>1<\/CRT>/);
  assert.throws(
    () => gerarXmlNfce65(pedido({ crt: "9" }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "CLASSIFICACAO_FISCAL_INCOMPLETA",
  );
});

test("5. origem vazia entra como 0; valor cadastrado é preservado; inválida bloqueia", async () => {
  const cadastrada = gerarXmlNfce65(pedido({
    itens: [{ ...itemFixture, origemMercadoria: "1" }],
  }), reservaHomologacao);
  await gravar("05-origem-cadastrada.xml", cadastrada.xml);
  assert.match(cadastrada.xml, /<orig>1<\/orig>/);

  const vazia = gerarXmlNfce65(pedido({
    itens: [{ ...itemFixture, origemMercadoria: null }],
  }), reservaHomologacao);
  await gravar("05-origem-vazia.xml", vazia.xml);
  assert.match(vazia.xml, /<orig>0<\/orig>/);
  assert.equal(resolverOrigemMercadoriaXmlNfce65(null), "0");
  assert.equal(resolverOrigemMercadoriaXmlNfce65(""), "0");
  assert.equal(origemMercadoriaValidaNfce65("0"), true);
  assert.equal(origemMercadoriaValidaNfce65("9"), false);

  const xsd = validarXsdEtapaBNfce65(vazia.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));

  assert.throws(
    () => gerarXmlNfce65(pedido({ itens: [{ ...itemFixture, origemMercadoria: "9" }] }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "CLASSIFICACAO_FISCAL_INCOMPLETA",
  );
});

test("6. pagamento em dinheiro usa tPag 01 do CDS Sistemas", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("06-dinheiro.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>01<\/tPag>/);
  assert.match(gerado.xml, /<vPag>10.00<\/vPag>/);
  assert.equal(gerado.xml.includes("<card>"), false);
});

test("7. pagamento PIX usa tPag 17 e card não integrado", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("07-pix.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>17<\/tPag>/);
  assert.match(gerado.xml, /<tpIntegra>2<\/tpIntegra>/);
});

test("8. débito e crédito usam tPag 04 e 03", async () => {
  const debito = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Cartão de débito", valor: "10.00" }],
  }), reservaHomologacao);
  const credito = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Cartão de crédito", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("08-debito.xml", debito.xml);
  await gravar("08-credito.xml", credito.xml);
  assert.match(debito.xml, /<tPag>04<\/tPag>/);
  assert.match(credito.xml, /<tPag>03<\/tPag>/);
});

test("9. múltiplas formas fecham o total sem depender da ordem fiscal", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [
      { formaPagamento: "PIX", valor: "6.00" },
      { formaPagamento: "Dinheiro", valor: "4.00" },
    ],
  }), reservaHomologacao);
  await gravar("09-multiplo.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>17<\/tPag><vPag>6.00<\/vPag>/);
  assert.match(gerado.xml, /<tPag>01<\/tPag><vPag>4.00<\/vPag>/);
  assert.match(gerado.xml, /<vNF>10.00<\/vNF>/);
});

test("9b. CEST cadastrado entra no XML; CEST vazio é omitido", async () => {
  const comCest = gerarXmlNfce65(pedido({
    itens: [{ ...itemFixture, cest: "0100100" }],
  }), reservaHomologacao);
  await gravar("09b-cest.xml", comCest.xml);
  assert.match(comCest.xml, /<NCM>49111090<\/NCM><CEST>0100100<\/CEST><CFOP>5102<\/CFOP>/);
  const xsd = validarXsdEtapaBNfce65(comCest.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));

  const semCest = gerarXmlNfce65(pedido(), reservaHomologacao);
  assert.equal(semCest.xml.includes("<CEST>"), false);
});

test("9c. pagamento acima do total fiscal gera vTroco como no CDS Sistemas", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "12.00" }],
  }), reservaHomologacao);
  await gravar("09c-troco.xml", gerado.xml);
  assert.match(gerado.xml, /<vPag>12.00<\/vPag>/);
  assert.match(gerado.xml, /<vTroco>2.00<\/vTroco>/);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("10. valores e totais do XML conferem com o item e o pagamento", async () => {
  const gerado = gerarXmlNfce65(pedido(), reservaHomologacao);
  await gravar("10-totais.xml", gerado.xml);
  assert.match(gerado.xml, /<vProd>10.00<\/vProd>/);
  assert.match(gerado.xml, /<vNF>10.00<\/vNF>/);
  assert.match(gerado.xml, /<qCom>1<\/qCom>/);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("11. série e número distintos geram chaves distintas, sem reuso", () => {
  const a = gerarXmlNfce65(pedido(), reservaHomologacao);
  const b = gerarXmlNfce65(pedido(), { ...reservaHomologacao, numero: 8 });
  assert.match(a.xml, /<serie>1<\/serie><nNF>7<\/nNF>/);
  assert.match(b.xml, /<serie>1<\/serie><nNF>8<\/nNF>/);
  assert.notEqual(a.chaveAcesso, b.chaveAcesso);
  const chaveA = montarChaveAcessoNfce65({
    cUF: "23",
    aamm: "2612",
    cnpj: "11222333000181",
    serie: "1",
    numero: 7,
    tpEmis: "1",
    cNF: "12345678",
  });
  const chaveA2 = montarChaveAcessoNfce65({
    cUF: "23",
    aamm: "2612",
    cnpj: "11222333000181",
    serie: "1",
    numero: 7,
    tpEmis: "1",
    cNF: "12345678",
  });
  assert.equal(chaveA.chave, chaveA2.chave);
});

test("12. XML sem RTC não emite IBSCBS nem IS", async () => {
  const gerado = gerarXmlNfce65(pedido({ rtcXmlHabilitado: false }), reservaHomologacao);
  await gravar("12-sem-rtc.xml", gerado.xml);
  assert.equal(gerado.xml.includes("<IBSCBS>"), false);
  assert.equal(gerado.xml.includes("<IBSCBSTot>"), false);
  assert.equal(gerado.xml.includes("<IS>"), false);
});

test("13. XML com RTC válido serializa grupos e totais sem recalcular", async () => {
  const tributosRtc = rtcValido(10);
  const gerado = gerarXmlNfce65(pedido({
    rtcXmlHabilitado: true,
    itens: [{ ...itemFixture, cstIbsCbs: "000", cClassTrib: "000001", tributosRtc }],
  }), reservaHomologacao);
  await gravar("13-com-rtc.xml", gerado.xml);
  assert.match(gerado.xml, /<IBSCBS><CST>000<\/CST><cClassTrib>000001<\/cClassTrib>/);
  assert.match(gerado.xml, new RegExp(`<vIBS>${tributosRtc.ibsTotal.toFixed(2)}</vIBS>`));
  assert.match(gerado.xml, new RegExp(`<vCBS>${tributosRtc.cbs.toFixed(2)}</vCBS>`));
  assert.match(gerado.xml, /<IBSCBSTot>/);
  assert.match(gerado.xml, /<vNFTot>/);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("14. RTC habilitado com dados incompletos bloqueia", () => {
  assert.throws(
    () => gerarXmlNfce65(pedido({
      rtcXmlHabilitado: true,
      itens: [{ ...itemFixture, cstIbsCbs: "000", cClassTrib: "000001", tributosRtc: null }],
    }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "XML_IBS_CBS_VALORES_AUSENTES",
  );
});

test("14b. PIS/COFINS CST 07 do CDS Sistemas não é inventado no XML da Gráfica", () => {
  const gerado = gerarXmlNfce65(pedido(), reservaHomologacao);
  assert.equal(gerado.xml.includes("<PIS>"), false);
  assert.equal(gerado.xml.includes("<COFINS>"), false);
  assert.match(gerado.xml, /<vPIS>0.00<\/vPIS>/);
  assert.match(gerado.xml, /<vCOFINS>0.00<\/vCOFINS>/);
});

test("15. mapa oficial continua não aprovado e o gate permanece fechado", () => {
  assert.equal(mapaPagamentosNaoAprovadoNfce65().aprovado, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.throws(
    () => emitirNfce65Oficial(pedido()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );
});
