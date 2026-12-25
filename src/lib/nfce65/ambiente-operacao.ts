/**
 * Distinção operacional da NFC-e: simulação local, homologação SEFAZ e produção.
 * Homologação nunca é apresentada como transmissão oficial concluída sem resposta da SEFAZ.
 */

import type { AmbienteNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { HOST_SVRS_NFCE_HOMOLOGACAO, HOST_SVRS_NFCE_PRODUCAO, hostEhProducaoNfce } from "./gate-homologacao.ts";

export type AmbienteOperacaoNfce65 = "simulacao_local" | "homologacao_sefaz" | "producao";

export function hostLocalNfce65(host: string): boolean {
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}

export function classificarAmbienteOperacaoNfce65(input: {
  ambiente: AmbienteNfce65 | string;
  url?: string | null;
}): AmbienteOperacaoNfce65 {
  if (input.ambiente === "producao") return "producao";
  if (!input.url) return "simulacao_local";
  try {
    const host = new URL(input.url).hostname.toLowerCase();
    if (hostLocalNfce65(host)) return "simulacao_local";
    if (host === HOST_SVRS_NFCE_HOMOLOGACAO) return "homologacao_sefaz";
    if (hostEhProducaoNfce(host) || host === HOST_SVRS_NFCE_PRODUCAO) return "producao";
  } catch {
    return "simulacao_local";
  }
  return "simulacao_local";
}

export function rotuloAmbienteOperacaoNfce65(ambiente: AmbienteOperacaoNfce65): string {
  if (ambiente === "simulacao_local") return "Simulação local";
  if (ambiente === "homologacao_sefaz") return "Homologação SEFAZ";
  return "Produção";
}

export function exigirHomologacaoNaoApresentadaComoProducao(input: {
  ambienteOperacao: AmbienteOperacaoNfce65;
  respostaSefazRecebida: boolean;
  autorizado: boolean;
}): void {
  if (input.ambienteOperacao === "producao") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "Produção permanece bloqueada.");
  }
  if (input.ambienteOperacao === "homologacao_sefaz" && input.autorizado && !input.respostaSefazRecebida) {
    throw new ErroNfce65(
      "GATE_HOMOLOGACAO_FECHADO",
      "Homologação não pode ser apresentada como transmissão concluída sem resposta da SEFAZ.",
    );
  }
}
