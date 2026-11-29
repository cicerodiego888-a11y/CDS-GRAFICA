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
