/**
 * RTC-03B — validador puro de CST IBS/CBS e cClassTrib.
 *
 * Origem: CDS Sistemas commit a7e41a8f7690496c5c759899fcbb09adb0d27b37
 * Fonte: backend/services/fiscal/rtc/validarCstCClassTrib.js
 *
 * Usa exclusivamente o catálogo oficial incorporado em RTC-03A.
 * Não classifica produto e não inventa códigos/associações.
 * Escopo limitado a CST IBS/CBS e cClassTrib desse catálogo.
 *
 * Adaptação TypeScript: ESM, tipos explícitos e catálogo padrão por importação estática do JSON.
 * Sem CommonJS, SQLite, Express, banco, produto, XML ou SEFAZ.
 * O carregamento padrão não depende de caminho físico nem do diretório de execução.
 */

import { existsSync, readFileSync } from "node:fs";
import catalogoOficial from "./catalogo/extracao-cst-cclasstrib-v1.71.json" with { type: "json" };

export const VERSAO_MODULO = "RTC-03B";
export const CAMINHO_CATALOGO_PADRAO = "catalogo/extracao-cst-cclasstrib-v1.71.json";

const RE_CST = /^\d{3}$/;
const RE_CCLASSTRIB = /^\d{6}$/;

export type DetalhesValidacaoRtc = Record<string, unknown>;

export class ErroValidacaoRtc extends Error {
  codigo: string;
  detalhes?: DetalhesValidacaoRtc;

  constructor(codigo: string, mensagem: string, detalhes?: DetalhesValidacaoRtc) {
    super(mensagem);
    this.name = "ErroValidacaoRtc";
    this.codigo = codigo;
    if (detalhes !== undefined) this.detalhes = detalhes;
  }
}

type ItemCstCatalogo = {
  cstIbsCbs: string;
  descricao?: unknown;
};

type ItemCClassCatalogo = {
  cstIbsCbs: string;
  cClassTrib: string;
  nome?: unknown;
  descricao?: unknown;
};

type CatalogoIndexado = {
  informeTecnico: string | null;
  versao: string | null;
  fonteArquivoOriginal: string | null;
  cstPorCodigo: Map<string, ItemCstCatalogo>;
  cClassPorCodigo: Map<string, ItemCClassCatalogo>;
  pares: Set<string>;
};

export type OpcoesCatalogoRtc = {
  catalogo?: unknown;
  caminhoCatalogo?: string;
};

function falhar(codigo: string, mensagem: string, detalhes?: DetalhesValidacaoRtc): never {
  throw new ErroValidacaoRtc(codigo, mensagem, detalhes);
}

function exigirObjeto(valor: unknown, campo: string): asserts valor is Record<string, unknown> {
  if (valor == null || typeof valor !== "object" || Array.isArray(valor)) {
    falhar("ENTRADA_INVALIDA", `${campo} deve ser um objeto explícito.`);
  }
}

function normalizarCodigo(valor: unknown, campo: string, pattern: RegExp, dica: string): string {
  if (typeof valor !== "string") {
    falhar("ENTRADA_INVALIDA", `${campo} deve ser string. ${dica}`);
  }
  const codigo = valor.trim();
  if (!pattern.test(codigo)) {
    falhar("ENTRADA_INVALIDA", `${campo} malformado. ${dica}`);
  }
  return codigo;
}

