import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas, fiscalCertificado, type FiscalCertificadoStatus } from "@/db/schema";
import { PostgresFiscalCertificateStorage } from "@/lib/fiscal-certificate-storage";
import { PostgresFiscalCscStorage } from "@/lib/fiscal-csc-storage";
import {
  certificadoAindaNaoValido,
  certificadoExpirado,
  criarInspetorPkcs12,
  FiscalPkcs12InspectionError,
  normalizarCnpj,
} from "@/lib/fiscal-pkcs12-inspector";
import {
  criarServicoSegredosFiscais,
  FiscalSecretAuthenticationError,
  FiscalSecretEnvelopeInvalidError,
  FiscalSecretInfrastructureUnavailableError,
  type CertificateMetadata,
  type FiscalSecretService,
} from "@/lib/fiscal-secret-preparation";
import type { CertificadoPublicStatus } from "@/lib/fiscal-secret-types";

export type { CertificadoPublicStatus } from "@/lib/fiscal-secret-types";

const MOTIVO_AGUARDANDO = "Certificado recebido e inspecionado; aguarda validação efetiva.";
const MOTIVO_VALIDADO = "Certificado validado criptograficamente no servidor; nenhuma transmissão fiscal foi realizada.";
const MOTIVO_EXPIRADO = "O certificado está expirado.";
const MOTIVO_AINDA_NAO = "O certificado ainda não está válido na data atual.";
const MOTIVO_INFRA = "Configuração criptográfica indisponível no servidor.";
const MOTIVO_AUTH = "Não foi possível autenticar o material do certificado armazenado.";
const MOTIVO_ERRO = "Falha operacional no armazenamento protegido do certificado.";

function storageCert() {
  return new PostgresFiscalCertificateStorage();
}

function storageCsc() {
  return new PostgresFiscalCscStorage();
}

export function criarServicoCertificadoFiscal(): FiscalSecretService {
  return criarServicoSegredosFiscais({
    encryptionKey: process.env.CDS_FISCAL_ENCRYPTION_KEY,
    certificateStorage: storageCert(),
    secretStorage: storageCsc(),
  });
}

function mascararCnpj(cnpj: string | null | undefined) {
  const digits = normalizarCnpj(cnpj);
  if (!digits) return null;
  return `${digits.slice(0, 2)}.***.***/****-${digits.slice(12)}`;
}

async function cnpjEmpresa(empresaId: number) {
  const [row] = await db
    .select({ cnpj: empresas.cnpj })
    .from(empresas)
    .where(eq(empresas.id, empresaId))
    .limit(1);
  return row?.cnpj ?? "";
}

function classificarAposInspecao(meta: CertificateMetadata): {
  status: FiscalCertificadoStatus;
  motivo: string;
} {
  if (certificadoAindaNaoValido(meta)) {
    return { status: "invalido", motivo: MOTIVO_AINDA_NAO };
  }
  if (certificadoExpirado(meta)) {
    return { status: "expirado", motivo: MOTIVO_EXPIRADO };
  }
  return { status: "aguardando_validacao", motivo: MOTIVO_AGUARDANDO };
}

