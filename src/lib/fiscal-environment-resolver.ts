import "server-only";

import { and, count, eq } from "drizzle-orm";
import { db } from "../db/index.ts";
import {
  empresas,
  fiscalAmbienteComunicacao,
  fiscalCertificado,
  fiscalCsc,
} from "../db/schema.ts";
import {
  impedirMisturaDeAmbiente,
  validarConfigAmbiente,
} from "./fiscal-communication-guards.ts";
import {
  FiscalCommunicationError,
  type FiscalAmbienteComunicacao,
  type FiscalAmbienteComunicacaoConfig,
  type FiscalInstalacaoMonoempresa,
} from "./fiscal-communication-types.ts";
import { normalizarCnpj } from "./fiscal-pkcs12-inspector.ts";

export { impedirMisturaDeAmbiente, validarConfigAmbiente } from "./fiscal-communication-guards.ts";

function somenteDigitosCnpj(value: string) {
  return normalizarCnpj(value);
}

export async function carregarInstalacaoMonoempresa(): Promise<FiscalInstalacaoMonoempresa> {
  const [{ c }] = await db.select({ c: count() }).from(empresas);
  if (Number(c) !== 1) {
    throw new FiscalCommunicationError(
      "CNPJ_INSTALACAO_INVALIDO",
      "A instalação monoempresa deve possuir exatamente uma empresa cadastrada.",
    );
  }
  const [empresa] = await db.select().from(empresas).limit(1);
  if (!empresa) {
    throw new FiscalCommunicationError(
      "CNPJ_INSTALACAO_INVALIDO",
      "Empresa da instalação não encontrada.",
    );
  }
  const cnpj = somenteDigitosCnpj(empresa.cnpj ?? "");
  if (!cnpj) {
    throw new FiscalCommunicationError(
      "CNPJ_INSTALACAO_INVALIDO",
      "CNPJ único da instalação não está cadastrado.",
    );
  }
  return {
    empresaId: empresa.id,
    cnpj,
    uf: empresa.uf,
    razaoSocial: empresa.razaoSocial,
  };
}

export async function carregarConfigAmbiente(
  ambiente: FiscalAmbienteComunicacao,
): Promise<FiscalAmbienteComunicacaoConfig> {
  if (ambiente !== "homologacao" && ambiente !== "producao") {
    throw new FiscalCommunicationError("AMBIENTE_INVALIDO", "Ambiente fiscal inválido.");
  }
  const [row] = await db
    .select()
    .from(fiscalAmbienteComunicacao)
    .where(eq(fiscalAmbienteComunicacao.ambiente, ambiente))
    .limit(1);
  if (!row) {
    throw new FiscalCommunicationError(
      "CONFIG_AUSENTE",
      `Configuração de comunicação ausente para ${ambiente}.`,
      ambiente,
    );
  }
  return {
    ambiente: row.ambiente,
    uf: row.uf,
    cnpjInstalacao: somenteDigitosCnpj(row.cnpjInstalacao),
    urls: row.urls ?? {},
    modeloDocumento: row.modeloDocumento,
    versaoLeiaute: row.versaoLeiaute,
    timeoutMs: row.timeoutMs,
    parametros: row.parametros ?? {},
  };
}

export async function salvarConfigAmbiente(config: FiscalAmbienteComunicacaoConfig) {
  const instalacao = await carregarInstalacaoMonoempresa();
  validarConfigAmbiente(config, instalacao);
  await db
    .insert(fiscalAmbienteComunicacao)
    .values({
      ambiente: config.ambiente,
      uf: config.uf.toUpperCase(),
      cnpjInstalacao: somenteDigitosCnpj(config.cnpjInstalacao),
      urls: config.urls,
      modeloDocumento: config.modeloDocumento,
      versaoLeiaute: config.versaoLeiaute,
      timeoutMs: config.timeoutMs,
      parametros: config.parametros,
    })
    .onConflictDoUpdate({
      target: fiscalAmbienteComunicacao.ambiente,
      set: {
        uf: config.uf.toUpperCase(),
        cnpjInstalacao: somenteDigitosCnpj(config.cnpjInstalacao),
        urls: config.urls,
        modeloDocumento: config.modeloDocumento,
        versaoLeiaute: config.versaoLeiaute,
        timeoutMs: config.timeoutMs,
        parametros: config.parametros,
        atualizadoEm: new Date(),
      },
    });
}

export type FiscalResolvedEnvironment = {
  instalacao: FiscalInstalacaoMonoempresa;
  config: FiscalAmbienteComunicacaoConfig;
  cscPresente: boolean;
  certificado: {
    presente: boolean;
    status: string | null;
    cnpj: string | null;
    validoAte: string | null;
  };
};

/**
 * Resolve credenciais e configuração para UM ambiente.
 * Não faz fallback para o outro ambiente.
 */
export async function resolverAmbienteFiscal(
  ambiente: FiscalAmbienteComunicacao,
): Promise<FiscalResolvedEnvironment> {
  const instalacao = await carregarInstalacaoMonoempresa();
  const config = await carregarConfigAmbiente(ambiente);
  validarConfigAmbiente(config, instalacao);

  const [cscDoAmbiente] = await db
    .select({ ambiente: fiscalCsc.ambiente, status: fiscalCsc.status })
    .from(fiscalCsc)
    .where(and(
      eq(fiscalCsc.empresaId, instalacao.empresaId),
      eq(fiscalCsc.ambiente, ambiente),
    ))
    .limit(1);

  const [cert] = await db
    .select({
      status: fiscalCertificado.status,
      cnpjCertificado: fiscalCertificado.cnpjCertificado,
      validoAte: fiscalCertificado.validoAte,
    })
    .from(fiscalCertificado)
    .where(eq(fiscalCertificado.empresaId, instalacao.empresaId))
    .limit(1);

  return {
    instalacao,
    config,
    cscPresente: Boolean(cscDoAmbiente),
    certificado: {
      presente: Boolean(cert),
      status: cert?.status ?? null,
      cnpj: cert?.cnpjCertificado ? somenteDigitosCnpj(cert.cnpjCertificado) : null,
      validoAte: cert?.validoAte?.toISOString() ?? null,
    },
  };
}
