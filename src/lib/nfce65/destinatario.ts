/**
 * Destinatário da NFC-e modelo 65.
 * Origem: CDS Sistemas `xmlBuilder.js` → `montarDestinatarioNFCe`.
 * Sem CPF/CNPJ o grupo `dest` é omitido. Documento informado e inválido bloqueia.
 */

import type { DestinatarioXmlNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

function somenteDigitos(valor: string | null | undefined): string {
  return String(valor ?? "").replace(/\D/g, "");
}

export function destinatarioNfce65DeDocumento(
  documento: string | null | undefined,
  nome: string | null | undefined = null,
): DestinatarioXmlNfce65 | null {
  const doc = somenteDigitos(documento);
  if (!doc) return null;
  if (doc.length !== 11 && doc.length !== 14) {
    throw new ErroNfce65(
      "XML_DADOS_INCOMPLETOS",
      "Documento do destinatário inválido. A NFC-e não omite identificação quando o documento foi informado.",
    );
  }
  return {
    documento: doc,
    nome: nome?.trim() ? nome.trim() : null,
    indIEDest: "9",
  };
}

export function montarXmlDestinatarioNfce65(
  destinatario: DestinatarioXmlNfce65 | null | undefined,
  ambiente: "homologacao" | "producao",
  xmlEscape: (valor: string) => string,
): string {
  if (!destinatario) return "";
  const resolvido = destinatarioNfce65DeDocumento(destinatario.documento, destinatario.nome);
  if (!resolvido?.documento) {
    throw new ErroNfce65(
      "XML_DADOS_INCOMPLETOS",
      "Destinatário informado sem CPF/CNPJ. A NFC-e não inventa documento.",
    );
  }
  const ident = resolvido.documento.length === 11
    ? `<CPF>${resolvido.documento}</CPF>`
    : `<CNPJ>${resolvido.documento}</CNPJ>`;
  const nomeHomologacao = "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";
  const nome = ambiente === "homologacao" ? nomeHomologacao : (resolvido.nome ?? "");
  const xNome = nome.length >= 2 ? `<xNome>${xmlEscape(nome)}</xNome>` : "";
  return `<dest>${ident}${xNome}<indIEDest>${resolvido.indIEDest}</indIEDest></dest>`;
}
