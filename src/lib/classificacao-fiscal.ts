export type DadosClassificacaoFiscalEntrada = {
  ncm?: unknown;
  cfop?: unknown;
  cst?: unknown;
  csosn?: unknown;
  origemMercadoria?: unknown;
  cest?: unknown;
  aliquotaIcms?: unknown;
  aliquotaPis?: unknown;
  aliquotaCofins?: unknown;
};

export type DadosClassificacaoFiscal = {
  ncm: string | null;
  cfop: string | null;
  cst: string | null;
  csosn: string | null;
  origemMercadoria: string | null;
  cest: string | null;
  aliquotaIcms: number | null;
  aliquotaPis: number | null;
  aliquotaCofins: number | null;
};

export class ErroClassificacaoFiscal extends Error {
  constructor(campo: string, mensagem: string) {
    super(`${campo}: ${mensagem}`);
    this.name = "ErroClassificacaoFiscal";
  }
}

function textoOpcional(valor: unknown) {
  if (valor == null) return null;
  const texto = String(valor).trim();
  return texto || null;
}

function digitos(valor: unknown) {
  const texto = textoOpcional(valor);
  return texto ? texto.replace(/\D/g, "") : null;
}

export function normalizarNcm(valor: unknown): string | null {
  const texto = textoOpcional(valor);
  if (!texto) return null;
  const compacto = /^\d{8}$/.test(texto);
  const pontuado = /^\d{4}\.\d{2}\.\d{2}$/.test(texto);
  if (!compacto && !pontuado) {
    throw new ErroClassificacaoFiscal("NCM", "Informe 8 dígitos ou o formato 0000.00.00.");
  }
  return texto.replace(/\D/g, "");
}

export function normalizarCfop(valor: unknown): string | null {
  const cfop = digitos(valor);
  if (!cfop) return null;
  if (!/^\d{4}$/.test(cfop)) throw new ErroClassificacaoFiscal("CFOP", "Informe 4 dígitos.");
  return cfop;
}

export function normalizarCst(valor: unknown): string | null {
  const cst = digitos(valor);
  if (!cst) return null;
  if (!/^\d{2}$/.test(cst)) throw new ErroClassificacaoFiscal("CST", "Informe 2 dígitos.");
  return cst;
}

export function normalizarCsosn(valor: unknown): string | null {
  const csosn = digitos(valor);
  if (!csosn) return null;
  if (!/^\d{3}$/.test(csosn)) throw new ErroClassificacaoFiscal("CSOSN", "Informe 3 dígitos.");
  return csosn;
}

export function normalizarOrigemMercadoria(valor: unknown): string | null {
  const origem = digitos(valor);
  if (!origem) return null;
  if (!/^[0-8]$/.test(origem)) {
    throw new ErroClassificacaoFiscal("Origem da mercadoria", "Informe um código de origem aprovado.");
  }
  return origem;
}

export function normalizarCest(valor: unknown): string | null {
  const cest = digitos(valor);
  if (!cest) return null;
  if (!/^\d{7}$/.test(cest)) throw new ErroClassificacaoFiscal("CEST", "Informe 7 dígitos.");
  return cest;
}

export function normalizarAliquota(valor: unknown, campo: string): number | null {
  if (valor == null) return null;
  const texto = String(valor).trim().replace(",", ".");
  if (!texto) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) {
    throw new ErroClassificacaoFiscal(campo, "Informe uma alíquota válida com até 2 casas decimais.");
  }
  const numero = Number(texto);
  if (!Number.isFinite(numero) || numero < 0 || numero > 100) {
    throw new ErroClassificacaoFiscal(campo, "Informe uma alíquota entre 0 e 100.");
  }
  return numero;
}

export function montarClassificacaoFiscal(
  entrada: DadosClassificacaoFiscalEntrada,
): DadosClassificacaoFiscal {
  return {
    ncm: normalizarNcm(entrada.ncm),
    cfop: normalizarCfop(entrada.cfop),
    cst: normalizarCst(entrada.cst),
    csosn: normalizarCsosn(entrada.csosn),
    origemMercadoria: normalizarOrigemMercadoria(entrada.origemMercadoria),
    cest: normalizarCest(entrada.cest),
    aliquotaIcms: normalizarAliquota(entrada.aliquotaIcms, "Alíquota ICMS"),
    aliquotaPis: normalizarAliquota(entrada.aliquotaPis, "Alíquota PIS"),
    aliquotaCofins: normalizarAliquota(entrada.aliquotaCofins, "Alíquota COFINS"),
  };
}
