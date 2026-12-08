import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type {
  FiscalSecretEnvelope,
  FiscalSecretReadiness,
} from "./fiscal-secret-types.ts";

export type { FiscalSecretEnvelope, FiscalSecretReadiness } from "./fiscal-secret-types.ts";

const MAX_CERTIFICATE_BYTES = 5 * 1024 * 1024;
const ENCRYPTION_KEY_BYTES = 32;

export type CertificateMetadata = {
  subject: string;
  certificateCnpj: string;
  serialNumber: string;
  validFrom: string;
  validTo: string;
  fingerprintSha256: string;
};

export type CertificateStatus =
  | "nao_configurado"
  | "aguardando_validacao"
  | "validado"
  | "expirado"
  | "invalido"
  | "erro_armazenamento"
  | "infraestrutura_indisponivel";

export type FiscalSecretPurpose =
  | "a1-pkcs12"
  | "a1-password"
  | "csc-homologacao-id"
  | "csc-homologacao"
  | "csc-producao-id"
  | "csc-producao";

export type EncryptedCertificateBundle = {
  certificate: FiscalSecretEnvelope;
  password: FiscalSecretEnvelope;
};

export type EncryptedCscBundle = {
  identifier: FiscalSecretEnvelope;
  secret: FiscalSecretEnvelope;
};

export type CertificatePersistMetadata = {
  cadastradoPor?: number | null;
  atualizadoPor?: number | null;
  status?: CertificateStatus;
  motivoStatus?: string | null;
  titular?: string | null;
  cnpjCertificado?: string | null;
  serialNumber?: string | null;
  fingerprintSha256?: string | null;
  validoDesde?: Date | null;
  validoAte?: Date | null;
};

export interface PrivateCertificateStorage {
  save(
    empresaId: number,
    bundle: EncryptedCertificateBundle,
    metadata?: CertificatePersistMetadata,
  ): Promise<void>;
  load(empresaId: number): Promise<EncryptedCertificateBundle | null>;
  remove(empresaId: number): Promise<void>;
}

export interface PrivateFiscalSecretStorage {
  saveCsc(
    empresaId: number,
    ambiente: "homologacao" | "producao",
    bundle: EncryptedCscBundle,
    metadata?: { cadastradoPor: number; atualizadoPor: number },
  ): Promise<void>;
  loadCsc(empresaId: number, ambiente: "homologacao" | "producao"): Promise<EncryptedCscBundle | null>;
  removeCsc(empresaId: number, ambiente: "homologacao" | "producao"): Promise<void>;
}

export interface Pkcs12Inspector {
  inspect(input: {
    certificate: Uint8Array;
    password: string;
    expectedCnpj: string;
  }): Promise<CertificateMetadata>;
}

export interface FiscalSecretService {
  readonly readiness: FiscalSecretReadiness;
  saveCertificate(input: {
    empresaId: number;
    fileName: string;
    certificate: Uint8Array;
    password: string;
    metadata?: CertificatePersistMetadata;
  }): Promise<void>;
  loadCertificate(empresaId: number): Promise<{ certificate: Uint8Array; password: string } | null>;
  saveCsc(input: {
    empresaId: number;
    ambiente: "homologacao" | "producao";
    identifier: string;
    secret: string;
    metadata?: { cadastradoPor: number; atualizadoPor: number };
  }): Promise<void>;
  loadCsc(empresaId: number, ambiente: "homologacao" | "producao"): Promise<{ identifier: string; secret: string } | null>;
}

export class FiscalSecretInfrastructureUnavailableError extends Error {
  constructor() {
    super("Armazenamento protegido de segredos fiscais indisponível.");
    this.name = "FiscalSecretInfrastructureUnavailableError";
  }
}

export class FiscalSecretAuthenticationError extends Error {
  constructor() {
    super("Não foi possível autenticar o material fiscal armazenado.");
    this.name = "FiscalSecretAuthenticationError";
  }
}

