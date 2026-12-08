import "server-only";

import { createHash } from "node:crypto";
import forge from "node-forge";
import type {
  CertificateMetadata,
  Pkcs12Inspector,
} from "@/lib/fiscal-secret-preparation";

export class FiscalPkcs12InspectionError extends Error {
  codigo:
    | "arquivo_invalido"
    | "senha_incorreta"
    | "sem_certificado"
    | "sem_chave_privada"
    | "chave_incompativel"
    | "cnpj_ausente"
    | "cnpj_divergente";

  constructor(
    codigo: FiscalPkcs12InspectionError["codigo"],
    message: string,
  ) {
    super(message);
    this.name = "FiscalPkcs12InspectionError";
    this.codigo = codigo;
  }
}

function somenteDigitos(value: string) {
  return value.replace(/\D+/g, "");
}

export function normalizarCnpj(value: string | null | undefined) {
  const digits = somenteDigitos(value ?? "");
  return digits.length === 14 ? digits : "";
}

function extrairCnpjDoTexto(texto: string) {
  const patterns = [
    /CNPJ[:\s]*([0-9./-]{14,18})/i,
    /:\s*(\d{14})\b/,
    /\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/,
  ];
  for (const pattern of patterns) {
    const match = texto.match(pattern);
    if (!match?.[1]) continue;
    const cnpj = normalizarCnpj(match[1]);
    if (cnpj) return cnpj;
  }
  return "";
}

function extrairCnpjIcpBrasil(cert: forge.pki.Certificate) {
  try {
    const extensions = cert.extensions ?? [];
    for (const ext of extensions) {
      if (ext.id !== "2.5.29.17" && ext.name !== "subjectAltName") continue;
      const alt = ext as forge.pki.CertificateField & {
        altNames?: Array<{ type?: number; value?: string; oid?: string }>;
      };
      for (const name of alt.altNames ?? []) {
        const cnpj = normalizarCnpj(String(name.value ?? ""));
        if ((name.oid === "2.16.76.1.3.3" || cnpj) && cnpj) return cnpj;
      }
    }
  } catch {
    // fallback textual
  }
  return "";
}

function titularDe(cert: forge.pki.Certificate) {
  const attrs = cert.subject.attributes ?? [];
  const cn = attrs.find((a) => a.shortName === "CN" || a.name === "commonName")?.value;
  if (typeof cn === "string" && cn.trim()) return cn.trim();
  const field = cert.subject.getField("CN");
  if (field?.value) return String(field.value).trim();
  return cert.subject.toString();
}

function serialHex(cert: forge.pki.Certificate) {
  return (cert.serialNumber || "").toUpperCase();
}

function fingerprintSha256(cert: forge.pki.Certificate) {
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  return createHash("sha256").update(Buffer.from(der, "binary")).digest("hex");
}

function chaveCorresponde(cert: forge.pki.Certificate, key: forge.pki.rsa.PrivateKey) {
  try {
    const publicKey = cert.publicKey as forge.pki.rsa.PublicKey;
    if (!key?.n || !publicKey?.n || !key?.e || !publicKey?.e) return false;
    return key.n.compareTo(publicKey.n) === 0
      && key.e.compareTo(publicKey.e) === 0;
  } catch {
    return false;
  }
}

export function certificadoExpirado(metadata: CertificateMetadata, agora = new Date()) {
  return new Date(metadata.validTo).getTime() < agora.getTime();
}

export function certificadoAindaNaoValido(metadata: CertificateMetadata, agora = new Date()) {
  return new Date(metadata.validFrom).getTime() > agora.getTime();
}

export function criarInspetorPkcs12(): Pkcs12Inspector {
  return {
    async inspect({ certificate, password, expectedCnpj }) {
      if (!password) {
        throw new FiscalPkcs12InspectionError("senha_incorreta", "A senha do certificado é obrigatória.");
      }

      let p12: forge.pkcs12.Pkcs12Pfx;
      try {
        const der = forge.util.createBuffer(Buffer.from(certificate).toString("binary"));
        const asn1 = forge.asn1.fromDer(der);
        p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
      } catch (error) {
        const message = error instanceof Error ? error.message.toLowerCase() : "";
        if (
          message.includes("invalid password")
          || message.includes("mac could not be verified")
          || message.includes("pkcs12 mac")
          || message.includes("unable to decrypt")
        ) {
          throw new FiscalPkcs12InspectionError("senha_incorreta", "A senha do certificado está incorreta.");
        }
        throw new FiscalPkcs12InspectionError("arquivo_invalido", "O arquivo PKCS#12 é inválido ou está corrompido.");
      }

      const certOid = forge.pki.oids.certBag;
      const keyOid = forge.pki.oids.pkcs8ShroudedKeyBag;
      const keyBagOid = forge.pki.oids.keyBag;

      const certificates = (p12.getBags({ bagType: certOid })[certOid] ?? [])
        .map((bag) => bag.cert)
        .filter((cert): cert is forge.pki.Certificate => Boolean(cert));
      if (certificates.length === 0) {
        throw new FiscalPkcs12InspectionError("sem_certificado", "O arquivo não contém certificado utilizável.");
      }

      const privateKeys = [
        ...(p12.getBags({ bagType: keyOid })[keyOid] ?? []),
        ...(p12.getBags({ bagType: keyBagOid })[keyBagOid] ?? []),
      ]
        .map((bag) => bag.key)
        .filter((key): key is forge.pki.rsa.PrivateKey => Boolean(key));
      if (privateKeys.length === 0) {
        throw new FiscalPkcs12InspectionError(
          "sem_chave_privada",
          "O arquivo não contém a chave privada correspondente.",
        );
      }

      let selected: forge.pki.Certificate | null = null;
      for (const cert of certificates) {
        for (const key of privateKeys) {
          if (chaveCorresponde(cert, key)) {
            selected = cert;
            break;
          }
        }
        if (selected) break;
      }
      if (!selected) {
        throw new FiscalPkcs12InspectionError(
          "chave_incompativel",
          "Não foi possível confirmar a correspondência entre certificado e chave privada.",
        );
      }

      const cnpjExtraido = extrairCnpjIcpBrasil(selected)
        || extrairCnpjDoTexto(selected.subject.toString())
        || extrairCnpjDoTexto(titularDe(selected));
      if (!cnpjExtraido) {
        throw new FiscalPkcs12InspectionError(
          "cnpj_ausente",
          "Não foi possível identificar o CNPJ no certificado.",
        );
      }

      const esperado = normalizarCnpj(expectedCnpj);
      if (esperado && esperado !== cnpjExtraido) {
        throw new FiscalPkcs12InspectionError(
          "cnpj_divergente",
          "O CNPJ do certificado não corresponde ao CNPJ da empresa.",
        );
      }

      return {
        subject: titularDe(selected),
        certificateCnpj: cnpjExtraido,
        serialNumber: serialHex(selected),
        validFrom: selected.validity.notBefore.toISOString(),
        validTo: selected.validity.notAfter.toISOString(),
        fingerprintSha256: fingerprintSha256(selected),
      };
    },
  };
}
