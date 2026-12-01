import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { MotorNFce, pedidoElegivelNfce } from "../src/lib/nfce-puro";

const emitente = {
  razaoSocial: "CDS Grafica Teste",
  cnpj: "11222333000181",
  inscricaoEstadual: "123456789",
  inscricaoMunicipal: null,
  uf: "SP",
  codigoMunicipioIbge: "3550308",
  regimeTributario: "simples_nacional",
};

const destinatario = {
  nome: "Cliente Teste",
  documento: "52998224725",
  tipoPessoa: "fisica",
  endereco: "Rua Teste, 10",
  cidade: "São Paulo",
  uf: "SP",
  email: "teste@example.com",
};

const itens = [{
  descricao: "Banner 1x1",
  quantidade: 1,
  valorUnitario: 100,
  valorTotal: 100,
  ncm: "49111010",
  cfop: "5102",
  naturezaFiscal: "mercadoria",
}];

test("NFC-e simulada gera resultado inequívoco e não transmite", () => {
  const resultado = MotorNFce.montarResultado({
    numero: 42,
    emitente,
    dest: destinatario,
    itens,
  });
  assert.equal(resultado.status, "SIMULADA_NAO_TRANSMITIDA");
  assert.equal(resultado.ambiente, "SIMULACAO_LOCAL");
  assert.equal(resultado.chaveAcesso, "SIMULADA-NÃO-FISCAL");
  assert.equal(resultado.protocolo, null);
  assert.match(resultado.xml, /SIMULACAO_LOCAL/);
  assert.match(resultado.xml, /DOCUMENTO NÃO FISCAL/);
  assert.match(resultado.xml, /NÃO TRANSMITIDO À SEFAZ/);
  assert.match(resultado.xml, /ASSINATURA APENAS PARA INSPEÇÃO LOCAL/);
  assert.equal("transmitir" in MotorNFce, false);
});

test("NFC-e simulada rejeita dados fiscais invalidos", () => {
  const valido = MotorNFce.validar(emitente, destinatario, itens);
  assert.equal(valido.ok, true);

  const invalidos = MotorNFce.validar(
    { ...emitente, cnpj: null, uf: null },
    { ...destinatario, documento: "00000000000" },
    [],
  );
  assert.equal(invalidos.ok, false);
  assert.ok(invalidos.erros.some((erro) => erro.includes("CNPJ")));
  assert.ok(invalidos.erros.some((erro) => erro.includes("UF")));
  assert.ok(invalidos.erros.some((erro) => erro.includes("ao menos um item")));
});

test("NFC-e simulada falha ao montar com item ou valor invalido", () => {
  assert.throws(() => MotorNFce.montarResultado({
    numero: 43,
    emitente,
    dest: destinatario,
    itens: [],
  }), /simulada inválida/);

  assert.throws(() => MotorNFce.montarResultado({
    numero: 44,
    emitente,
    dest: destinatario,
    itens: [{ ...itens[0], valorTotal: 0 }],
  }), /simulada inválida/);
});

test("acao NFC-e simulada nao chama adaptador de transmissao", async () => {
  const action = await readFile(
    path.resolve(process.cwd(), "src/app/(app)/fiscal/actions.ts"),
    "utf8",
  );
  const inicio = action.indexOf("export async function simularNfceAction");
  const fim = action.indexOf("export async function cancelarDocumentoAction", inicio);
  assert.ok(inicio >= 0);
  assert.ok(fim > inicio);
  const trecho = action.slice(inicio, fim);
  assert.doesNotMatch(trecho, /\.transmitir\(|evento:\s*"transmissao"|status:\s*"transmitida"/i);
  assert.match(trecho, /SIMULADA_NAO_TRANSMITIDA|SIMULACAO_LOCAL|simulada/);
});

test("NFC-e rejeita quantidade preco total NaN infinito descricao e NCM invalidos", () => {
  for (const campo of [
    { quantidade: NaN },
    { quantidade: Infinity },
    { quantidade: 0 },
    { quantidade: -1 },
    { valorUnitario: NaN },
    { valorUnitario: Infinity },
    { valorUnitario: 0 },
    { valorTotal: NaN },
    { valorTotal: Infinity },
    { valorTotal: 0 },
    { descricao: "" },
    { descricao: "   " },
    { ncm: "123" },
    { ncm: "ABC12345" },
  ]) {
    const resultado = MotorNFce.validar(emitente, destinatario, [{ ...itens[0], ...campo }]);
    assert.equal(resultado.ok, false);
  }
});

test("NFC-e valida coerencia quantidade preco total em duas casas", () => {
  assert.equal(MotorNFce.validar(emitente, destinatario, [{
    ...itens[0], quantidade: 1.234, valorUnitario: 100, valorTotal: 123.40,
  }]).ok, true);

  assert.equal(MotorNFce.validar(emitente, destinatario, [{
    ...itens[0], quantidade: 2, valorUnitario: 100, valorTotal: 199.99,
  }]).ok, false);

  assert.equal(MotorNFce.validar(emitente, destinatario, [{
    ...itens[0], quantidade: 1.23456, valorUnitario: 100, valorTotal: 123.46,
  }]).ok, false);
});

test("estado real elegivel e cancelado sao separados", () => {
  assert.equal(pedidoElegivelNfce("em_conferencia"), true);
  assert.equal(pedidoElegivelNfce("pronto"), true);
  assert.equal(pedidoElegivelNfce("concluido"), true);
  for (const estado of ["aberto", "aguardando_pagamento", "aguardando_material", "aguardando_arte", "liberado_producao", "em_producao", "em_acabamento", "cancelado"]) {
    assert.equal(pedidoElegivelNfce(estado), false);
  }
});

test("CFOP usa especifico do item ou padrao configurado", async () => {
  const service = await readFile(
    path.resolve(process.cwd(), "src/lib/nfce-simulacao.ts"),
    "utf8",
  );
  assert.match(service, /const cfopPadrao = config\.fiscal\?\.cfopPadrao/);
  assert.match(service, /cfop: item\.cfop/);

  const xmlEspecifico = MotorNFce.gerarXml({
    numero: 45,
    emitente,
    dest: destinatario,
    itens: [{ ...itens[0], cfop: "5101" }],
    cfopPadrao: "5102",
  });
  assert.match(xmlEspecifico, /<CFOP>5101<\/CFOP>/);
  const xmlPadrao = MotorNFce.gerarXml({
    numero: 46,
    emitente,
    dest: destinatario,
    itens: [{ ...itens[0], cfop: null }],
    cfopPadrao: "5102",
  });
  assert.match(xmlPadrao, /<CFOP>5102<\/CFOP>/);
});
