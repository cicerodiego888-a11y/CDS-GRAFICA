import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { fiscalCsc, type FiscalCscEnvironment } from "@/db/schema";
import { PostgresFiscalCertificateStorage } from "@/lib/fiscal-certificate-storage";
import { PostgresFiscalCscStorage } from "@/lib/fiscal-csc-storage";
import {
  MOTIVO_CSC_AUSENTE,
  MOTIVO_CSC_AUTENTICACAO,
  MOTIVO_CSC_INVALIDO,
  MOTIVO_CSC_VALIDADO,
  resolverStatusCscOperacional,
  type CscStatusProbeResult,
} from "@/lib/fiscal-csc-status";
import {
  criarServicoSegredosFiscais,
  FiscalSecretEnvelopeInvalidError,
  FiscalSecretInfrastructureUnavailableError,
  validarIdentificadorCsc,
  validarSegredoCsc,
  type FiscalSecretService,
} from "@/lib/fiscal-secret-preparation";
import type { CscPublicStatus } from "@/lib/fiscal-secret-types";

export type { CscPublicStatus } from "@/lib/fiscal-secret-types";
export {
  MOTIVO_CSC_AUSENTE,
  MOTIVO_CSC_AUTENTICACAO,
  MOTIVO_CSC_INFRA,
  MOTIVO_CSC_INVALIDO,
  MOTIVO_CSC_VALIDADO,
  resolverStatusCscOperacional,
} from "@/lib/fiscal-csc-status";

function storage() {
  return new PostgresFiscalCscStorage();
}

export function criarServicoCscFiscal(): FiscalSecretService {
  return criarServicoSegredosFiscais({
    encryptionKey: process.env.CDS_FISCAL_ENCRYPTION_KEY,
    certificateStorage: new PostgresFiscalCertificateStorage(),
    secretStorage: storage(),
  });
}

async function persistirStatusErro(
  empresaId: number,
  ambiente: FiscalCscEnvironment,
  motivo: string,
  usuarioId?: number,
) {
  await db
    .update(fiscalCsc)
    .set({
      status: "erro",
      motivoStatus: motivo,
      atualizadoEm: new Date(),
      ...(usuarioId != null ? { atualizadoPor: usuarioId } : {}),
    })
    .where(and(
      eq(fiscalCsc.empresaId, empresaId),
      eq(fiscalCsc.ambiente, ambiente),
    ));
}

export async function consultarStatusCsc(
  empresaId: number,
  ambiente: FiscalCscEnvironment,
): Promise<CscPublicStatus> {
  const [row] = await db
    .select({
      status: fiscalCsc.status,
      motivoStatus: fiscalCsc.motivoStatus,
      atualizadoEm: fiscalCsc.atualizadoEm,
      atualizadoPor: fiscalCsc.atualizadoPor,
    })
    .from(fiscalCsc)
    .where(and(
      eq(fiscalCsc.empresaId, empresaId),
      eq(fiscalCsc.ambiente, ambiente),
    ))
    .limit(1);

  if (!row) {
    return {
      ambiente,
      cadastrado: false,
      status: "nao_cadastrado",
      motivo: MOTIVO_CSC_AUSENTE,
      identifierMasked: null,
      atualizadoEm: null,
      atualizadoPor: null,
    };
  }

  const base = {
    ambiente,
    cadastrado: true as const,
    atualizadoEm: row.atualizadoEm.toISOString(),
    atualizadoPor: row.atualizadoPor,
  };

  const service = criarServicoCscFiscal();
  let probe: CscStatusProbeResult;

  if (service.readiness.status !== "preparado") {
    probe = resolverStatusCscOperacional({
      storedStatus: row.status,
      storedMotivo: row.motivoStatus,
      readiness: "indisponivel",
      outcome: { tipo: "ausente" },
    });
  } else {
    try {
      const loaded = await service.loadCsc(empresaId, ambiente);
      if (!loaded) {
        probe = resolverStatusCscOperacional({
          storedStatus: row.status,
          storedMotivo: row.motivoStatus,
          readiness: "preparado",
          outcome: { tipo: "ausente" },
        });
      } else {
        probe = resolverStatusCscOperacional({
          storedStatus: row.status,
          storedMotivo: row.motivoStatus,
          readiness: "preparado",
          outcome: { tipo: "ok", identifier: loaded.identifier, secret: loaded.secret },
        });
      }
    } catch (error) {
      probe = resolverStatusCscOperacional({
        storedStatus: row.status,
        storedMotivo: row.motivoStatus,
        readiness: "preparado",
        outcome: error instanceof FiscalSecretEnvelopeInvalidError
          ? { tipo: "envelope_invalido" }
          : { tipo: "autenticacao" },
      });
    }
  }

  if (probe.persistErro) {
    await persistirStatusErro(empresaId, ambiente, probe.motivo);
  }

  return {
    ...base,
    status: probe.status,
    motivo: probe.motivo,
    identifierMasked: probe.identifierMasked,
    atualizadoEm: probe.persistErro ? new Date().toISOString() : base.atualizadoEm,
  };
}

export async function salvarCscFiscal(input: {
  empresaId: number;
  usuarioId: number;
  ambiente: FiscalCscEnvironment;
  identifier: string;
  secret: string;
  substituicao: boolean;
}) {
  const identifierValidation = validarIdentificadorCsc(input.identifier);
  if (!identifierValidation.ok) throw new Error(identifierValidation.erro);
  const secretValidation = validarSegredoCsc(input.secret);
  if (!secretValidation.ok) throw new Error(secretValidation.erro);

  const service = criarServicoCscFiscal();
  if (service.readiness.status !== "preparado") {
    throw new FiscalSecretInfrastructureUnavailableError();
  }

  await service.saveCsc({
    empresaId: input.empresaId,
    ambiente: input.ambiente,
    identifier: input.identifier,
    secret: input.secret,
    metadata: {
      cadastradoPor: input.usuarioId,
      atualizadoPor: input.usuarioId,
    },
  });
}

export async function validarCscFiscal(
  empresaId: number,
  usuarioId: number,
  ambiente: FiscalCscEnvironment,
) {
  const service = criarServicoCscFiscal();
  if (service.readiness.status !== "preparado") {
    throw new FiscalSecretInfrastructureUnavailableError();
  }

  let loaded: { identifier: string; secret: string } | null;
  try {
    loaded = await service.loadCsc(empresaId, ambiente);
  } catch (error) {
    const motivo = error instanceof FiscalSecretEnvelopeInvalidError
      ? MOTIVO_CSC_INVALIDO
      : MOTIVO_CSC_AUTENTICACAO;
    await persistirStatusErro(empresaId, ambiente, motivo, usuarioId);
    throw new Error(motivo);
  }

  if (!loaded) {
    await persistirStatusErro(empresaId, ambiente, MOTIVO_CSC_AUSENTE, usuarioId);
    throw new Error("O CSC não está cadastrado.");
  }

  if (!validarIdentificadorCsc(loaded.identifier).ok || !validarSegredoCsc(loaded.secret).ok) {
    await persistirStatusErro(empresaId, ambiente, MOTIVO_CSC_INVALIDO, usuarioId);
    throw new Error(MOTIVO_CSC_INVALIDO);
  }

  await db
    .update(fiscalCsc)
    .set({
      status: "validado",
      motivoStatus: MOTIVO_CSC_VALIDADO,
      atualizadoPor: usuarioId,
      atualizadoEm: new Date(),
    })
    .where(and(
      eq(fiscalCsc.empresaId, empresaId),
      eq(fiscalCsc.ambiente, ambiente),
    ));
}