function indexarCatalogo(bruto: unknown): CatalogoIndexado {
  if (bruto == null || typeof bruto !== "object" || Array.isArray(bruto)) {
    falhar("CATALOGO_INVALIDO", "Catálogo RTC deve ser um objeto JSON com CST e cClassTrib.");
  }
  const catalogo = bruto as Record<string, unknown>;
  if (!Array.isArray(catalogo.cst) || !Array.isArray(catalogo.cClassTrib)) {
    falhar(
      "CATALOGO_INVALIDO",
      "Catálogo RTC inválido: arrays cst e cClassTrib são obrigatórios.",
    );
  }
  if (catalogo.cst.length === 0 || catalogo.cClassTrib.length === 0) {
    falhar("CATALOGO_INVALIDO", "Catálogo RTC inválido: CST ou cClassTrib vazios.");
  }

  const cstPorCodigo = new Map<string, ItemCstCatalogo>();
  for (const item of catalogo.cst) {
    if (!item || typeof item !== "object" || typeof (item as ItemCstCatalogo).cstIbsCbs !== "string") {
      falhar("CATALOGO_INVALIDO", "Catálogo RTC inválido: item CST sem cstIbsCbs.");
    }
    const cstItem = item as ItemCstCatalogo;
    if (!RE_CST.test(cstItem.cstIbsCbs)) {
      falhar("CATALOGO_INVALIDO", `Catálogo RTC inválido: CST fora do formato: ${cstItem.cstIbsCbs}.`);
    }
    if (cstPorCodigo.has(cstItem.cstIbsCbs)) {
      falhar("CATALOGO_INVALIDO", `Catálogo RTC inválido: CST duplicado: ${cstItem.cstIbsCbs}.`);
    }
    cstPorCodigo.set(cstItem.cstIbsCbs, cstItem);
  }

  const cClassPorCodigo = new Map<string, ItemCClassCatalogo>();
  const pares = new Set<string>();
  for (const item of catalogo.cClassTrib) {
    const classItem = item as ItemCClassCatalogo;
    if (
      !item ||
      typeof item !== "object" ||
      typeof classItem.cstIbsCbs !== "string" ||
      typeof classItem.cClassTrib !== "string"
    ) {
      falhar(
        "CATALOGO_INVALIDO",
        "Catálogo RTC inválido: item cClassTrib sem cstIbsCbs/cClassTrib.",
      );
    }
    if (!RE_CST.test(classItem.cstIbsCbs) || !RE_CCLASSTRIB.test(classItem.cClassTrib)) {
      falhar(
        "CATALOGO_INVALIDO",
        `Catálogo RTC inválido: par fora do formato: ${classItem.cstIbsCbs}/${classItem.cClassTrib}.`,
      );
    }
    if (!cstPorCodigo.has(classItem.cstIbsCbs)) {
      falhar(
        "CATALOGO_INVALIDO",
        `Catálogo RTC inválido: cClassTrib ${classItem.cClassTrib} referencia CST ausente ${classItem.cstIbsCbs}.`,
      );
    }
    if (cClassPorCodigo.has(classItem.cClassTrib)) {
      falhar("CATALOGO_INVALIDO", `Catálogo RTC inválido: cClassTrib duplicado: ${classItem.cClassTrib}.`);
    }
    cClassPorCodigo.set(classItem.cClassTrib, classItem);
    pares.add(`${classItem.cstIbsCbs}|${classItem.cClassTrib}`);
  }

  return {
    informeTecnico: typeof catalogo.informeTecnico === "string" ? catalogo.informeTecnico : null,
    versao: typeof catalogo.versao === "string" ? catalogo.versao : null,
    fonteArquivoOriginal:
      typeof catalogo.fonteArquivoOriginal === "string" ? catalogo.fonteArquivoOriginal : null,
    cstPorCodigo,
    cClassPorCodigo,
    pares,
  };
}

function lerArquivoCatalogo(caminho: string): unknown {
  if (!existsSync(caminho)) {
    falhar("CATALOGO_AUSENTE", `Catálogo oficial RTC ausente em: ${caminho}`);
  }
  let texto: string;
  try {
    texto = readFileSync(caminho, "utf8");
  } catch {
    falhar("CATALOGO_AUSENTE", `Falha ao ler catálogo oficial RTC em: ${caminho}`);
  }
  try {
    return JSON.parse(texto);
  } catch {
    falhar("CATALOGO_INVALIDO", `Catálogo oficial RTC não é JSON válido: ${caminho}`);
  }
}

