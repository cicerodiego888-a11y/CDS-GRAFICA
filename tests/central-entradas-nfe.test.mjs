import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cnpjValido,
  NfeXmlValidationError,
  normalizarCnpj,
  validarXmlNfe,
  validarXmlNfeComItens,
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

test("PAP-03B: extrai itens fiscais completos sem regex e preserva snapshot", () => {
  const { nfe } = xmlNfe();
  const xmlComItens = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-001</cProd><cEAN>SEM GTIN</cEAN><xProd>Papel A4</xProd><NCM>48025610</NCM><CFOP>5102</CFOP><uCom>un</uCom><qCom>2.0000</qCom><vUnCom>61.7250</vUnCom><vProd>123.45</vProd><vDesc>0.00</vDesc><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vOutro>0.00</vOutro></prod></det><total>`,
    )
    .replace("<vNF>123.45</vNF>", "<vNF>123.45</vNF><vProd>123.45</vProd><vDesc>0.00</vDesc>");
  const resultado = validarXmlNfeComItens(xmlComItens, cnpjEmpresa);
  assert.equal(resultado.itens.length, 1);
  assert.equal(resultado.itens[0].numeroItem, 1);
  assert.equal(resultado.itens[0].codigoFornecedor, "PAP-001");
  assert.equal(resultado.itens[0].descricao, "Papel A4");
  assert.equal(resultado.itens[0].ncm, "48025610");
  assert.equal(resultado.itens[0].quantidade, "2.0000");
  assert.equal(resultado.itens[0].valorUnitario, "61.7250");
  assert.equal(resultado.itens[0].valorProduto, "123.45");
  assert.equal(resultado.itens[0].gtin, null);
});

test("PAP-03B: rejeita item sem dados, resumo e divergencia de totais", () => {
  const { nfe } = xmlNfe();
  const semItens = nfe.replace("<total>", "<total>");
  assert.throws(() => validarXmlNfeComItens(semItens, cnpjEmpresa), /não contém itens/);

  const comItemDivergente = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-002</cProd><xProd>Papel</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>1.0000</qCom><vUnCom>50.0000</vUnCom><vProd>50.00</vProd><vDesc>0.00</vDesc></prod></det><total>`,
    )
    .replace("<vNF>123.45</vNF>", "<vNF>123.45</vNF><vProd>123.45</vProd><vDesc>0.00</vDesc>");
  assert.throws(() => validarXmlNfeComItens(comItemDivergente, cnpjEmpresa), /diverge do total de produtos/);

  assert.throws(
    () => validarXmlNfeComItens("<resNFe><chNFe>1</chNFe></resNFe>", cnpjEmpresa),
    /somente um resumo/,
  );
});

test("PAP-03B: aceita componentes fiscais válidos e rejeita divergências de acessórios", () => {
  const { nfe } = xmlNfe();
  const xmlCompleto = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-003</cProd><xProd>Papel Premium</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>2.0000</qCom><vUnCom>60.0000</vUnCom><vProd>120.00</vProd><vDesc>5.00</vDesc><vFrete>10.00</vFrete><vSeg>2.00</vSeg><vOutro>1.00</vOutro></prod></det><total>`,
    )
    .replace(
      "<vNF>123.45</vNF>",
      "<vNF>128.00</vNF><vProd>120.00</vProd><vDesc>5.00</vDesc><vFrete>10.00</vFrete><vSeg>2.00</vSeg><vOutro>1.00</vOutro>",
    );
  assert.equal(validarXmlNfeComItens(xmlCompleto, cnpjEmpresa).itens[0].valorFrete, "10.00");

  const freteDivergente = xmlCompleto
    .replace("<vFrete>10.00</vFrete><vSeg>", "<vFrete>11.00</vFrete><vSeg>");
  assert.throws(
    () => validarXmlNfeComItens(freteDivergente, cnpjEmpresa),
    /fretes dos itens diverge/,
  );

  const valorFinalDivergente = xmlCompleto.replace("<vNF>128.00</vNF>", "<vNF>129.00</vNF>");
  assert.throws(
    () => validarXmlNfeComItens(valorFinalDivergente, cnpjEmpresa),
    /valor final da NF-e diverge/,
  );
});

test("PAP-03B: reconcilia os totais fiscais W16-10 uma única vez", () => {
  const { nfe } = xmlNfe();
  const xmlComComponentes = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-006</cProd><xProd>Produto tributado</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>1.0000</qCom><vUnCom>100.0000</vUnCom><vProd>100.00</vProd><vDesc>0.00</vDesc></prod><imposto><ICMS><ICMS10><vICMSDeson>3.00</vICMSDeson><vICMSST>7.00</vICMSST><vFCPST>1.50</vFCPST></ICMS10></ICMS><II><vII>4.00</vII></II><IPI><IPITrib><vIPI>5.00</vIPI></IPITrib></IPI></imposto><impostoDevol><IPI><vIPIDevol>2.00</vIPIDevol></IPI></impostoDevol></det><total>`,
    )
    .replace(
      "<vNF>123.45</vNF>",
      "<vNF>116.50</vNF><vProd>100.00</vProd><vDesc>0.00</vDesc><vICMSDeson>3.00</vICMSDeson><vST>7.00</vST><vFCPST>1.50</vFCPST><vII>4.00</vII><vIPI>5.00</vIPI><vIPIDevol>2.00</vIPIDevol>",
    );

  assert.equal(validarXmlNfeComItens(xmlComComponentes, cnpjEmpresa).valorTotal, "116.50");

  for (const [campo, original, divergenteValor] of [
    ["vICMSDeson", "3.00", "4.00"],
    ["vST", "7.00", "8.00"],
    ["vFCPST", "1.50", "2.50"],
    ["vII", "4.00", "5.00"],
    ["vIPI", "5.00", "6.00"],
    ["vIPIDevol", "2.00", "3.00"],
  ]) {
    const totalStart = xmlComComponentes.indexOf("<ICMSTot>");
    const componente = `<${campo}>${original}</${campo}>`;
    const componenteStart = xmlComComponentes.indexOf(componente, totalStart);
    const divergente =
      xmlComComponentes.slice(0, componenteStart) +
      `<${campo}>${divergenteValor}</${campo}>` +
      xmlComComponentes.slice(componenteStart + componente.length);
    assert.throws(
      () => validarXmlNfeComItens(divergente, cnpjEmpresa),
      /valor final da NF-e diverge/,
      `${campo} deveria compor o total uma única vez`,
    );
  }
});

