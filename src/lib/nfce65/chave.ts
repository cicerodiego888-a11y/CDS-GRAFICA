/**
 * CG-NFCE65-OFICIAL Etapa B — chave de acesso do leiaute 4.00.
 * Não inventa CNPJ, série, número nem código numérico.
 */

import { ErroNfce65 } from "./erros.ts";

const PESOS = [2, 3, 4, 5, 6, 7, 8, 9];

export function somenteDigitosNfce65(valor: string): string {
  return valor.replace(/\D/g, "");
}

export function dvChaveAcessoNfce65(chave43: string): string {
  if (!/^[0-9]{6}[0-9A-Z]{12}[0-9]{25}$/.test(chave43)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Base da chave de acesso inválida para cálculo do DV.");
  }
  let soma = 0;
  let peso = 0;
  for (let i = chave43.length - 1; i >= 0; i -= 1) {
    const codigo = chave43.charCodeAt(i) - 48;
    soma += codigo * PESOS[peso];
    peso = (peso + 1) % PESOS.length;
  }
  const resto = soma % 11;
  const dv = resto === 0 || resto === 1 ? 0 : 11 - resto;
  return String(dv);
}

export function montarChaveAcessoNfce65(input: {
  cUF: string;
  aamm: string;
  cnpj: string;
  serie: string;
  numero: number;
  tpEmis: string;
  cNF: string;
}): { chave: string; cDV: string; id: string } {
  const cnpj = input.cnpj.replace(/[^0-9A-Z]/g, "").toUpperCase();
  const serie = input.serie.padStart(3, "0");
  const nNF = String(input.numero).padStart(9, "0");
  if (!/^\d{2}$/.test(input.cUF) || !/^\d{4}$/.test(input.aamm) || !/^[0-9A-Z]{14}$/.test(cnpj)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "UF, AAMM ou CNPJ insuficientes para a chave de acesso.");
  }
  if (!/^\d{3}$/.test(serie) || !/^\d{9}$/.test(nNF) || !/^[1-9]$/.test(input.tpEmis) || !/^\d{8}$/.test(input.cNF)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Série, número, tpEmis ou cNF inválidos para a chave de acesso.");
  }
  if (input.cNF === nNF.slice(-8) || input.cNF === String(input.numero).padStart(8, "0")) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "cNF não pode repetir o número da NFC-e.");
  }
  const base = `${input.cUF}${input.aamm}${cnpj}65${serie}${nNF}${input.tpEmis}${input.cNF}`;
  const cDV = dvChaveAcessoNfce65(base);
  const chave = `${base}${cDV}`;
  return { chave, cDV, id: `NFe${chave}` };
}