/**
 * Carrega e indexa o catálogo de forma determinística.
 * O catálogo padrão vem do JSON importado estaticamente no módulo.
 * Aceita caminho explícito ou objeto já carregado (somente para teste/diagnóstico).
 */
export function carregarCatalogo(opcoes: OpcoesCatalogoRtc = {}): CatalogoIndexado {
  exigirObjeto(opcoes, "opcoes");
  if (Object.prototype.hasOwnProperty.call(opcoes, "catalogo")) {
    return indexarCatalogo(opcoes.catalogo);
  }
  if (typeof opcoes.caminhoCatalogo === "string" && opcoes.caminhoCatalogo.trim()) {
    return indexarCatalogo(lerArquivoCatalogo(opcoes.caminhoCatalogo));
  }
  return indexarCatalogo(catalogoOficial);
}

export type ResultadoValidacaoCstCClassTrib = {
  ok: true;
  versaoModulo: string;
  cstIbsCbs: string;
  cClassTrib: string;
  descricaoCst: string | null;
  nomeCClassTrib: string | null;
  descricaoCClassTrib: string | null;
  catalogo: {
    informeTecnico: string | null;
    versao: string | null;
    fonteArquivoOriginal: string | null;
  };
};

/**
 * Valida existência e associação de CST IBS/CBS + cClassTrib no catálogo oficial.
 * Não infere classificação de produto.
 */
export function validarCstCClassTrib(
  entrada: unknown,
  opcoes: OpcoesCatalogoRtc = {},
): ResultadoValidacaoCstCClassTrib {
  exigirObjeto(entrada, "entrada");
  exigirObjeto(opcoes, "opcoes");

  const catalogo = carregarCatalogo(opcoes);

  const cstIbsCbs = normalizarCodigo(
    entrada.cstIbsCbs,
    "cstIbsCbs",
    RE_CST,
    'Informe exatamente 3 dígitos (ex.: "000").',
  );
  const cClassTrib = normalizarCodigo(
    entrada.cClassTrib,
    "cClassTrib",
    RE_CCLASSTRIB,
    'Informe exatamente 6 dígitos (ex.: "000001").',
  );

  const cstItem = catalogo.cstPorCodigo.get(cstIbsCbs);
  if (!cstItem) {
    falhar("CST_INEXISTENTE", `CST IBS/CBS inexistente no catálogo oficial: ${cstIbsCbs}.`, {
      cstIbsCbs,
    });
  }

  const classItem = catalogo.cClassPorCodigo.get(cClassTrib);
  if (!classItem) {
    falhar(
      "CCLASSTRIB_INEXISTENTE",
      `cClassTrib inexistente no catálogo oficial: ${cClassTrib}.`,
      { cClassTrib },
    );
  }

  if (!catalogo.pares.has(`${cstIbsCbs}|${cClassTrib}`)) {
    falhar(
      "PAR_INCOMPATIVEL",
      `cClassTrib ${cClassTrib} não está associado ao CST ${cstIbsCbs} no catálogo oficial.`,
      {
        cstIbsCbs,
        cClassTrib,
        cstDoCatalogo: classItem.cstIbsCbs,
      },
    );
  }

  return {
    ok: true,
    versaoModulo: VERSAO_MODULO,
    cstIbsCbs,
    cClassTrib,
    descricaoCst: typeof cstItem.descricao === "string" ? cstItem.descricao : null,
    nomeCClassTrib: typeof classItem.nome === "string" ? classItem.nome : null,
    descricaoCClassTrib: typeof classItem.descricao === "string" ? classItem.descricao : null,
    catalogo: {
      informeTecnico: catalogo.informeTecnico,
      versao: catalogo.versao,
      fonteArquivoOriginal: catalogo.fonteArquivoOriginal,
    },
  };
}
