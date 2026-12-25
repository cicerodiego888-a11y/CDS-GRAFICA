/**
 * CG-NFCE65-OFICIAL Etapa A — timeout gera reconciliação.
 * Retransmissão sem consulta do resultado anterior é proibida.
 */

import type { ConsultaReconciliacaoNfce65, EstadoNfce65, ResultadoIncertoNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { estadoAposTimeoutNfce65 } from "./estados.ts";

export function classificarResultadoIncerto(motivo: ResultadoIncertoNfce65): {
  estado: "reconciliacao";
  motivo: ResultadoIncertoNfce65;
  retransmitir: false;
} {
  return { estado: "reconciliacao", motivo, retransmitir: false };
}

export function aplicarTimeoutNfce65(estadoAtual: EstadoNfce65): EstadoNfce65 {
  return estadoAposTimeoutNfce65(estadoAtual);
}

export function exigirConsultaAntesDeRetransmitir(
  estado: EstadoNfce65,
  consulta: ConsultaReconciliacaoNfce65 | null,
): void {
  if (estado !== "reconciliacao" && estado !== "enviada" && estado !== "aguardando_recibo") {
    return;
  }
  if (!consulta || consulta.consultaConcluida !== true) {
    throw new ErroNfce65(
      "RETRANSMISSAO_SEM_CONSULTA",
      "Timeout ou resultado incerto exige consulta de recibo ou protocolo antes de qualquer retransmissão.",
    );
  }
  if (consulta.situacao === "ainda_incerta" || consulta.situacao === "autorizada") {
    throw new ErroNfce65(
      "RETRANSMISSAO_SEM_CONSULTA",
      "A consulta anterior ainda não liberou retransmissão. Documento autorizado não se reenvia.",
    );
  }
}

export function podeRetransmitirAposConsulta(
  estado: EstadoNfce65,
  consulta: ConsultaReconciliacaoNfce65 | null,
): boolean {
  try {
    exigirConsultaAntesDeRetransmitir(estado, consulta);
  } catch {
    return false;
  }
  if (estado !== "reconciliacao") return false;
  return consulta?.situacao === "nao_encontrada" || consulta?.situacao === "rejeitada";
}
