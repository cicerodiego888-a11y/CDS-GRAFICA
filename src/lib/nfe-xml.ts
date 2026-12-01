import { XMLParser, XMLValidator } from "fast-xml-parser";

export const MAX_NFE_XML_BYTES = 10 * 1024 * 1024;

export class NfeXmlValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NfeXmlValidationError";
  }
}

export type NfeXmlValidado = {
  chaveAcesso: string;
  cnpjEmitente: string;
  cnpjDestinatario: string;
  numero: string;
  serie: string;
  dataEmissao: Date;
  valorTotal: string;
  tipoXml: "nfe" | "nfeProc";
};

export type NfeItemValidado = {
  numeroItem: number;
  codigoFornecedor: string | null;
  gtin: string | null;
  descricao: string;
  ncm: string | null;
  unidadeComercial: string;
  unidadeTributavel: string | null;
  quantidade: string;
  quantidadeTributavel: string | null;
  valorUnitario: string;
  valorUnitarioTributavel: string | null;
  valorProduto: string;
  valorDesconto: string;
  valorFrete: string;
  valorSeguro: string;
  valorOutrasDespesas: string;
  snapshot: Record<string, unknown>;
};

export type NfeXmlComItensValidado = NfeXmlValidado & {
  itens: NfeItemValidado[];
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: false,
  ignoreDeclaration: true,
});

