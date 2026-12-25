/**
 * CG-NFCE-MAPA-01 — mapa operacional existente e aprovação formal.
 * Sem banco oficial, sem SEFAZ e sem marcar o mapa oficial como aprovado.
 */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  MAPA_TPAG_CDS_SISTEMAS_NFCE65,
  avaliarProntidaoHomologacaoNfce65,
  exigirMapaPagamentosAprovado,
  gerarXmlNfce65,
  mapaPagamentosEstaAprovadoNfce65,
  mapaPagamentosNaoAprovadoNfce65,
  validarXsdEtapaBNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";

const saida = path.resolve("docs/auditoria/nfce65-mapa-01");

const mapaFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-25",
  fonteAprovacao: "fixture-mapa-01-nao-oficial",
  codigos: { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 },
};

function pedido(extra = {}) {
  return pedidoXmlFixture({ mapaPagamentos: mapaFixture, ...extra });
}

async function gravar(nome, xml) {
  await mkdir(saida, { recursive: true });
  await writeFile(path.join(saida, nome), xml, "utf8");
}

test("1. códigos operacionais existentes permanecem os do CDS Sistemas", () => {
  assert.deepEqual(MAPA_TPAG_CDS_SISTEMAS_NFCE65, {
    Dinheiro: "01",
    PIX: "17",
    "Cartão de débito": "04",
    "Cartão de crédito": "03",
    "A Prazo": "99",
  });
});

test("2. Dinheiro usa tPag 01", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("02-dinheiro.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>01<\/tPag>/);
  assert.equal(gerado.xml.includes("<card>"), false);
});

test("3. PIX usa tPag 17", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("03-pix.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>17<\/tPag>/);
});

test("4. Débito usa tPag 04", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Cartão de débito", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("04-debito.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>04<\/tPag>/);
});

test("5. Crédito usa tPag 03", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Cartão de crédito", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("05-credito.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>03<\/tPag>/);
});

test("6. A prazo usa tPag 99", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "A Prazo", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("06-prazo.xml", gerado.xml);
  assert.match(gerado.xml, /<indPag>1<\/indPag><tPag>99<\/tPag><xPag>Venda a prazo<\/xPag>/);
});

test("7. pagamentos mistos preservam cada tPag", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [
      { formaPagamento: "PIX", valor: "6.00" },
      { formaPagamento: "Dinheiro", valor: "4.00" },
    ],
  }), reservaHomologacao);
  await gravar("07-misto.xml", gerado.xml);
  assert.match(gerado.xml, /<tPag>17<\/tPag><vPag>6.00<\/vPag>/);
  assert.match(gerado.xml, /<tPag>01<\/tPag><vPag>4.00<\/vPag>/);
});

test("8. troco permanece quando o pagamento supera o total fiscal", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "12.00" }],
  }), reservaHomologacao);
  await gravar("08-troco.xml", gerado.xml);
  assert.match(gerado.xml, /<vTroco>2.00<\/vTroco>/);
});

test("9. cartão sem TEF usa tpIntegra 2", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Cartão de crédito", valor: "10.00" }],
  }), reservaHomologacao);
  await gravar("09-cartao-sem-tef.xml", gerado.xml);
  assert.match(gerado.xml, /<card><tpIntegra>2<\/tpIntegra><\/card>/);
  assert.equal(gerado.xml.includes("<tpIntegra>1</tpIntegra>"), false);
});

test("10. cartão com TEF aprovado não inventa integração sem transação no contrato", async () => {
  const xmlFonte = await readFile(path.resolve("src/lib/nfce65/xml.ts"), "utf8");
  const contrato = await readFile(path.resolve("src/lib/nfce65/contratos.ts"), "utf8");
  assert.match(xmlFonte, /<tpIntegra>2<\/tpIntegra>/);
  assert.equal(xmlFonte.includes("tpIntegra>1"), false);
  assert.equal(contrato.includes("tef"), false);
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Cartão de débito", valor: "10.00" }],
  }), reservaHomologacao);
  assert.match(gerado.xml, /<tpIntegra>2<\/tpIntegra>/);
  assert.equal(gerado.xml.includes("<cAut>"), false);
});

test("11. cartão com TEF não aprovado permanece não integrado", async () => {
  const gerado = gerarXmlNfce65(pedido({
    pagamentos: [{ formaPagamento: "Cartão de crédito", valor: "10.00" }],
  }), reservaHomologacao);
  assert.match(gerado.xml, /<tPag>03<\/tPag>/);
  assert.match(gerado.xml, /<tpIntegra>2<\/tpIntegra>/);
});

test("12. aprovação do mapa continua exigindo decisão formal", async () => {
  const oficial = mapaPagamentosNaoAprovadoNfce65();
  assert.equal(oficial.aprovado, false);
  assert.deepEqual(oficial.codigos, {});
  assert.equal(mapaPagamentosEstaAprovadoNfce65(oficial), false);
  assert.equal(mapaPagamentosEstaAprovadoNfce65({
    aprovado: false,
    aprovadoEm: "2026-12-25",
    fonteAprovacao: "cds-sistemas",
    codigos: { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 },
  }), false);
  assert.throws(
    () => exigirMapaPagamentosAprovado(oficial, [{ formaPagamento: "Dinheiro", valor: "10.00" }]),
    (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_NAO_APROVADO",
  );
  assert.throws(
    () => gerarXmlNfce65(pedidoXmlFixture({ mapaPagamentos: oficial }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_NAO_APROVADO",
  );
  const pdv = await readFile(path.resolve("src/lib/pdv-transmissao-fiscal.ts"), "utf8");
  assert.match(pdv, /consultarMapaPagamentosPersistidoNfce65/);
  assert.equal(pdv.includes("localStorage"), false);
  const prontidao = avaliarProntidaoHomologacaoNfce65({
    certificadoPresente: true,
    certificadoVigente: true,
    cnpjCertificadoConfere: true,
    cscHomologacaoPresente: true,
    cscHomologacaoValidadoLocalmente: true,
    crtPersistido: false,
    mapaPagamentosAprovado: mapaPagamentosEstaAprovadoNfce65(oficial),
    itensComClassificacaoCompleta: true,
    schemaNumeracaoOficialPresente: true,
    endpointsHomologacaoPersistidos: false,
    autorizacaoPoTransmissao: false,
  });
  assert.equal(prontidao.prontoParaTransmissao, false);
  assert.ok(prontidao.bloqueios.some((item) => item.codigo === "MAPA_PAGAMENTO_AUSENTE"));
});

test("13. regressão da montagem XML NFC-e", async () => {
  const gerado = gerarXmlNfce65(pedido({
    itens: [{
      ...pedido().itens[0],
      origemMercadoria: "",
      cest: "1234567",
    }],
  }), reservaHomologacao);
  await gravar("13-regressao.xml", gerado.xml);
  assert.match(gerado.xml, /<CRT>1<\/CRT>/);
  assert.match(gerado.xml, /<orig>0<\/orig>/);
  assert.match(gerado.xml, /<CEST>1234567<\/CEST>/);
  assert.match(gerado.xml, /<tPag>01<\/tPag>/);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("14. composição fiscal/gerencial e gates permanecem preservados", async () => {
  const composicao = await readFile(path.resolve("src/lib/nfce65/composicao-venda.ts"), "utf8");
  assert.match(composicao, /aplicarPoliticaDinheiroG2/);
  assert.match(composicao, /classificarRecebimentosG2/);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.cadastrarEndpointsReais, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
});
