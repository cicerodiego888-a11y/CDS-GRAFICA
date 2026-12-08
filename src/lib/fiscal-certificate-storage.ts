import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  fiscalCertificado,
  type FiscalCertificadoStatus,
  type FiscalSecretEnvelopeDb,
} from "@/db/schema";
import type {
  EncryptedCertificateBundle,
  PrivateCertificateStorage,
} from "@/lib/fiscal-secret-preparation";

export type CertificateStorageMetadata = {
  cadastradoPor?: number | null;
  atualizadoPor?: number | null;
  status?: FiscalCertificadoStatus;
  motivoStatus?: string | null;
  titular?: string | null;
  cnpjCertificado?: string | null;
  serialNumber?: string | null;
  fingerprintSha256?: string | null;
  validoDesde?: Date | null;
  validoAte?: Date | null;
};

export class PostgresFiscalCertificateStorage implements PrivateCertificateStorage {
  async save(
    empresaId: number,
    bundle: EncryptedCertificateBundle,
    metadata?: CertificateStorageMetadata,
  ): Promise<void> {
    if (!Number.isSafeInteger(empresaId) || empresaId <= 0) {
      throw new Error("Empresa inválida para armazenamento do certificado A1.");
    }
    const status = metadata?.status ?? "aguardando_validacao";
    const motivo = metadata?.motivoStatus
      ?? "Certificado recebido; aguarda validação efetiva da configuração.";
    await db
      .insert(fiscalCertificado)
      .values({
        empresaId,
        certificateEnvelope: bundle.certificate as FiscalSecretEnvelopeDb,
        passwordEnvelope: bundle.password as FiscalSecretEnvelopeDb,
        status,
        motivoStatus: motivo,
        titular: metadata?.titular ?? null,
        cnpjCertificado: metadata?.cnpjCertificado ?? null,
        serialNumber: metadata?.serialNumber ?? null,
        fingerprintSha256: metadata?.fingerprintSha256 ?? null,
        validoDesde: metadata?.validoDesde ?? null,
        validoAte: metadata?.validoAte ?? null,
        cadastradoPor: metadata?.cadastradoPor ?? null,
        atualizadoPor: metadata?.atualizadoPor ?? null,
      })
      .onConflictDoUpdate({
        target: [fiscalCertificado.empresaId],
        set: {
          certificateEnvelope: bundle.certificate as FiscalSecretEnvelopeDb,
          passwordEnvelope: bundle.password as FiscalSecretEnvelopeDb,
          status,
          motivoStatus: motivo,
          titular: metadata?.titular ?? null,
          cnpjCertificado: metadata?.cnpjCertificado ?? null,
          serialNumber: metadata?.serialNumber ?? null,
          fingerprintSha256: metadata?.fingerprintSha256 ?? null,
          validoDesde: metadata?.validoDesde ?? null,
          validoAte: metadata?.validoAte ?? null,
          atualizadoEm: new Date(),
          cadastradoPor: metadata?.cadastradoPor ?? undefined,
          atualizadoPor: metadata?.atualizadoPor ?? undefined,
        },
      });
  }

  async load(empresaId: number): Promise<EncryptedCertificateBundle | null> {
    if (!Number.isSafeInteger(empresaId) || empresaId <= 0) {
      throw new Error("Empresa inválida para consulta do certificado A1.");
    }
    const [row] = await db
      .select({
        certificateEnvelope: fiscalCertificado.certificateEnvelope,
        passwordEnvelope: fiscalCertificado.passwordEnvelope,
      })
      .from(fiscalCertificado)
      .where(eq(fiscalCertificado.empresaId, empresaId))
      .limit(1);
    if (!row) return null;
    return {
      certificate: row.certificateEnvelope,
      password: row.passwordEnvelope,
    };
  }

  async remove(empresaId: number): Promise<void> {
    await db.delete(fiscalCertificado).where(eq(fiscalCertificado.empresaId, empresaId));
  }
}
