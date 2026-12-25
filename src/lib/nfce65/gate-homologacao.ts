/**
 * CG-NFCE65-OFICIAL Etapa A — gate exclusivo de homologação.
 * Não cadastra endpoint, não abre SVRS e não desliga o bloqueio geral SEFAZ_REAL_BLOQUEADA.
 */

import type { AmbienteNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

export const HOST_SVRS_NFCE_HOMOLOGACAO = "nfce-homologacao.svrs.rs.gov.br";
export const HOST_SVRS_NFCE_PRODUCAO = "nfce.svrs.rs.gov.br";

export type PedidoGateHomologacaoNfce65 = {
  ambiente: AmbienteNfce65 | string;
  url: string;
  /** Etapa A permanece fechada. Liberação futura exige autorização expressa do PO. */
  comunicacaoHomologacaoLiberada: boolean;
};

export type ResultadoGateHomologacaoNfce65 = {
  permitido: boolean;
  motivo: string;
  host: string | null;
};

function hostDe(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

export function hostEhProducaoNfce(host: string): boolean {
  if (host === HOST_SVRS_NFCE_PRODUCAO || host === "nfce.sefaz.ce.gov.br") return true;
  return /(^|\.)svrs\.rs\.gov\.br$/.test(host) && !host.includes("homologacao");
}

export function hostEhHomologacaoSvrsNfce(host: string): boolean {
  return host === HOST_SVRS_NFCE_HOMOLOGACAO;
}

export function avaliarGateHomologacaoNfce65(
  pedido: PedidoGateHomologacaoNfce65,
): ResultadoGateHomologacaoNfce65 {
  if (pedido.ambiente === "producao") {
    return { permitido: false, motivo: "PRODUCAO_BLOQUEADA", host: hostDe(pedido.url) };
  }
  if (pedido.ambiente !== "homologacao") {
    return { permitido: false, motivo: "AMBIENTE_INVALIDO", host: hostDe(pedido.url) };
  }

  const host = hostDe(pedido.url);
  if (!host) {
    return { permitido: false, motivo: "ENDPOINT_INVALIDO", host: null };
  }
  if (hostEhProducaoNfce(host) || host === HOST_SVRS_NFCE_PRODUCAO) {
    return { permitido: false, motivo: "PRODUCAO_BLOQUEADA", host };
  }
  if (!pedido.comunicacaoHomologacaoLiberada) {
    return { permitido: false, motivo: "GATE_HOMOLOGACAO_FECHADO", host };
  }
  if (!hostEhHomologacaoSvrsNfce(host)) {
    return { permitido: false, motivo: "HOST_NAO_AUTORIZADO", host };
  }
  return { permitido: true, motivo: "HOMOLOGACAO_SVRS_AUTORIZADA", host };
}

export function exigirGateHomologacaoNfce65(pedido: PedidoGateHomologacaoNfce65): ResultadoGateHomologacaoNfce65 {
  const resultado = avaliarGateHomologacaoNfce65(pedido);
  if (!resultado.permitido) {
    const codigo = resultado.motivo === "PRODUCAO_BLOQUEADA"
      ? "PRODUCAO_BLOQUEADA"
      : resultado.motivo === "AMBIENTE_INVALIDO"
        ? "AMBIENTE_INVALIDO"
        : resultado.motivo === "ENDPOINT_INVALIDO"
          ? "ENDPOINT_INVALIDO"
          : resultado.motivo === "HOST_NAO_AUTORIZADO"
            ? "HOST_NAO_AUTORIZADO"
            : "GATE_HOMOLOGACAO_FECHADO";
    throw new ErroNfce65(codigo, `Gate de homologação recusou a comunicação: ${resultado.motivo}.`);
  }
  return resultado;
}

/** Etapa A: comunicação oficial permanece fechada. */
export const GATE_HOMOLOGACAO_NFCE65_ETAPA_A = {
  comunicacaoHomologacaoLiberada: false,
  cadastrarEndpointsReais: false,
  transmitir: false,
} as const;

export type GateHomologacaoNfce65 = {
  comunicacaoHomologacaoLiberada: boolean;
  cadastrarEndpointsReais: boolean;
  transmitir: boolean;
};

/** Comunicação externa só existe quando as três condições oficiais estão abertas. */
export function gateAutorizaComunicacaoExternaNfce65(
  gate: GateHomologacaoNfce65 = GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
): boolean {
  return gate.comunicacaoHomologacaoLiberada === true
    && gate.cadastrarEndpointsReais === true
    && gate.transmitir === true;
}

export function exigirAutorizacaoComunicacaoExternaNfce65(
  gate: GateHomologacaoNfce65 = GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
): void {
  if (!gateAutorizaComunicacaoExternaNfce65(gate)) {
    throw new ErroNfce65(
      "GATE_HOMOLOGACAO_FECHADO",
      "Gate de homologação fechado: SVRS/SEFAZ não serão chamados.",
    );
  }
}
