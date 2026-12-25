/**
 * CG-NFCE65-OFICIAL Etapa C — assinatura XMLDSig da NFC-e com A1.
 * Não registra endpoint, não transmite e não expõe senha nem chave privada.
 */

import { createHash, createSign, createVerify } from "node:crypto";
import forge from "node-forge";
import { canonicalizarNoC14n, canonicalizarXmlC14n, extrairElementoXml, localizarNo, parseXmlC14n } from "./c14n.ts";
import { ErroNfce65 } from "./erros.ts";

export const ALGORITMO_C14N_NFCE65 = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
export const ALGORITMO_ASSINATURA_NFCE65 = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
export const ALGORITMO_DIGEST_NFCE65 = "http://www.w3.org/2000/09/xmldsig#sha1";
export const TRANSFORM_ENVELOPED_NFCE65 = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const NS_DS = "http://www.w3.org/2000/09/xmldsig#";

export type MaterialA1Nfce65 = {
  pkcs12: Uint8Array;
  senha: string;
  cnpjEmitente: string;
};

type A1Aberto = {
  certificadoPem: string;
  certificadoBase64: string;
  chavePrivadaPem: string;
  cnpj: string;
  validoDe: Date;
  validoAte: Date;
};

function soDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

function cnpjNormalizado(valor: string): string {
  const digits = soDigitos(valor);
  return digits.length === 14 ? digits : "";
}

function extrairCnpjDoTexto(texto: string): string {
  const patterns = [
    /CNPJ[:\s]*([0-9./-]{14,18})/i,
    /:\s*(\d{14})\b/,
    /\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/,
  ];
  for (const pattern of patterns) {
    const match = texto.match(pattern);
    if (!match?.[1]) continue;
    const cnpj = cnpjNormalizado(match[1]);
    if (cnpj) return cnpj;
  }
  return "";
}

function extrairCnpjIcpBrasil(cert: forge.pki.Certificate): string {
  try {
    const extensions = cert.extensions ?? [];
    for (const ext of extensions) {
      if (ext.id !== "2.5.29.17" && ext.name !== "subjectAltName") continue;
      const alt = ext as forge.pki.CertificateField & {
        altNames?: Array<{ type?: number; value?: string; oid?: string }>;
      };
      for (const name of alt.altNames ?? []) {
        const cnpj = cnpjNormalizado(String(name.value ?? ""));
        if ((name.oid === "2.16.76.1.3.3" || cnpj) && cnpj) return cnpj;
      }
    }
  } catch {
    // fallback textual
  }
  return "";
}

function cnpjDoCertificado(cert: forge.pki.Certificate): string {
  const san = extrairCnpjIcpBrasil(cert);
  if (san) return san;
  const texto = `${cert.subject.attributes.map((a) => String(a.value ?? "")).join(" ")} ${cert.subject.toString()}`;
  const textual = extrairCnpjDoTexto(texto);
  if (textual) return textual;
  return texto.match(/(\d{14})/)?.[1] ?? "";
}

function chaveCompativel(cert: forge.pki.Certificate, key: forge.pki.rsa.PrivateKey): boolean {
  const pub = cert.publicKey as forge.pki.rsa.PublicKey;
  return Boolean(key?.n && pub?.n && key.n.compareTo(pub.n) === 0 && key.e.compareTo(pub.e) === 0);
}