export class FiscalSecretEnvelopeInvalidError extends Error {
  constructor() {
    super("Envelope de segredo fiscal inválido.");
    this.name = "FiscalSecretEnvelopeInvalidError";
  }
}

function decodeKey(keyBase64: string) {
  const key = Buffer.from(keyBase64, "base64");
  const canonical = key.toString("base64");
  if (key.length !== ENCRYPTION_KEY_BYTES || canonical !== keyBase64) {
    key.fill(0);
    throw new Error("A chave externa de criptografia fiscal deve conter 32 bytes em Base64.");
  }
  return key;
}

export function encryptFiscalSecret(
  value: Uint8Array,
  keyBase64: string,
  associatedData: string,
): FiscalSecretEnvelope {
  const key = decodeKey(keyBase64);
  const iv = randomBytes(12);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(associatedData, "utf8"));
    const ciphertext = Buffer.concat([cipher.update(value), cipher.final()]);
    return {
      version: 1,
      algorithm: "AES-256-GCM",
      iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64"),
    };
  } finally {
    key.fill(0);
  }
}

export function decryptFiscalSecret(
  envelope: FiscalSecretEnvelope,
  keyBase64: string,
  associatedData: string,
): Uint8Array {
  if (
    envelope.version !== 1
    || envelope.algorithm !== "AES-256-GCM"
    || !envelope.iv
    || !envelope.tag
    || typeof envelope.ciphertext !== "string"
  ) {
    throw new FiscalSecretEnvelopeInvalidError();
  }
  const key = decodeKey(keyBase64);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
    decipher.setAAD(Buffer.from(associatedData, "utf8"));
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, "base64")),
      decipher.final(),
    ]);
  } catch (error) {
    if (error instanceof FiscalSecretEnvelopeInvalidError) throw error;
    throw new FiscalSecretAuthenticationError();
  } finally {
    key.fill(0);
  }
}

export function validarArquivoA1(fileName: string, size: number) {
  const extension = fileName.toLowerCase().split(".").at(-1);
  if (extension !== "pfx" && extension !== "p12") {
    return { ok: false as const, erro: "O arquivo deve usar a extensão .pfx ou .p12." };
  }
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_CERTIFICATE_BYTES) {
    return { ok: false as const, erro: "O arquivo deve ter entre 1 byte e 5 MB." };
  }
  return { ok: true as const };
}

function temControle(text: string) {
  return /[\u0000-\u001f\u007f]/u.test(text);
}

export function validarIdentificadorCsc(value: string) {
  if (!value || value.trim() === "" || value.length > 128 || temControle(value)) {
    return { ok: false as const, erro: "O identificador CSC possui formato inválido." };
  }
  return { ok: true as const };
}

export function validarSegredoCsc(value: string) {
  if (!value || value.trim() === "" || value.length > 4096 || temControle(value)) {
    return { ok: false as const, erro: "O segredo CSC possui formato inválido." };
  }
  return { ok: true as const };
}

function indisponivel(
  reason: Extract<FiscalSecretReadiness, { status: "indisponivel" }>["reason"],
): FiscalSecretService {
  const readiness: FiscalSecretReadiness = { status: "indisponivel", reason };
  return {
    readiness,
    async saveCertificate() {
      throw new FiscalSecretInfrastructureUnavailableError();
    },
    async loadCertificate() {
      throw new FiscalSecretInfrastructureUnavailableError();
    },
    async saveCsc() {
      throw new FiscalSecretInfrastructureUnavailableError();
    },
    async loadCsc() {
      throw new FiscalSecretInfrastructureUnavailableError();
    },
  };
}

function contexto(empresaId: number, purpose: FiscalSecretPurpose) {
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) {
    throw new Error("Empresa inválida para armazenamento fiscal.");
  }
  return `cds-fiscal-v1:${empresaId}:${purpose}`;
}

