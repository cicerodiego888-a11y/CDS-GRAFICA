import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cnpjValido,
  NfeXmlValidationError,
  normalizarCnpj,
  validarXmlNfe,
} from "../src/lib/nfe-xml.ts";
import { temPermissaoCentralEntradas } from "../src/lib/central-entradas-permissions.ts";

function digitoCnpj(base, pesos) {
  const resto = [...base].reduce((soma, digito, indice) => soma + Number(digito) * pesos[indice], 0) % 11;
  return String(resto < 2 ? 0 : 11 - resto);
}

function criarCnpj(base) {
  const primeiro = digitoCnpj(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const parcial = `${base}${primeiro}`;
  const segundo = digitoCnpj(parcial, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${parcial}${segundo}`;
}

function digitoChave(base) {
  let soma = 0;
  let peso = 2;
  for (let indice = base.length - 1; indice >= 0; indice -= 1) {
    soma += Number(base[indice]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return String(resto < 2 ? 0 : 11 - resto);
}

const emitente = criarCnpj("123456780001");
const destinatario = criarCnpj("987654320001");
const emissao = "2025-08-14T10:00:00-03:00";

function xmlNfe({ numero = "42", serie = "1", cnpjDest = destinatario, valor = "123.45" } = {}) {
  const base = `35${emissao.slice(2, 4)}${emissao.slice(5, 7)}${emitente}55${serie.padStart(3, "0")}${numero.padStart(9, "0")}1${"00012345"}`;
  const chave = `${base}${digitoChave(base)}`;
  return {
    chave,
    nfe: `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00"><ide><nNF>${numero}</nNF><serie>${serie}</serie><dhEmi>${emissao}</dhEmi></ide><emit><CNPJ>${emitente}</CNPJ></emit><dest><CNPJ>${cnpjDest}</CNPJ></dest><total><ICMSTot><vNF>${valor}</vNF></ICMSTot></total></infNFe></NFe>`,
  };
}

function xmlProcessado(options) {
  const { chave, nfe } = xmlNfe(options);
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${nfe}<protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>`;
}

const cnpjEmpresa = destinatario;

test("importa NF-e processada completa e valida a chave, emitente, destinatário e valores", () => {
  const xml = xmlProcessado();
  const resultado = validarXmlNfe(xml, cnpjEmpresa);

  assert.equal(resultado.chaveAcesso.length, 44);
  assert.equal(resultado.cnpjEmitente, emitente);
  assert.equal(resultado.cnpjDestinatario, destinatario);
  assert.equal(resultado.numero, "42");
  assert.equal(resultado.serie, "1");
  assert.equal(resultado.valorTotal, "123.45");
  assert.equal(resultado.tipoXml, "nfeProc");
  assert.equal(resultado.dataEmissao.toISOString(), "2025-08-14T13:00:00.000Z");
});

test("aceita XML raiz NFe completa sem confundi-la com resumo", () => {
  const { nfe } = xmlNfe();
  assert.equal(validarXmlNfe(nfe, cnpjEmpresa).tipoXml, "nfe");
});

test("rejeita XML malformado, estrutura incompatível e RES_NFE", () => {
  assert.throws(() => validarXmlNfe("<NFe><infNFe></NFe>", cnpjEmpresa), NfeXmlValidationError);
  assert.throws(() => validarXmlNfe("<root><value>1</value></root>", cnpjEmpresa), /não é uma NF-e/);
  assert.throws(() => validarXmlNfe("<resNFe><chNFe>1</chNFe></resNFe>", cnpjEmpresa), /somente um resumo/);
});

test("rejeita CNPJ destinatário diferente do CNPJ configurado na instalação", () => {
  const xml = xmlProcessado({ cnpjDest: emitente });
  assert.throws(() => validarXmlNfe(xml, cnpjEmpresa), /não corresponde ao CNPJ da empresa/);
});

test("rejeita chave com dígito inválido ou metadados divergentes", () => {
  const xml = xmlProcessado();
  const chaveValida = /Id="NFe(\d{44})"/.exec(xml)[1];
  const chaveRuim = `${chaveValida.slice(0, -1)}${chaveValida.endsWith("0") ? "1" : "0"}`;
  const xmlComChaveRuim = xml.replaceAll(chaveValida, chaveRuim);
  assert.throws(() => validarXmlNfe(xmlComChaveRuim, cnpjEmpresa), /chave de acesso.*inválida/);

  const divergente = xml.replace("<nNF>42</nNF>", "<nNF>43</nNF>");
  assert.throws(() => validarXmlNfe(divergente, cnpjEmpresa), /Número ou série/);
});

test("rejeita CNPJs inválidos, total inválido e declarações de entidade", () => {
  const { nfe } = xmlNfe();
  assert.throws(() => validarXmlNfe(nfe, "00000000000000"), /CNPJ da empresa/);
  assert.throws(() => validarXmlNfe(xmlProcessado({ valor: "1.234" }), cnpjEmpresa), /numeric\(14,2\)/);
  assert.throws(
    () => validarXmlNfe(nfe.replace(`<CNPJ>${emitente}</CNPJ>`, `<CNPJ>X${emitente.slice(1)}</CNPJ>`), cnpjEmpresa),
    /CNPJ do emitente/,
  );
  assert.throws(
    () => validarXmlNfe(`<!DOCTYPE NFe [<!ENTITY x "x">]>${nfe}`, cnpjEmpresa),
    /DTD e de entidades/,
  );
  assert.equal(cnpjValido(emitente), true);
  assert.equal(cnpjValido("00000000000000"), false);
  assert.equal(normalizarCnpj("12.345.678/0001-95"), "12345678000195");
});

test("autoriza consulta e importação somente com as permissões já existentes", () => {
  assert.equal(temPermissaoCentralEntradas(null, "consultar"), false);
  assert.equal(temPermissaoCentralEntradas(["compras.criar"], "consultar"), false);
  assert.equal(temPermissaoCentralEntradas(["fiscal.consultar"], "consultar"), true);
  assert.equal(temPermissaoCentralEntradas(["fiscal.consultar"], "importar"), false);
  assert.equal(temPermissaoCentralEntradas(["compras.criar"], "importar"), true);
});