export function abrirA1Nfce65(material: MaterialA1Nfce65, agora = new Date()): A1Aberto {
  if (!material.senha) {
    throw new ErroNfce65("CERTIFICADO_INVALIDO", "A senha do certificado A1 é obrigatória.");
  }
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const der = forge.util.createBuffer(Buffer.from(material.pkcs12).toString("binary"));
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), false, material.senha);
  } catch {
    throw new ErroNfce65("CERTIFICADO_INVALIDO", "O certificado A1 é inválido ou a senha não confere.");
  }

  const certificados = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
    .map((bag) => bag.cert)
    .filter((cert): cert is forge.pki.Certificate => Boolean(cert));
  const chaves = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ]
    .map((bag) => bag.key)
    .filter((key): key is forge.pki.rsa.PrivateKey => Boolean(key));

  if (certificados.length === 0) {
    throw new ErroNfce65("CERTIFICADO_INVALIDO", "O arquivo A1 não contém certificado utilizável.");
  }
  if (chaves.length === 0) {
    throw new ErroNfce65("CERTIFICADO_SEM_CHAVE", "O arquivo A1 não contém chave privada.");
  }

  let selecionado: { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey } | null = null;
  for (const cert of certificados) {
    for (const key of chaves) {
      if (chaveCompativel(cert, key)) {
        selecionado = { cert, key };
        break;
      }
    }
    if (selecionado) break;
  }
  if (!selecionado) {
    throw new ErroNfce65("CERTIFICADO_INCOMPATIVEL", "O certificado A1 não corresponde à chave privada.");
  }
  if (selecionado.cert.validity.notAfter.getTime() < agora.getTime()) {
    throw new ErroNfce65("CERTIFICADO_EXPIRADO", "O certificado A1 está expirado.");
  }
  if (selecionado.cert.validity.notBefore.getTime() > agora.getTime()) {
    throw new ErroNfce65("CERTIFICADO_INVALIDO", "O certificado A1 ainda não está válido.");
  }

  const cnpj = cnpjDoCertificado(selecionado.cert);
  const esperado = soDigitos(material.cnpjEmitente);
  if (!cnpj || !esperado || cnpj !== esperado) {
    throw new ErroNfce65("CERTIFICADO_INCOMPATIVEL", "O CNPJ do certificado A1 não corresponde ao emitente.");
  }

  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(selecionado.cert)).getBytes();
  return {
    certificadoPem: forge.pki.certificateToPem(selecionado.cert),
    certificadoBase64: Buffer.from(der, "binary").toString("base64"),
    chavePrivadaPem: forge.pki.privateKeyToPem(selecionado.key),
    cnpj,
    validoDe: selecionado.cert.validity.notBefore,
    validoAte: selecionado.cert.validity.notAfter,
  };
}

function digestInfNfe(xml: string): { id: string; digest: string; c14n: string } {
  const inf = extrairElementoXml(xml, "infNFe");
  const no = parseXmlC14n(inf);
  const id = no.atributos.find((attr) => attr.nome === "Id")?.valor;
  if (!id || !/^NFe[0-9]{6}[0-9A-Z]{12}[0-9]{26}$/.test(id)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "infNFe sem Id válido para assinatura.");
  }
  const nfe = parseXmlC14n(xml.replace(/<Signature[\s\S]*<\/Signature>/, ""));
  const xmlns = nfe.atributos.find((attr) => attr.nome === "xmlns")?.valor
    ?? "http://www.portalfiscal.inf.br/nfe";
  const noComNs = {
    ...no,
    atributos: [{ nome: "xmlns", valor: xmlns }, ...no.atributos.filter((attr) => attr.nome !== "xmlns")],
  };
  const c14n = canonicalizarNoC14n(noComNs);
  const digest = createHash("sha1").update(c14n, "utf8").digest("base64");
  return { id, digest, c14n };
}

function montarSignedInfo(id: string, digest: string): string {
  return `<SignedInfo xmlns="${NS_DS}">`
    + `<CanonicalizationMethod Algorithm="${ALGORITMO_C14N_NFCE65}"/>`
    + `<SignatureMethod Algorithm="${ALGORITMO_ASSINATURA_NFCE65}"/>`
    + `<Reference URI="#${id}">`
    + `<Transforms>`
    + `<Transform Algorithm="${TRANSFORM_ENVELOPED_NFCE65}"/>`
    + `<Transform Algorithm="${ALGORITMO_C14N_NFCE65}"/>`
    + `</Transforms>`
    + `<DigestMethod Algorithm="${ALGORITMO_DIGEST_NFCE65}"/>`
    + `<DigestValue>${digest}</DigestValue>`
    + `</Reference>`
    + `</SignedInfo>`;
}

