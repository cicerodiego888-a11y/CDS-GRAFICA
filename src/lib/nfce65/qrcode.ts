/**
 * CG-NFCE65-OFICIAL Etapa C — QR Code NFC-e versão 2.00 online e grupo infNFeSupl.
 * CSC e identificador entram só em memória. Produção permanece bloqueada.
 */

import { createHash } from "node:crypto";
import type { AmbienteNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { extrairElementoXml } from "./c14n.ts";

export const VERSAO_QRCODE_NFCE65 = "2" as const;

export const URLS_NFCE_CE = {
  homologacao: {
    qrCode: "http://nfceh.sefaz.ce.gov.br/pages/ShowNFCe.html",
    urlChave: "http://nfceh.sefaz.ce.gov.br/pages/consultaChaveAcesso.jsf",
  },
  producao: {
    qrCode: "http://nfce.sefaz.ce.gov.br/pages/ShowNFCe.html",
    urlChave: "http://nfce.sefaz.ce.gov.br/pages/consultaChaveAcesso.jsf",
  },
} as const;

export type PedidoQrCodeNfce65 = {
  xml: string;
  ambiente: AmbienteNfce65;
  ambienteCsc: AmbienteNfce65;
  identificadorCsc: string;
  csc: string;
};

function textoTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return match?.[1] ?? "";
}

export function identificadorCscSemZeros(valor: string): string {
  const limpo = valor.trim().replace(/^0+/, "");
  if (!/^[1-9][0-9]{0,5}$/.test(limpo) && limpo !== "0") {
    throw new ErroNfce65("CSC_INVALIDO", "Identificador do CSC inválido.");
  }
  return limpo === "" ? "0" : limpo;
}

export function hashQrCodeOnlineV2(input: {
  chave: string;
  tpAmb: "1" | "2";
  identificadorCsc: string;
  csc: string;
}): string {
  const id = identificadorCscSemZeros(input.identificadorCsc);
  const base = `${input.chave}|${VERSAO_QRCODE_NFCE65}|${input.tpAmb}|${id}${input.csc}`;
  return createHash("sha1").update(base, "utf8").digest("hex").toUpperCase();
}

export function montarQrCodeNfce65(pedido: PedidoQrCodeNfce65): {
  qrCode: string;
  urlChave: string;
  hash: string;
  xmlComSupl: string;
} {
  if (pedido.ambiente === "producao" || pedido.ambienteCsc === "producao") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "A Etapa C não gera QR Code de produção.");
  }
  if (pedido.ambiente !== "homologacao" || pedido.ambienteCsc !== pedido.ambiente) {
    throw new ErroNfce65("CSC_AMBIENTE_INCORRETO", "CSC e QR Code devem pertencer ao mesmo ambiente de homologação.");
  }
  if (!pedido.csc || pedido.csc.trim().length < 16 || pedido.csc.trim().length > 36) {
    throw new ErroNfce65("CSC_INVALIDO", "CSC de fixture/homologação com tamanho inválido.");
  }
  const tpAmb = textoTag(pedido.xml, "tpAmb");
  if (tpAmb !== "2") {
    throw new ErroNfce65("AMBIENTE_INVALIDO", "O XML não está em homologação.");
  }
  const id = pedido.xml.match(/Id="(NFe[0-9A-Z]{44})"/)?.[1];
  const chave = id?.slice(3) ?? "";
  if (!/^[0-9]{6}[0-9A-Z]{12}[0-9]{26}$/.test(chave)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Chave de acesso ausente para o QR Code.");
  }
  const urls = URLS_NFCE_CE.homologacao;
  const idCsc = identificadorCscSemZeros(pedido.identificadorCsc);
  const hash = hashQrCodeOnlineV2({
    chave,
    tpAmb: "2",
    identificadorCsc: idCsc,
    csc: pedido.csc.trim(),
  });
  const qrCode = `${urls.qrCode}?p=${chave}|${VERSAO_QRCODE_NFCE65}|2|${idCsc}|${hash}`;
  const supl = `<infNFeSupl><qrCode>${qrCode}</qrCode><urlChave>${urls.urlChave}</urlChave></infNFeSupl>`;
  if (pedido.xml.includes("<infNFeSupl")) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "O XML já contém infNFeSupl.");
  }
  if (!pedido.xml.includes("</infNFe>")) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "XML sem infNFe para inserir infNFeSupl.");
  }
  return {
    qrCode,
    urlChave: urls.urlChave,
    hash,
    xmlComSupl: pedido.xml.replace("</infNFe>", `</infNFe>${supl}`),
  };
}

export function validarQrCodeNfce65(input: {
  xml: string;
  ambiente: AmbienteNfce65;
  identificadorCsc: string;
  csc: string;
}): { ok: true } | { ok: false; motivo: string } {
  try {
    const qr = textoTag(input.xml, "qrCode").replace(/&amp;/g, "&");
    const urlChave = textoTag(input.xml, "urlChave");
    const esperado = montarQrCodeNfce65({
      xml: input.xml.replace(/<infNFeSupl>[\s\S]*<\/infNFeSupl>/, ""),
      ambiente: input.ambiente,
      ambienteCsc: input.ambiente,
      identificadorCsc: input.identificadorCsc,
      csc: input.csc,
    });
    if (qr !== esperado.qrCode) return { ok: false, motivo: "QR Code divergente do cálculo independente." };
    if (urlChave !== esperado.urlChave) return { ok: false, motivo: "urlChave divergente do ambiente." };
    if (!extrairElementoXml(input.xml, "infNFeSupl")) return { ok: false, motivo: "infNFeSupl ausente." };
    return { ok: true };
  } catch (error) {
    return { ok: false, motivo: error instanceof Error ? error.message : "QR Code inválido." };
  }
}

export const GeradorQrCodeNfce65Oficial = {
  montar(input: { xmlAssinado: string; ambiente: AmbienteNfce65 }): string {
    throw new ErroNfce65(
      "CSC_INVALIDO",
      "O QR Code oficial exige CSC e identificador do mesmo ambiente; use montarQrCodeNfce65.",
    );
  },
};
