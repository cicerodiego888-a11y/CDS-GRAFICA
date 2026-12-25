/**
 * CG-FISCAL-CRT-01 — fallback CRT 1 no backend.
 * Sem banco oficial, sem SEFAZ e sem consumo de numeração oficial.
 */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  CRT_PADRAO_NFCE65,
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  MAPA_TPAG_CDS_SISTEMAS_NFCE65,
  crtExplicitoNfce65,
  gerarXmlNfce65,
  resolverCrtNfce65,
  validarPreEmissaoNfce65,
  validarXsdEtapaBNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";

const saida = path.resolve("docs/auditoria/nfce65-crt-01");

const mapaParidade = {
  aprovado: true,
  aprovadoEm: "2026-12-25",
  fonteAprovacao: "fixture-crt-01",
  codigos: { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 },
};

function pedido(extra = {}) {
  return pedidoXmlFixture({ mapaPagamentos: mapaParidade, ...extra });
}

async function gravar(nome, xml) {
  await mkdir(saida, { recursive: true });
  await writeFile(path.join(saida, nome), xml, "utf8");
}

test("1. CRT ausente resolve para 1", () => {
  assert.equal(CRT_PADRAO_NFCE65, "1");
  assert.equal(resolverCrtNfce65(undefined), "1");
});

test("2. CRT null resolve para 1", () => {
  assert.equal(resolverCrtNfce65(null), "1");
});

test("3. CRT vazio resolve para 1", () => {
  assert.equal(resolverCrtNfce65(""), "1");
  assert.equal(resolverCrtNfce65("   "), "1");
});

test("4. CRT 1 explícito permanece 1", () => {
  assert.equal(resolverCrtNfce65("1"), "1");
});

test("5. CRT 2 explícito permanece 2", () => {
  assert.equal(resolverCrtNfce65("2"), "2");
});

test("6. CRT 3 explícito permanece 3", () => {
  assert.equal(resolverCrtNfce65("3"), "3");
});

test("7. CRT 4 explícito permanece 4", () => {
  assert.equal(resolverCrtNfce65("4"), "4");
});

test("8. CRT inválido bloqueia", () => {
  for (const valor of ["9", "0", "simples_nacional", "5"]) {
    assert.throws(
      () => resolverCrtNfce65(valor),
      (error) => error instanceof ErroNfce65 && error.codigo === "CLASSIFICACAO_FISCAL_INCOMPLETA",
    );
  }
  assert.equal(crtExplicitoNfce65(null), null);
});

test("9. NFC-e recebe CRT resolvido", async () => {
  const ausente = gerarXmlNfce65(pedido({ crt: null }), reservaHomologacao);
  await gravar("09-crt-ausente.xml", ausente.xml);
  assert.match(ausente.xml, /<CRT>1<\/CRT>/);
  assert.match(ausente.xml, /<CSOSN>102<\/CSOSN>/);

  const vazio = gerarXmlNfce65(pedido({ crt: "" }), reservaHomologacao);
  assert.match(vazio.xml, /<CRT>1<\/CRT>/);

  for (const crt of ["1", "2"]) {
    const gerado = gerarXmlNfce65(pedido({ crt }), reservaHomologacao);
    await gravar(`09-crt-${crt}.xml`, gerado.xml);
    assert.match(gerado.xml, new RegExp(`<CRT>${crt}</CRT>`));
  }
  assert.equal(resolverCrtNfce65("4"), "4");
  assert.throws(
    () => gerarXmlNfce65(pedido({ crt: "4" }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "IBS_CBS_ENQUADRAMENTO_INSUFICIENTE",
  );

  const pre = validarPreEmissaoNfce65(pedido({ crt: null }));
  assert.equal(pre.crt, "1");
  assert.equal(pre.ibsCbs.crt, "1");

  const pedidoCrt3 = pedido({
    crt: "3",
    dataEmissao: new Date("2026-08-02T15:00:00-03:00"),
    itens: [{
      ...pedido().itens[0],
      csosn: null,
      cst: "00",
    }],
  });
  const pre3 = validarPreEmissaoNfce65(pedidoCrt3);
  assert.equal(pre3.crt, "3");
  assert.throws(
    () => gerarXmlNfce65(pedidoCrt3, reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "XML_DADOS_INCOMPLETOS",
  );
});

test("10. NF-e de emissão ainda não está implementada", async () => {
  const nfe = await readFile(path.resolve("src/lib/nfe-xml.ts"), "utf8");
  assert.equal(nfe.includes("resolverCrtNfce65"), false);
  assert.equal(nfe.includes("<CRT>"), false);
  assert.match(nfe, /nfeProc|chaveAcesso/);
});

test("11. regressão da montagem XML NFC-e", async () => {
  const gerado = gerarXmlNfce65(pedido({
    itens: [{
      ...pedido().itens[0],
      origemMercadoria: "",
      cest: "1234567",
    }],
  }), reservaHomologacao);
  await gravar("11-regressao.xml", gerado.xml);
  assert.match(gerado.xml, /<CRT>1<\/CRT>/);
  assert.match(gerado.xml, /<orig>0<\/orig>/);
  assert.match(gerado.xml, /<NCM>49111090<\/NCM><CEST>1234567<\/CEST><CFOP>5102<\/CFOP>/);
  assert.match(gerado.xml, /<CSOSN>102<\/CSOSN>/);
  assert.match(gerado.xml, /<tPag>01<\/tPag>/);
  assert.equal(gerado.xml.includes("<IBSCBS>"), false);
});

test("12. validação XSD dos XMLs aplicáveis", async () => {
  const casos = [
    ["09-crt-ausente.xml", pedido({ crt: null })],
    ["09-crt-1.xml", pedido({ crt: "1" })],
    ["09-crt-2.xml", pedido({ crt: "2" })],
    ["11-regressao.xml", pedido({
      itens: [{
        ...pedido().itens[0],
        origemMercadoria: "",
        cest: "1234567",
      }],
    })],
  ];
  for (const [nome, entrada] of casos) {
    const gerado = gerarXmlNfce65(entrada, reservaHomologacao);
    await gravar(nome, gerado.xml);
    const xsd = validarXsdEtapaBNfce65(gerado.xml);
    assert.equal(xsd.ok, true, xsd.ok ? "" : `${nome}: ${xsd.erros.join(" | ")}`);
  }
});

test("composição e fluxo resolvem CRT no backend sem gravar o padrão", async () => {
  const composicao = await readFile(path.resolve("src/lib/nfce65/composicao-venda.ts"), "utf8");
  const fluxo = await readFile(path.resolve("src/lib/nfce65/fluxo-teste.ts"), "utf8");
  const acoes = await readFile(path.resolve("src/app/configuracoes-avancadas/actions.ts"), "utf8");
  assert.match(composicao, /resolverCrtNfce65/);
  assert.match(composicao, /crtPersistidoDaEmpresa/);
  assert.doesNotMatch(composicao, /UPDATE empresas/);
  assert.match(fluxo, /input\.crt !== undefined/);
  assert.match(acoes, /crtInformado === "1"/);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.cadastrarEndpointsReais, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
});