export function assinarXmlNfce65(xml: string, material: MaterialA1Nfce65): string {
  if (/<tpAmb>1<\/tpAmb>/.test(xml)) {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "A Etapa C não assina NFC-e de produção.");
  }
  if (!/<tpAmb>2<\/tpAmb>/.test(xml) || !/<mod>65<\/mod>/.test(xml)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "A assinatura exige NFC-e modelo 65 em homologação.");
  }
  if (/<Signature[\s>]/.test(xml)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "O XML já contém assinatura.");
  }
  const a1 = abrirA1Nfce65(material);
  const { id, digest } = digestInfNfe(xml);
  const signedInfo = montarSignedInfo(id, digest);
  const c14nSignedInfo = canonicalizarXmlC14n(signedInfo);
  const assinador = createSign("RSA-SHA1");
  assinador.update(c14nSignedInfo, "utf8");
  const signatureValue = assinador.sign(a1.chavePrivadaPem, "base64");
  const signature = `<Signature xmlns="${NS_DS}">`
    + signedInfo.replace(` xmlns="${NS_DS}"`, "")
    + `<SignatureValue>${signatureValue}</SignatureValue>`
    + `<KeyInfo><X509Data><X509Certificate>${a1.certificadoBase64}</X509Certificate></X509Data></KeyInfo>`
    + `</Signature>`;
  if (!xml.includes("</NFe>")) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "XML sem elemento NFe para receber a assinatura.");
  }
  return xml.replace("</NFe>", `${signature}</NFe>`);
}

export function verificarAssinaturaNfce65(xml: string): { ok: true; digest: string } | { ok: false; motivo: string } {
  try {
    const raiz = parseXmlC14n(xml);
    const signature = localizarNo(raiz, "Signature");
    const signedInfo = signature ? localizarNo(signature, "SignedInfo") : null;
    const digestValue = signature ? localizarNo(signature, "DigestValue") : null;
    const signatureValue = signature ? localizarNo(signature, "SignatureValue") : null;
    const certificado = signature ? localizarNo(signature, "X509Certificate") : null;
    if (!signature || !signedInfo || !digestValue || !signatureValue || !certificado) {
      return { ok: false, motivo: "Assinatura incompleta." };
    }
    const { digest } = digestInfNfe(xml);
    const digestInformado = digestValue.filhos.filter((f) => typeof f === "string").join("").trim();
    if (digestInformado !== digest) {
      return { ok: false, motivo: "DigestValue divergente do infNFe canonicalizado." };
    }
    const signedInfoApex = {
      ...signedInfo,
      atributos: [{ nome: "xmlns", valor: NS_DS }, ...signedInfo.atributos.filter((attr) => attr.nome !== "xmlns")],
    };
    const c14nSignedInfo = canonicalizarNoC14n(signedInfoApex);
    const certDer = Buffer.from(certificado.filhos.filter((f) => typeof f === "string").join("").replace(/\s+/g, ""), "base64");
    const certPem = forge.pki.certificateToPem(forge.pki.certificateFromAsn1(forge.asn1.fromDer(certDer.toString("binary"))));
    const verificador = createVerify("RSA-SHA1");
    verificador.update(c14nSignedInfo, "utf8");
    const ok = verificador.verify(
      certPem,
      signatureValue.filhos.filter((f) => typeof f === "string").join("").trim(),
      "base64",
    );
    return ok ? { ok: true, digest } : { ok: false, motivo: "SignatureValue inválido." };
  } catch (error) {
    return { ok: false, motivo: error instanceof Error ? error.message : "Falha na verificação da assinatura." };
  }
}

export const AssinadorA1Nfce65Oficial = {
  async assinar(xml: string, material: MaterialA1Nfce65): Promise<string> {
    return assinarXmlNfce65(xml, material);
  },
};