export function criarServicoSegredosFiscais(input: {
  encryptionKey?: string;
  certificateStorage?: PrivateCertificateStorage;
  secretStorage?: PrivateFiscalSecretStorage;
} = {}): FiscalSecretService {
  if (!input.encryptionKey) return indisponivel("chave_externa_ausente");
  try {
    const key = decodeKey(input.encryptionKey);
    key.fill(0);
  } catch {
    return indisponivel("chave_externa_invalida");
  }
  if (!input.secretStorage && !input.certificateStorage) {
    return indisponivel("armazenamento_privado_indisponivel");
  }

  const { encryptionKey, certificateStorage, secretStorage } = input;
  const readiness: FiscalSecretReadiness = { status: "preparado", reason: null };
  return {
    readiness,
    async saveCertificate({ empresaId, fileName, certificate, password, metadata }) {
      if (!certificateStorage) throw new FiscalSecretInfrastructureUnavailableError();
      const file = validarArquivoA1(fileName, certificate.byteLength);
      if (!file.ok) throw new Error(file.erro);
      if (!password) throw new Error("A senha do certificado é obrigatória para validação.");
      const bundle: EncryptedCertificateBundle = {
        certificate: encryptFiscalSecret(certificate, encryptionKey, contexto(empresaId, "a1-pkcs12")),
        password: encryptFiscalSecret(Buffer.from(password, "utf8"), encryptionKey, contexto(empresaId, "a1-password")),
      };
      await certificateStorage.save(empresaId, bundle, metadata);
    },
    async loadCertificate(empresaId) {
      if (!certificateStorage) throw new FiscalSecretInfrastructureUnavailableError();
      const bundle = await certificateStorage.load(empresaId);
      if (!bundle) return null;
      return {
        certificate: decryptFiscalSecret(bundle.certificate, encryptionKey, contexto(empresaId, "a1-pkcs12")),
        password: Buffer.from(decryptFiscalSecret(bundle.password, encryptionKey, contexto(empresaId, "a1-password"))).toString("utf8"),
      };
    },
    async saveCsc({ empresaId, ambiente, identifier, secret, metadata }) {
      if (!secretStorage) throw new FiscalSecretInfrastructureUnavailableError();
      const identifierValidation = validarIdentificadorCsc(identifier);
      if (!identifierValidation.ok) throw new Error(identifierValidation.erro);
      const secretValidation = validarSegredoCsc(secret);
      if (!secretValidation.ok) throw new Error(secretValidation.erro);
      const idPurpose = ambiente === "homologacao" ? "csc-homologacao-id" : "csc-producao-id";
      const secretPurpose = ambiente === "homologacao" ? "csc-homologacao" : "csc-producao";
      await secretStorage.saveCsc(empresaId, ambiente, {
        identifier: encryptFiscalSecret(Buffer.from(identifier, "utf8"), encryptionKey, contexto(empresaId, idPurpose)),
        secret: encryptFiscalSecret(Buffer.from(secret, "utf8"), encryptionKey, contexto(empresaId, secretPurpose)),
      }, metadata);
    },
    async loadCsc(empresaId, ambiente) {
      if (!secretStorage) throw new FiscalSecretInfrastructureUnavailableError();
      const bundle = await secretStorage.loadCsc(empresaId, ambiente);
      if (!bundle) return null;
      const idPurpose = ambiente === "homologacao" ? "csc-homologacao-id" : "csc-producao-id";
      const secretPurpose = ambiente === "homologacao" ? "csc-homologacao" : "csc-producao";
      return {
        identifier: Buffer.from(decryptFiscalSecret(bundle.identifier, encryptionKey, contexto(empresaId, idPurpose))).toString("utf8"),
        secret: Buffer.from(decryptFiscalSecret(bundle.secret, encryptionKey, contexto(empresaId, secretPurpose))).toString("utf8"),
      };
    },
  };
}