export async function consultarStatusCertificado(empresaId: number): Promise<CertificadoPublicStatus> {
  const [row] = await db
    .select({
      status: fiscalCertificado.status,
      motivoStatus: fiscalCertificado.motivoStatus,
      titular: fiscalCertificado.titular,
      cnpjCertificado: fiscalCertificado.cnpjCertificado,
      validoDesde: fiscalCertificado.validoDesde,
      validoAte: fiscalCertificado.validoAte,
      atualizadoEm: fiscalCertificado.atualizadoEm,
    })
    .from(fiscalCertificado)
    .where(eq(fiscalCertificado.empresaId, empresaId))
    .limit(1);

  if (!row) {
    return {
      configurado: false,
      status: "nao_configurado",
      motivo: "Nenhum certificado A1 configurado.",
      titular: null,
      cnpjMascarado: null,
      validoDesde: null,
      validoAte: null,
      atualizadoEm: null,
    };
  }

  const service = criarServicoCertificadoFiscal();
  if (service.readiness.status !== "preparado") {
    return {
      configurado: true,
      status: "infraestrutura_indisponivel",
      motivo: MOTIVO_INFRA,
      titular: row.titular,
      cnpjMascarado: mascararCnpj(row.cnpjCertificado),
      validoDesde: row.validoDesde?.toISOString() ?? null,
      validoAte: row.validoAte?.toISOString() ?? null,
      atualizadoEm: row.atualizadoEm.toISOString(),
    };
  }

  try {
    const loaded = await service.loadCertificate(empresaId);
    if (!loaded) {
      await db
        .update(fiscalCertificado)
        .set({
          status: "erro_armazenamento",
          motivoStatus: MOTIVO_ERRO,
          atualizadoEm: new Date(),
        })
        .where(eq(fiscalCertificado.empresaId, empresaId));
      return {
        configurado: true,
        status: "erro_armazenamento",
        motivo: MOTIVO_ERRO,
        titular: null,
        cnpjMascarado: null,
        validoDesde: null,
        validoAte: null,
        atualizadoEm: new Date().toISOString(),
      };
    }
  } catch (error) {
    const motivo = error instanceof FiscalSecretEnvelopeInvalidError || error instanceof FiscalSecretAuthenticationError
      ? MOTIVO_AUTH
      : MOTIVO_ERRO;
    await db
      .update(fiscalCertificado)
      .set({
        status: "erro_armazenamento",
        motivoStatus: motivo,
        atualizadoEm: new Date(),
      })
      .where(eq(fiscalCertificado.empresaId, empresaId));
    return {
      configurado: true,
      status: "erro_armazenamento",
      motivo,
      titular: row.titular,
      cnpjMascarado: mascararCnpj(row.cnpjCertificado),
      validoDesde: row.validoDesde?.toISOString() ?? null,
      validoAte: row.validoAte?.toISOString() ?? null,
      atualizadoEm: new Date().toISOString(),
    };
  }

  return {
    configurado: true,
    status: row.status,
    motivo: row.motivoStatus,
    titular: row.titular,
    cnpjMascarado: mascararCnpj(row.cnpjCertificado),
    validoDesde: row.validoDesde?.toISOString() ?? null,
    validoAte: row.validoAte?.toISOString() ?? null,
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}

export async function salvarCertificadoA1(input: {
  empresaId: number;
  usuarioId: number;
  fileName: string;
  certificate: Uint8Array;
  password: string;
  substituicao: boolean;
}) {
  const service = criarServicoCertificadoFiscal();
  if (service.readiness.status !== "preparado") {
    throw new FiscalSecretInfrastructureUnavailableError();
  }

  const inspector = criarInspetorPkcs12();
  const expectedCnpj = await cnpjEmpresa(input.empresaId);

  let metadata: CertificateMetadata;
  try {
    metadata = await inspector.inspect({
      certificate: input.certificate,
      password: input.password,
      expectedCnpj,
    });
  } catch (error) {
    // Falha de validação NÃO altera o certificado anterior.
    if (error instanceof FiscalPkcs12InspectionError) throw new Error(error.message);
    throw new Error("Não foi possível validar o certificado A1.");
  }

  const classificacao = classificarAposInspecao(metadata);
  // Upload bem-sucedido permanece em aguardando_validacao quando datas estão ok.
  const statusGravacao: FiscalCertificadoStatus = classificacao.status === "aguardando_validacao"
    ? "aguardando_validacao"
    : classificacao.status;
  const motivoGravacao = statusGravacao === "aguardando_validacao"
    ? (input.substituicao
      ? "Certificado substituído; aguarda validação efetiva da configuração."
      : MOTIVO_AGUARDANDO)
    : classificacao.motivo;

  await service.saveCertificate({
    empresaId: input.empresaId,
    fileName: input.fileName,
    certificate: input.certificate,
    password: input.password,
    metadata: {
      cadastradoPor: input.usuarioId,
      atualizadoPor: input.usuarioId,
      status: statusGravacao,
      motivoStatus: motivoGravacao,
      titular: metadata.subject,
      cnpjCertificado: metadata.certificateCnpj,
      serialNumber: metadata.serialNumber,
      fingerprintSha256: metadata.fingerprintSha256,
      validoDesde: new Date(metadata.validFrom),
      validoAte: new Date(metadata.validTo),
    },
  });
}

export async function validarCertificadoA1(empresaId: number, usuarioId: number) {
  const service = criarServicoCertificadoFiscal();
  if (service.readiness.status !== "preparado") {
    throw new FiscalSecretInfrastructureUnavailableError();
  }

  const loaded = await service.loadCertificate(empresaId);
  if (!loaded) {
    throw new Error("Nenhum certificado A1 está cadastrado.");
  }

  const inspector = criarInspetorPkcs12();
  const expectedCnpj = await cnpjEmpresa(empresaId);

  let metadata: CertificateMetadata;
  try {
    metadata = await inspector.inspect({
      certificate: loaded.certificate,
      password: loaded.password,
      expectedCnpj,
    });
  } catch (error) {
    const motivo = error instanceof FiscalPkcs12InspectionError
      ? error.message
      : "O certificado armazenado é inválido.";
    await db
      .update(fiscalCertificado)
      .set({
        status: "invalido",
        motivoStatus: motivo,
        atualizadoPor: usuarioId,
        atualizadoEm: new Date(),
      })
      .where(eq(fiscalCertificado.empresaId, empresaId));
    throw new Error(motivo);
  }

  let status: FiscalCertificadoStatus = "validado";
  let motivo = MOTIVO_VALIDADO;
  if (certificadoAindaNaoValido(metadata)) {
    status = "invalido";
    motivo = MOTIVO_AINDA_NAO;
  } else if (certificadoExpirado(metadata)) {
    status = "expirado";
    motivo = MOTIVO_EXPIRADO;
  }

  await db
    .update(fiscalCertificado)
    .set({
      status,
      motivoStatus: motivo,
      titular: metadata.subject,
      cnpjCertificado: metadata.certificateCnpj,
      serialNumber: metadata.serialNumber,
      fingerprintSha256: metadata.fingerprintSha256,
      validoDesde: new Date(metadata.validFrom),
      validoAte: new Date(metadata.validTo),
      atualizadoPor: usuarioId,
      atualizadoEm: new Date(),
    })
    .where(eq(fiscalCertificado.empresaId, empresaId));

  if (status !== "validado") {
    throw new Error(motivo);
  }
}
