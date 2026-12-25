/**
 * CG-NFCE65-OFICIAL Etapa B — XML 65/4.00 e validação XSD.
 * Sem banco oficial, sem assinatura e sem transmissão.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  PACOTE_SCHEMAS_NFCE65,
  conferirHashesSchemasOficiaisNfce65,
  emitirNfce65Oficial,
  gerarXmlNfce65,
  gruposObrigatoriosNfce65Presentes,
  validarXsdEtapaBNfce65,
  validarXsdOficialNfce65,
} from "../src/lib/nfce65/index.ts";
import { MotorNFce } from "../src/lib/nfce-puro.ts";
import { itemFixture, pedidoXmlFixture, reservaHomologacao } from "./fixtures/nfce65-etapa-b.mjs";

const saida = path.resolve("docs/auditoria/nfce65-etapa-b");

async function gravar(nome, xml) {
  await mkdir(saida, { recursive: true });
  await writeFile(path.join(saida, nome), xml, "utf8");
}

test("pacote oficial PL 010i v1.03 confere versão e hashes", () => {
  assert.equal(PACOTE_SCHEMAS_NFCE65.pacote, "PL_010i");
  assert.equal(PACOTE_SCHEMAS_NFCE65.versao, "1.03");
  assert.equal(PACOTE_SCHEMAS_NFCE65.sha256Zip, "DCC86A2234395C6BB8EF8D45CA78ADADC41BC384893C96DBF6100BAFA134CE61");
  const hashes = conferirHashesSchemasOficiaisNfce65();
  assert.equal(hashes.ok, true, hashes.divergencias.join(" | "));
});

test("XML válido de homologação modelo 65 passa no XSD da Etapa B", async () => {
  const gerado = gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao);
  await gravar("valido-homologacao-sem-dest.xml", gerado.xml);
  assert.equal(gerado.modelo, "65");
  assert.equal(gerado.tpAmb, "2");
  assert.equal(gerado.assinado, false);
  assert.match(gerado.xml, /<mod>65<\/mod>/);
  assert.match(gerado.xml, /<tpAmb>2<\/tpAmb>/);
  assert.match(gerado.xml, /<CNPJ>11222333000181<\/CNPJ>/);
  assert.match(gerado.xml, /<NCM>49111090<\/NCM>/);
  assert.match(gerado.xml, /<CFOP>5102<\/CFOP>/);
  assert.match(gerado.xml, /<CSOSN>102<\/CSOSN>/);
  assert.match(gerado.xml, /<tPag>01<\/tPag>/);
  assert.deepEqual(gruposObrigatoriosNfce65Presentes(gerado.xml), []);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
  const oficial = validarXsdOficialNfce65(gerado.xml);
  assert.equal(oficial.ok, false);
  assert.equal(oficial.erros.some((erro) => /Signature/i.test(erro)), true);
});

test("XML com destinatário de homologação também valida no XSD da Etapa B", async () => {
  const gerado = gerarXmlNfce65(pedidoXmlFixture({
    destinatario: { documento: "39053344705", nome: "CONSUMIDOR FIXTURE", indIEDest: "9" },
  }), reservaHomologacao);
  await gravar("valido-homologacao-com-dest.xml", gerado.xml);
  assert.match(gerado.xml, /NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL/);
  const xsd = validarXsdEtapaBNfce65(gerado.xml);
  assert.equal(xsd.ok, true, xsd.ok ? "" : xsd.erros.join(" | "));
});

test("classificação incompleta é recusada sem inventar NCM, CFOP ou CSOSN", () => {
  assert.throws(
    () => gerarXmlNfce65(pedidoXmlFixture({
      itens: [{ ...itemFixture, ncm: null, cfop: null, csosn: null }],
    }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "CLASSIFICACAO_FISCAL_INCOMPLETA",
  );
});

test("mapa de pagamento não aprovado impede geração", () => {
  assert.throws(
    () => gerarXmlNfce65(pedidoXmlFixture({ mapaPagamentos: null }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_AUSENTE",
  );
});

test("CSOSN que exige valor de ICMS não é completado pela Etapa B", () => {
  assert.throws(
    () => gerarXmlNfce65(pedidoXmlFixture({
      itens: [{ ...itemFixture, csosn: "101" }],
    }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "XML_CSOSN_NAO_SUPORTADO",
  );
});

test("produção continua bloqueada na geração de XML", () => {
  assert.throws(
    () => gerarXmlNfce65(pedidoXmlFixture({ ambiente: "producao" }), reservaHomologacao),
    (error) => error instanceof ErroNfce65 && error.codigo === "PRODUCAO_BLOQUEADA",
  );
});

test("XML estruturalmente inválido falha no XSD oficial", async () => {
  const gerado = gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao);
  const invalido = gerado.xml.replace("<NCM>49111090</NCM>", "<NCM>123</NCM>");
  await gravar("invalido-ncm.xml", invalido);
  const xsd = validarXsdEtapaBNfce65(invalido);
  assert.equal(xsd.ok, false);
  assert.equal(xsd.erros.some((erro) => /NCM|padrão|pattern|inválido/i.test(erro)), true);
});

test("XML sem grupo pag falha no XSD", async () => {
  const gerado = gerarXmlNfce65(pedidoXmlFixture(), reservaHomologacao);
  const invalido = gerado.xml.replace(/<pag>[\s\S]*<\/pag>/, "");
  await gravar("invalido-sem-pag.xml", invalido);
  const xsd = validarXsdEtapaBNfce65(invalido);
  assert.equal(xsd.ok, false);
});

test("XML de simulação não é aceito pelo schema oficial", async () => {
  const simulado = MotorNFce.montarResultado({
    numero: 1,
    emitente: { razaoSocial: "X", cnpj: "11222333000181", inscricaoEstadual: null, inscricaoMunicipal: null, uf: "CE", codigoMunicipioIbge: null, regimeTributario: "simples_nacional" },
    dest: { nome: "C", documento: null, tipoPessoa: "fisica", endereco: null, cidade: null, uf: "CE", email: null },
    itens: [{ descricao: "I", quantidade: 1, valorUnitario: 1, valorTotal: 1, ncm: "49111090", cfop: "5102", naturezaFiscal: "mercadoria" }],
  });
  await gravar("invalido-simulacao.xml", simulado.xml);
  const oficial = validarXsdOficialNfce65(simulado.xml);
  assert.equal(oficial.ok, false);
});

test("Etapa B não assina, não transmite e não abre o gate", () => {
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.throws(
    () => emitirNfce65Oficial(pedidoXmlFixture()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );
});
