import "server-only";

import {
  FiscalCommunicationError,
  type FiscalAmbienteComunicacao,
  type FiscalAmbienteComunicacaoConfig,
  type FiscalInstalacaoMonoempresa,
} from "./fiscal-communication-types.ts";
import { normalizarCnpj } from "./fiscal-pkcs12-inspector.ts";

export function validarConfigAmbiente(
  config: FiscalAmbienteComunicacaoConfig,
  instalacao: FiscalInstalacaoMonoempresa,
): void {
  if (config.ambiente !== "homologacao" && config.ambiente !== "producao") {
    throw new FiscalCommunicationError("AMBIENTE_INVALIDO", "Ambiente fiscal inválido.");
  }
  const cnpjConfig = normalizarCnpj(config.cnpjInstalacao);
  if (!cnpjConfig) {
    throw new FiscalCommunicationError(
      "CNPJ_INSTALACAO_INVALIDO",
      "CNPJ da configuração de ambiente é inválido.",
      config.ambiente,
    );
  }
  if (cnpjConfig !== instalacao.cnpj) {
    throw new FiscalCommunicationError(
      "CNPJ_DIVERGENTE",
      "CNPJ da configuração diverge do CNPJ único da instalação.",
      config.ambiente,
    );
  }
  if (config.timeoutMs < 1000 || config.timeoutMs > 120_000) {
    throw new FiscalCommunicationError(
      "CONFIG_AUSENTE",
      "Timeout de comunicação fora do intervalo permitido.",
      config.ambiente,
    );
  }
}

export function impedirMisturaDeAmbiente(
  ambienteOperacao: FiscalAmbienteComunicacao,
  ambienteRecurso: FiscalAmbienteComunicacao | null | undefined,
  recurso: "csc" | "config",
) {
  if (!ambienteRecurso) {
    throw new FiscalCommunicationError(
      recurso === "csc" ? "CSC_AUSENTE" : "CONFIG_AUSENTE",
      `${recurso.toUpperCase()} ausente para ${ambienteOperacao}.`,
      ambienteOperacao,
    );
  }
  if (ambienteRecurso !== ambienteOperacao) {
    throw new FiscalCommunicationError(
      recurso === "csc" ? "CSC_AMBIENTE_INCORRETO" : "CONFIG_MISTURA_AMBIENTE",
      `Tentativa de usar ${recurso} de ${ambienteRecurso} em operação de ${ambienteOperacao}.`,
      ambienteOperacao,
    );
  }
}
