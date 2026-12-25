/**
 * CG-NFCE65-OFICIAL Etapa A — máquina de estados do motor oficial.
 */

import type { EstadoNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

const TRANSICOES: Record<EstadoNfce65, readonly EstadoNfce65[]> = {
  rascunho: ["validada", "erro_local"],
  validada: ["numeracao_reservada", "erro_local"],
  numeracao_reservada: ["assinada", "erro_local"],
  assinada: ["tentativa_persistida", "erro_local"],
  tentativa_persistida: ["enviada", "reconciliacao", "erro_local"],
  enviada: ["aguardando_recibo", "autorizada", "rejeitada", "denegada", "reconciliacao"],
  aguardando_recibo: ["autorizada", "rejeitada", "denegada", "reconciliacao"],
  reconciliacao: ["autorizada", "rejeitada", "denegada", "reconciliacao"],
  autorizada: [],
  rejeitada: ["validada"],
  denegada: [],
  erro_local: ["validada"],
};

export const ESTADOS_TERMINAIS_NFCE65: readonly EstadoNfce65[] = ["autorizada", "denegada"];

export const ESTADOS_RESULTADO_INCERTO_NFCE65: readonly EstadoNfce65[] = [
  "enviada",
  "aguardando_recibo",
  "reconciliacao",
];

export function transicaoPermitidaNfce65(de: EstadoNfce65, para: EstadoNfce65): boolean {
  return TRANSICOES[de].includes(para);
}

export function aplicarTransicaoNfce65(de: EstadoNfce65, para: EstadoNfce65): EstadoNfce65 {
  if (!transicaoPermitidaNfce65(de, para)) {
    throw new ErroNfce65(
      "TRANSICAO_INVALIDA",
      `Transição oficial inválida: ${de} → ${para}.`,
    );
  }
  return para;
}

export function estadoAposTimeoutNfce65(estadoAtual: EstadoNfce65): EstadoNfce65 {
  if (estadoAtual !== "tentativa_persistida" && estadoAtual !== "enviada" && estadoAtual !== "aguardando_recibo" && estadoAtual !== "reconciliacao") {
    throw new ErroNfce65(
      "TRANSICAO_INVALIDA",
      `Timeout só gera reconciliação após tentativa persistida. Estado atual: ${estadoAtual}.`,
    );
  }
  return "reconciliacao";
}

export function estadoExigeReconciliacaoNfce65(estado: EstadoNfce65): boolean {
  return estado === "reconciliacao";
}