function objeto(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function texto(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function normalizarCnpj(value: string) {
  return value.replace(/[.\/\-\s]/g, "");
}

export function cnpjValido(value: string) {
  const cnpj = normalizarCnpj(value);
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;

  const calcularDigito = (base: string, pesos: number[]) => {
    const soma = [...base].reduce((total, digito, indice) => total + Number(digito) * pesos[indice], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const primeiro = calcularDigito(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const segundo = calcularDigito(`${cnpj.slice(0, 12)}${primeiro}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return cnpj.endsWith(`${primeiro}${segundo}`);
}

function validarDigitoChave(chave: string) {
  const base = chave.slice(0, 43);
  let soma = 0;
  let peso = 2;
  for (let indice = base.length - 1; indice >= 0; indice -= 1) {
    soma += Number(base[indice]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const digito = resto < 2 ? 0 : 11 - resto;
  return chave.endsWith(String(digito));
}

function valorDecimal(valor: string) {
  const correspondencia = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(valor);
  if (!correspondencia) return null;
  const inteiro = BigInt(correspondencia[1]).toString();
  const centavos = (correspondencia[2] ?? "").padEnd(2, "0");
  return `${inteiro}.${centavos}`;
}

export function validarXmlNfe(xml: string, cnpjEmpresa: string): NfeXmlValidado {
  if (Buffer.byteLength(xml, "utf8") === 0) {
    throw new NfeXmlValidationError("O arquivo XML está vazio.");
  }
  if (Buffer.byteLength(xml, "utf8") > MAX_NFE_XML_BYTES) {
    throw new NfeXmlValidationError("O XML excede o limite de 10 MB.");
  }
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    throw new NfeXmlValidationError("Declarações DTD e de entidades não são aceitas.");
  }
  if (XMLValidator.validate(xml) !== true) {
    throw new NfeXmlValidationError("O XML está malformado.");
  }

  let documento: Record<string, unknown>;
  try {
    documento = parser.parse(xml) as Record<string, unknown>;
  } catch {
    throw new NfeXmlValidationError("Não foi possível interpretar o XML.");
  }

  const raizes = Object.keys(documento).filter((chave) => chave !== "?xml");
  if (raizes.length !== 1) {
    throw new NfeXmlValidationError("O XML não contém uma estrutura única de NF-e.");
  }
  const raiz = raizes[0];
  if (raiz === "resNFe" || raiz === "resEvento") {
    throw new NfeXmlValidationError("RES_NFE é somente um resumo e não pode ser importado como XML completo.");
  }
  if (raiz !== "NFe" && raiz !== "nfeProc") {
    throw new NfeXmlValidationError("A estrutura XML não é uma NF-e reconhecida.");
  }

  const conteudoRaiz = objeto(documento[raiz]);
  const nfe = raiz === "nfeProc" ? objeto(conteudoRaiz?.NFe) : conteudoRaiz;
  const infNfe = objeto(nfe?.infNFe);
  const ide = objeto(infNfe?.ide);
  const emit = objeto(infNfe?.emit);
  const dest = objeto(infNfe?.dest);
  const total = objeto(infNfe?.total);
  const icmsTot = objeto(total?.ICMSTot);
  if (!infNfe || !ide || !emit || !dest || !icmsTot) {
    throw new NfeXmlValidationError("A NF-e não contém os dados fiscais obrigatórios.");
  }

  const identificador = texto(infNfe["@_Id"]);
  const chaveAcesso = identificador?.startsWith("NFe") ? identificador.slice(3) : "";
  const emitente = texto(emit.CNPJ);
  const destinatario = texto(dest.CNPJ);
  const numero = texto(ide.nNF);
  const serie = texto(ide.serie);
  const emissao = texto(ide.dhEmi) ?? texto(ide.dEmi);
  const valorTotalXml = texto(icmsTot.vNF);
  const valorTotal = valorTotalXml ? valorDecimal(valorTotalXml) : null;

  if (!/^\d{44}$/.test(chaveAcesso) || !validarDigitoChave(chaveAcesso)) {
    throw new NfeXmlValidationError("A chave de acesso da NF-e é inválida.");
  }
  if (chaveAcesso.slice(20, 22) !== "55") {
    throw new NfeXmlValidationError("O documento não é uma NF-e modelo 55.");
  }
  if (!emitente || !/^\d{14}$/.test(emitente) || !cnpjValido(emitente)) {
    throw new NfeXmlValidationError("O CNPJ do emitente é inválido ou não foi informado.");
  }
  if (!destinatario || !/^\d{14}$/.test(destinatario) || !cnpjValido(destinatario)) {
    throw new NfeXmlValidationError("O CNPJ do destinatário é inválido ou não foi informado.");
  }
  if (!cnpjValido(cnpjEmpresa)) {
    throw new NfeXmlValidationError("O CNPJ da empresa não está configurado corretamente.");
  }
  if (normalizarCnpj(destinatario) !== normalizarCnpj(cnpjEmpresa)) {
    throw new NfeXmlValidationError("O CNPJ destinatário do XML não corresponde ao CNPJ da empresa.");
  }
  if (chaveAcesso.slice(6, 20) !== normalizarCnpj(emitente)) {
    throw new NfeXmlValidationError("O CNPJ do emitente não corresponde à chave de acesso.");
  }
  if (!numero || !/^\d{1,9}$/.test(numero) || Number(numero) < 1) {
    throw new NfeXmlValidationError("O número da NF-e é inválido ou não foi informado.");
  }
  if (!serie || !/^\d{1,3}$/.test(serie)) {
    throw new NfeXmlValidationError("A série da NF-e é inválida ou não foi informada.");
  }
  if (chaveAcesso.slice(22, 25) !== serie.padStart(3, "0") ||
      chaveAcesso.slice(25, 34) !== numero.padStart(9, "0")) {
    throw new NfeXmlValidationError("Número ou série não correspondem à chave de acesso.");
  }
  if (!emissao || !/^\d{4}-\d{2}-\d{2}/.test(emissao) || !Number.isFinite(Date.parse(emissao))) {
    throw new NfeXmlValidationError("A data de emissão da NF-e é inválida ou não foi informada.");
  }
  const competencia = `${emissao.slice(2, 4)}${emissao.slice(5, 7)}`;
  if (chaveAcesso.slice(2, 6) !== competencia) {
    throw new NfeXmlValidationError("A data de emissão não corresponde à chave de acesso.");
  }
  if (!valorTotal) {
    throw new NfeXmlValidationError("O valor total da NF-e é inválido ou excede numeric(14,2).");
  }

  if (raiz === "nfeProc") {
    const protocolo = objeto(conteudoRaiz?.protNFe);
    const infProtocolo = objeto(protocolo?.infProt);
    const chaveProtocolo = texto(infProtocolo?.chNFe);
    const codigoStatus = texto(infProtocolo?.cStat);
    if (chaveProtocolo !== chaveAcesso || !codigoStatus || !["100", "150"].includes(codigoStatus)) {
      throw new NfeXmlValidationError("O protocolo da NF-e está ausente, inconsistente ou não autorizado.");
    }
  }

  return {
    chaveAcesso,
    cnpjEmitente: normalizarCnpj(emitente),
    cnpjDestinatario: normalizarCnpj(destinatario),
    numero,
    serie,
    dataEmissao: new Date(emissao),
    valorTotal,
    tipoXml: raiz === "NFe" ? "nfe" : "nfeProc",
  };
}

function decimalEscala(value: unknown, escala: 2 | 4) {
  const text = texto(value);
  if (!text) return null;
  const pattern = escala === 2
    ? /^(\d{1,12})(?:\.(\d{1,2}))?$/
    : /^(\d{1,10})(?:\.(\d{1,4}))?$/
  const match = pattern.exec(text);
  if (!match) return null;
  return `${BigInt(match[1]).toString()}.${(match[2] ?? "").padEnd(escala, "0")}`;
}

function decimalOpcional(value: unknown, escala: 2 | 4) {
  if (value === undefined || value === null) return null;
  const text = texto(value);
  if (!text) return null;
  return decimalEscala(text, escala);
}

function arrayOuObjeto(value: unknown) {
  return Array.isArray(value) ? value : value === undefined ? [] : [value];
}

function centavos(textoDecimal: string) {
  const [inteiro, fracao = ""] = textoDecimal.split(".");
  return BigInt(inteiro) * BigInt(100) + BigInt(fracao.padEnd(2, "0").slice(0, 2));
}

function centavosTotalOpcional(total: Record<string, unknown>, campo: string) {
  const valor = total[campo];
  if (valor === undefined || valor === null) return BigInt(0);
  const decimal = decimalEscala(valor, 2);
  if (!decimal) {
    throw new NfeXmlValidationError(`O total fiscal ${campo} possui valor ou precisão inválida.`);
  }
  return centavos(decimal);
}

function unidadeParaEscala(textoDecimal: string, escala: number) {
  const [inteiro, fracao = ""] = textoDecimal.split(".");
  return BigInt(inteiro) * (BigInt(10) ** BigInt(escala)) + BigInt(fracao.padEnd(escala, "0").slice(0, escala));
}

function quantidadeVezesUnitarioCentavos(quantidade: string, unitario: string) {
  const numerador = unidadeParaEscala(quantidade, 4) * unidadeParaEscala(unitario, 4);
  const denominador = BigInt(1000000);
  const quociente = numerador / denominador;
  const resto = numerador % denominador;
  return quociente + (resto >= BigInt(500000) ? BigInt(1) : BigInt(0));
}

export function validarXmlNfeComItens(xml: string, cnpjEmpresa: string): NfeXmlComItensValidado {
  const documentoFiscal = validarXmlNfe(xml, cnpjEmpresa);
  let documento: Record<string, unknown>;
  try {
    documento = parser.parse(xml) as Record<string, unknown>;
  } catch {
    throw new NfeXmlValidationError("Não foi possível interpretar os itens da NF-e.");
  }

  const raiz = Object.keys(documento).find((key) => key !== "?xml");
  const raizObjeto = objeto(raiz ? documento[raiz] : null);
  const nfe = raiz === "nfeProc" ? objeto(raizObjeto?.NFe) : raizObjeto;
  const infNfe = objeto(nfe?.infNFe);
  const dets = arrayOuObjeto(infNfe?.det);
  if (dets.length === 0) {
    throw new NfeXmlValidationError("A NF-e não contém itens para revisão.");
  }

  const itens: NfeItemValidado[] = [];
  let somaProdutos = BigInt(0);
  let somaDescontos = BigInt(0);
  let somaFretes = BigInt(0);
  let somaSeguros = BigInt(0);
  let somaOutras = BigInt(0);
  for (let index = 0; index < dets.length; index += 1) {
    const det = objeto(dets[index]);
    if (!det) throw new NfeXmlValidationError(`O item ${index + 1} da NF-e é inválido.`);
    const numeroAtributo = texto(det["@_nItem"]);
    const numeroItem = numeroAtributo ? Number(numeroAtributo) : index + 1;
    if (!Number.isSafeInteger(numeroItem) || numeroItem < 1) {
      throw new NfeXmlValidationError(`O número do item ${index + 1} é inválido.`);
    }
    const prod = objeto(det.prod);
    if (!prod) throw new NfeXmlValidationError(`Os dados de produto do item ${numeroItem} são obrigatórios.`);
    const descricao = texto(prod.xProd);
    const unidade = texto(prod.uCom);
    const quantidade = decimalEscala(prod.qCom, 4);
    const valorUnitario = decimalEscala(prod.vUnCom, 4);
    const valorProduto = decimalEscala(prod.vProd, 2);
    if (!descricao || !unidade || !quantidade || !valorUnitario || !valorProduto) {
      throw new NfeXmlValidationError(`Os dados fiscais ou a precisão do item ${numeroItem} são inválidos.`);
    }
    if (texto(prod.qCom) === "0" || BigInt(quantidade.replace(".", "")) <= BigInt(0)) {
      throw new NfeXmlValidationError(`A quantidade do item ${numeroItem} deve ser maior que zero.`);
    }
    const esperadoProduto = quantidadeVezesUnitarioCentavos(quantidade, valorUnitario);
    const informadoProduto = centavos(valorProduto);
    if (esperadoProduto !== informadoProduto) {
      throw new NfeXmlValidationError(
        `A quantidade comercial multiplicada pelo valor unitário diverge do valor do produto no item ${numeroItem}.`,
      );
    }

    const desconto = decimalEscala(prod.vDesc ?? "0", 2);
    const frete = decimalEscala(prod.vFrete ?? "0", 2);
    const seguro = decimalEscala(prod.vSeg ?? "0", 2);
    const outras = decimalEscala(prod.vOutro ?? "0", 2);
    if (!desconto || !frete || !seguro || !outras) {
      throw new NfeXmlValidationError(`Os valores acessórios do item ${numeroItem} possuem precisão inválida.`);
    }
    const ncm = texto(prod.NCM);
    if (ncm && !/^\d{2,8}$/.test(ncm)) {
      throw new NfeXmlValidationError(`O NCM do item ${numeroItem} é inválido.`);
    }
    const gtin = texto(prod.cEAN) ?? texto(prod.cEANTrib);
    if (gtin && gtin !== "SEM GTIN" && !/^\d{8}(\d{4,7})?$/.test(gtin)) {
      throw new NfeXmlValidationError(`O GTIN do item ${numeroItem} é inválido.`);
    }
    const quantidadeTributavel = decimalOpcional(prod.qTrib, 4);
    const valorUnitarioTributavel = decimalOpcional(prod.vUnTrib, 4);
    const unidadeTributavel = texto(prod.uTrib);
    const valorBruto = decimalEscala(prod.vProd, 2);

    somaProdutos += BigInt(valorProduto.replace(".", ""));
    somaDescontos += BigInt(desconto.replace(".", ""));
    somaFretes += centavos(frete);
    somaSeguros += centavos(seguro);
    somaOutras += centavos(outras);
    itens.push({
      numeroItem,
      codigoFornecedor: texto(prod.cProd),
      gtin: gtin && gtin !== "SEM GTIN" ? gtin : null,
      descricao,
      ncm,
      unidadeComercial: unidade,
      unidadeTributavel,
      quantidade,
      quantidadeTributavel,
      valorUnitario,
      valorUnitarioTributavel,
      valorProduto,
      valorDesconto: desconto,
      valorFrete: frete,
      valorSeguro: seguro,
      valorOutrasDespesas: outras,
      snapshot: { det: det },
    });
  }

  const total = objeto(infNfe?.total);
  const icmsTot = objeto(total?.ICMSTot);
  if (!icmsTot) throw new NfeXmlValidationError("O total da NF-e não foi informado.");
  const totalProdutosXml = decimalOpcional(icmsTot.vProd, 2);
  const totalDescontosXml = decimalOpcional(icmsTot.vDesc, 2);
  const totalFretesXml = decimalOpcional(icmsTot.vFrete, 2);
  const totalSegurosXml = decimalOpcional(icmsTot.vSeg, 2);
  const totalOutrasXml = decimalOpcional(icmsTot.vOutro, 2);
  if (!totalProdutosXml) {
    throw new NfeXmlValidationError("O total de produtos da NF-e é obrigatório para reconciliar os itens.");
  }
  if (totalProdutosXml) {
    const totalProdutos = centavos(totalProdutosXml);
    if (somaProdutos !== totalProdutos) {
      throw new NfeXmlValidationError("A soma dos valores dos itens diverge do total de produtos da NF-e.");
    }
  }
  if (totalDescontosXml) {
    const totalDescontos = centavos(totalDescontosXml);
    if (somaDescontos !== totalDescontos) {
      throw new NfeXmlValidationError("A soma dos descontos dos itens diverge do total de descontos da NF-e.");
    }
  }
  if (totalFretesXml && somaFretes !== centavos(totalFretesXml)) {
    throw new NfeXmlValidationError("A soma dos fretes dos itens diverge do total de frete da NF-e.");
  }
  if (totalSegurosXml && somaSeguros !== centavos(totalSegurosXml)) {
    throw new NfeXmlValidationError("A soma dos seguros dos itens diverge do total de seguro da NF-e.");
  }
  if (totalOutrasXml && somaOutras !== centavos(totalOutrasXml)) {
    throw new NfeXmlValidationError("A soma das outras despesas dos itens diverge do total de outras despesas da NF-e.");
  }

  const valorNfXml = decimalOpcional(icmsTot.vNF, 2);
  if (!valorNfXml) {
    throw new NfeXmlValidationError("O valor final da NF-e é obrigatório.");
  }
  const valorProdutos = centavos(totalProdutosXml);
  const valorDesconto = totalDescontosXml ? centavos(totalDescontosXml) : BigInt(0);
  const valorFrete = totalFretesXml ? centavos(totalFretesXml) : BigInt(0);
  const valorSeguro = totalSegurosXml ? centavos(totalSegurosXml) : BigInt(0);
  const valorOutras = totalOutrasXml ? centavos(totalOutrasXml) : BigInt(0);
  const icmsDesonerado = centavosTotalOpcional(icmsTot, "vICMSDeson");
  const icmsSt = centavosTotalOpcional(icmsTot, "vST");
  const fcpSt = centavosTotalOpcional(icmsTot, "vFCPST");
  const ii = centavosTotalOpcional(icmsTot, "vII");
  const ipi = centavosTotalOpcional(icmsTot, "vIPI");
  const ipiDevolvido = centavosTotalOpcional(icmsTot, "vIPIDevol");
  const valorServicos = centavosTotalOpcional(icmsTot, "vServ");

  // MOC NF-e 7.0, regra W16-10:
  // vNF = vProd - vDesc - vICMSDeson + vST + vFCPST + vFrete + vSeg
  //       + vOutro + vII + vIPI + vIPIDevol + vServ.
  // Usar os totais ICMSTot; os valores por item já estão consolidados
  // nesses campos e não devem ser somados novamente.
  const valorFinalCalculado =
    valorProdutos -
    valorDesconto +
    icmsSt +
    fcpSt +
    valorFrete +
    valorSeguro +
    valorOutras +
    ii +
    ipi +
    ipiDevolvido -
    icmsDesonerado +
    valorServicos;
  if (centavos(valorNfXml) !== valorFinalCalculado) {
    throw new NfeXmlValidationError("O valor final da NF-e diverge dos componentes fiscais válidos.");
  }

  return { ...documentoFiscal, itens };
}
