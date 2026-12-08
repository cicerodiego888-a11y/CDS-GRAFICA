import "server-only";

import {
  validarIdentificadorCsc,
  validarSegredoCsc,
} from "./fiscal-secret-preparation.ts";
import type { CscPublicStatus } from "./fiscal-secret-types.ts";

export const MOTIVO_CSC_AUSENTE = "Nenhum CSC cadastrado.";
export const MOTIVO_CSC_INFRA = "Configuração criptográfica indisponível no servidor.";
export const MOTIVO_CSC_AUTENTICACAO = "Não foi possível autenticar o material CSC armazenado.";
export const MOTIVO_CSC_INVALIDO = "A configuração CSC armazenada é inválida.";
export const MOTIVO_CSC_VALIDADO =
  "ID CSC e token validados criptograficamente no servidor; nenhuma transmissão fiscal foi realizada.";

export type CscStatusProbeInput = {
  storedStatus: CscPublicStatus["status"];
  storedMotivo: string | null;
  readiness: "preparado" | "indisponivel";
  outcome:
    | { tipo: "ok"; identifier: string; secret: string }
    | { tipo: "ausente" }
    | { tipo: "invalido" }
    | { tipo: "autenticacao" }
    | { tipo: "envelope_invalido" };
};

export type CscStatusProbeResult = {
  status: CscPublicStatus["status"];
  motivo: string;
  identifierMasked: string | null;
  persistErro: boolean;
};

export function mascararIdentificadorCsc(identifier: string) {
  const limpo = identifier.trim();
  if (limpo.length <= 4) return `${"*".repeat(Math.max(limpo.length - 1, 0))}${limpo.at(-1) ?? ""}`;
  return `${limpo.slice(0, 2)}${"*".repeat(Math.min(limpo.length - 4, 8))}${limpo.slice(-2)}`;
}

export function motivoCscPublicoSeguro(motivo: string | null | undefined) {
  if (!motivo) return null;
  const permitidos = [
    MOTIVO_CSC_AUSENTE,
    MOTIVO_CSC_INFRA,
    MOTIVO_CSC_AUTENTICACAO,
    MOTIVO_CSC_INVALIDO,
    MOTIVO_CSC_VALIDADO,
  ];
  if (permitidos.includes(motivo)) return motivo;
  if (
    motivo.startsWith("CSC cadastrado")
    || motivo.startsWith("CSC substituído")
    || motivo.startsWith("ID CSC e token validados")
  ) {
    return motivo;
  }
  return "Falha operacional ao consultar o CSC.";
}

export function resolverStatusCscOperacional(input: CscStatusProbeInput): CscStatusProbeResult {
  if (input.readiness !== "preparado") {
    return {
      status: "erro",
      motivo: MOTIVO_CSC_INFRA,
      identifierMasked: null,
      persistErro: false,
    };
  }

  switch (input.outcome.tipo) {
    case "ausente":
      return {
        status: "erro",
        motivo: MOTIVO_CSC_AUSENTE,
        identifierMasked: null,
        persistErro: true,
      };
    case "invalido":
    case "envelope_invalido":
      return {
        status: "erro",
        motivo: MOTIVO_CSC_INVALIDO,
        identifierMasked: null,
        persistErro: true,
      };
    case "autenticacao":
      return {
        status: "erro",
        motivo: MOTIVO_CSC_AUTENTICACAO,
        identifierMasked: null,
        persistErro: true,
      };
    case "ok": {
      if (!validarIdentificadorCsc(input.outcome.identifier).ok || !validarSegredoCsc(input.outcome.secret).ok) {
        return {
          status: "erro",
          motivo: MOTIVO_CSC_INVALIDO,
          identifierMasked: null,
          persistErro: true,
        };
      }
      return {
        status: input.storedStatus,
        motivo: motivoCscPublicoSeguro(input.storedMotivo) ?? input.storedMotivo ?? "",
        identifierMasked: mascararIdentificadorCsc(input.outcome.identifier),
        persistErro: false,
      };
    }
    default:
      return {
        status: "erro",
        motivo: MOTIVO_CSC_AUTENTICACAO,
        identifierMasked: null,
        persistErro: true,
      };
  }
}
