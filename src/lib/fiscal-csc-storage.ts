import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { fiscalCsc, type FiscalCscEnvironment, type FiscalSecretEnvelopeDb } from "@/db/schema";
import type {
  EncryptedCscBundle,
  PrivateFiscalSecretStorage,
} from "@/lib/fiscal-secret-preparation";

export class PostgresFiscalCscStorage implements PrivateFiscalSecretStorage {
  async saveCsc(
    empresaId: number,
    ambiente: FiscalCscEnvironment,
    bundle: EncryptedCscBundle,
    metadata?: { cadastradoPor: number; atualizadoPor: number },
  ): Promise<void> {
    if (!Number.isSafeInteger(empresaId) || empresaId <= 0) {
      throw new Error("Empresa inválida para armazenamento CSC.");
    }
    await db
      .insert(fiscalCsc)
      .values({
        empresaId,
        ambiente,
        identifierEnvelope: bundle.identifier as FiscalSecretEnvelopeDb,
        secretEnvelope: bundle.secret as FiscalSecretEnvelopeDb,
        status: "pendente_validacao",
        motivoStatus: "CSC cadastrado; aguarda validação efetiva da configuração.",
        cadastradoPor: metadata?.cadastradoPor ?? null,
        atualizadoPor: metadata?.atualizadoPor ?? null,
      })
      .onConflictDoUpdate({
        target: [fiscalCsc.empresaId, fiscalCsc.ambiente],
        set: {
          identifierEnvelope: bundle.identifier as FiscalSecretEnvelopeDb,
          secretEnvelope: bundle.secret as FiscalSecretEnvelopeDb,
          status: "pendente_validacao",
          motivoStatus: "CSC substituído; aguarda validação efetiva da configuração.",
          atualizadoEm: new Date(),
          cadastradoPor: metadata?.cadastradoPor ?? undefined,
          atualizadoPor: metadata?.atualizadoPor ?? undefined,
        },
      });
  }

  async loadCsc(
    empresaId: number,
    ambiente: FiscalCscEnvironment,
  ): Promise<EncryptedCscBundle | null> {
    if (!Number.isSafeInteger(empresaId) || empresaId <= 0) {
      throw new Error("Empresa inválida para consulta CSC.");
    }
    const [row] = await db
      .select({
        identifierEnvelope: fiscalCsc.identifierEnvelope,
        secretEnvelope: fiscalCsc.secretEnvelope,
      })
      .from(fiscalCsc)
      .where(and(
        eq(fiscalCsc.empresaId, empresaId),
        eq(fiscalCsc.ambiente, ambiente),
      ))
      .limit(1);
    if (!row) return null;
    return {
      identifier: row.identifierEnvelope,
      secret: row.secretEnvelope,
    };
  }

  async removeCsc(
    empresaId: number,
    ambiente: FiscalCscEnvironment,
  ): Promise<void> {
    await db
      .delete(fiscalCsc)
      .where(and(
        eq(fiscalCsc.empresaId, empresaId),
        eq(fiscalCsc.ambiente, ambiente),
      ));
  }
}