test("PAP-03B: aceita totais fiscais zerados ou ausentes quando opcionais", () => {
  const { nfe } = xmlNfe();
  const xmlComItem = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-007</cProd><xProd>Produto sem adicionais</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>1.0000</qCom><vUnCom>123.4500</vUnCom><vProd>123.45</vProd><vDesc>0.00</vDesc></prod></det><total>`,
    )
    .replace(
      "<vNF>123.45</vNF>",
      "<vNF>123.45</vNF><vProd>123.45</vProd><vDesc>0.00</vDesc><vICMSDeson>0.00</vICMSDeson><vST>0.00</vST><vFCPST>0.00</vFCPST><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol>",
    );
  assert.equal(validarXmlNfeComItens(xmlComItem, cnpjEmpresa).valorTotal, "123.45");

  const xmlSemTotaisOpcionais = xmlComItem.replace(
    /<(?:vICMSDeson|vST|vFCPST|vII|vIPI|vIPIDevol)>[^<]*<\/(?:vICMSDeson|vST|vFCPST|vII|vIPI|vIPIDevol)>/g,
    "",
  );
  assert.equal(validarXmlNfeComItens(xmlSemTotaisOpcionais, cnpjEmpresa).valorTotal, "123.45");
  assert.throws(
    () => validarXmlNfeComItens(xmlComItem.replace("<vFCPST>0.00</vFCPST>", "<vFCPST>0.001</vFCPST>"), cnpjEmpresa),
    /total fiscal vFCPST.*precisão inválida/,
  );
});

test("PAP-03B-COR: inclui vServ na reconciliacao W16-10", () => {
  const { nfe } = xmlNfe();
  const xmlSemServico = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-008</cProd><xProd>Servico grafico</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>1.0000</qCom><vUnCom>100.0000</vUnCom><vProd>100.00</vProd><vDesc>0.00</vDesc></prod></det><total>`,
    )
    .replace(
      "<vNF>123.45</vNF>",
      "<vNF>100.00</vNF><vProd>100.00</vProd><vDesc>0.00</vDesc>",
    );

  assert.equal(validarXmlNfeComItens(xmlSemServico, cnpjEmpresa).valorTotal, "100.00");

  const xmlServicoZero = xmlSemServico.replace("</ICMSTot>", "<vServ>0.00</vServ></ICMSTot>");
  assert.equal(validarXmlNfeComItens(xmlServicoZero, cnpjEmpresa).valorTotal, "100.00");

  const xmlServicoPositivo = xmlSemServico
    .replace("<vNF>100.00</vNF>", "<vNF>112.50</vNF>")
    .replace("</ICMSTot>", "<vServ>12.50</vServ></ICMSTot>");
  assert.equal(validarXmlNfeComItens(xmlServicoPositivo, cnpjEmpresa).valorTotal, "112.50");

  const xmlServicoDivergente = xmlSemServico.replace("</ICMSTot>", "<vServ>12.50</vServ></ICMSTot>");
  assert.throws(
    () => validarXmlNfeComItens(xmlServicoDivergente, cnpjEmpresa),
    /valor final da NF-e diverge/,
  );

  const xmlServicoPrecisaoInvalida = xmlSemServico.replace("</ICMSTot>", "<vServ>0.001</vServ></ICMSTot>");
  assert.throws(
    () => validarXmlNfeComItens(xmlServicoPrecisaoInvalida, cnpjEmpresa),
    /total fiscal vServ.*precisão inválida/,
  );
});

test("PAP-03B: rejeita quantidade comercial incompatível e aceita arredondamento monetário válido", () => {
  const { nfe } = xmlNfe();
  const xmlIncompativel = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-004</cProd><xProd>Papel</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>3.0000</qCom><vUnCom>40.0000</vUnCom><vProd>119.99</vProd><vDesc>0.00</vDesc></prod></det><total>`,
    )
    .replace("<vNF>123.45</vNF>", "<vNF>119.99</vNF><vProd>119.99</vProd><vDesc>0.00</vDesc>");
  assert.throws(
    () => validarXmlNfeComItens(xmlIncompativel, cnpjEmpresa),
    /quantidade comercial multiplicada/,
  );

  const xmlArredondamento = nfe
    .replace(
      "</dest><total>",
      `</dest><det nItem="1"><prod><cProd>PAP-005</cProd><xProd>Papel</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>1.0000</qCom><vUnCom>10.0050</vUnCom><vProd>10.01</vProd><vDesc>0.00</vDesc></prod></det><total>`,
    )
    .replace("<vNF>123.45</vNF>", "<vNF>10.01</vNF><vProd>10.01</vProd><vDesc>0.00</vDesc>");
  assert.equal(validarXmlNfeComItens(xmlArredondamento, cnpjEmpresa).itens[0].valorProduto, "10.01");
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
