/**
 * CG-NFCE65-OFICIAL Etapa A — reserva transacional e proibição de reuso.
 * A persistência real fica para a Etapa E, após autorização da migration.
 */

import type { EstadoNfce65, ReservaNumeracaoNfce65, TentativaEmissaoNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { ESTADOS_RESULTADO_INCERTO_NFCE65 } from "./estados.ts";

const SERIE_OK = /^\d{1,3}$/;

export function serieNfce65Valida(serie: string): boolean {
  return SERIE_OK.test(serie);
}

export function numeroNfce65Valido(numero: number): boolean {
  return Number.isSafeInteger(numero) && numero >= 1 && numero <= 999_999_999;
}

export function exigirReservaAntesDoEnvio(reserva: ReservaNumeracaoNfce65 | null): ReservaNumeracaoNfce65 {
  if (!reserva) {
    throw new ErroNfce65(
      "RESERVA_OBRIGATORIA",
      "A NFC-e oficial só pode ser enviada depois da reserva transacional de série e número.",
    );
  }
  if (!serieNfce65Valida(reserva.serie) || !numeroNfce65Valido(reserva.numero)) {
    throw new ErroNfce65("RESERVA_OBRIGATORIA", "Reserva de numeração oficial inválida.");
  }
  return reserva;
}

export function exigirTentativaPersistida(tentativa: TentativaEmissaoNfce65 | null): TentativaEmissaoNfce65 {
  if (!tentativa || !tentativa.xmlAssinadoPersistido) {
    throw new ErroNfce65(
      "TENTATIVA_NAO_PERSISTIDA",
      "A tentativa de emissão deve persistir XML assinado, série e número antes do envio.",
    );
  }
  return tentativa;
}

export function numeroPodeSerReutilizadoNfce65(estado: EstadoNfce65): boolean {
  if (ESTADOS_RESULTADO_INCERTO_NFCE65.includes(estado)) return false;
  if (estado === "autorizada" || estado === "denegada" || estado === "rejeitada") return false;
  if (estado === "numeracao_reservada" || estado === "assinada" || estado === "tentativa_persistida") {
    return false;
  }
  return estado === "rascunho" || estado === "validada" || estado === "erro_local";
}

export function recusarReutilizacaoDeNumero(estado: EstadoNfce65): void {
  if (!numeroPodeSerReutilizadoNfce65(estado)) {
    throw new ErroNfce65(
      "NUMERO_REUTILIZACAO_PROIBIDA",
      `O número oficial não pode ser reutilizado no estado ${estado}. Resultado incerto exige reconciliação com o mesmo número.`,
    );
  }
}

export function reservaPreservaNumeroAposIncerteza(
  reserva: ReservaNumeracaoNfce65,
  estado: EstadoNfce65,
): ReservaNumeracaoNfce65 {
  if (ESTADOS_RESULTADO_INCERTO_NFCE65.includes(estado) || estado === "reconciliacao") {
    return reserva;
  }
  return reserva;
}
