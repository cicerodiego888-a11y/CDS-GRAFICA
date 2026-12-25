/**
 * CG-NFCE65-OFICIAL Etapa A — idempotência e unicidade do documento oficial.
 * Rejeição reprocessa o mesmo documento. Recuperação consulta a mesma chave.
 */

import type { AmbienteNfce65, EstadoNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

export function montarChaveIdempotenciaNfce65(input: {
  empresaId: number;
  vendaId: number;
  ambiente: AmbienteNfce65;
}): string {
  if (!Number.isSafeInteger(input.empresaId) || input.empresaId <= 0) {
    throw new ErroNfce65("IDEMPOTENCIA_INVALIDA", "Empresa inválida para idempotência oficial.");
  }
  if (!Number.isSafeInteger(input.vendaId) || input.vendaId <= 0) {
    throw new ErroNfce65("IDEMPOTENCIA_INVALIDA", "Venda inválida para idempotência oficial.");
  }
  if (input.ambiente !== "homologacao" && input.ambiente !== "producao") {
    throw new ErroNfce65("IDEMPOTENCIA_INVALIDA", "Ambiente inválido para idempotência oficial.");
  }
  return `nfce65:${input.empresaId}:${input.vendaId}:${input.ambiente}`;
}

export function chaveIdempotenciaSimulacaoDistinta(chaveOficial: string, chaveSimulacao: string): boolean {
  return chaveOficial.startsWith("nfce65:") && !chaveSimulacao.startsWith("nfce65:");
}

export function reprocessamentoMantemDocumento(estado: EstadoNfce65): boolean {
  return estado === "rejeitada" || estado === "erro_local" || estado === "reconciliacao";
}

export function recuperacaoConsultaMesmaChave(estado: EstadoNfce65): boolean {
  return estado === "reconciliacao" || estado === "enviada" || estado === "aguardando_recibo";
}

/**
 * Contrato de unicidade revisado para a migration 0030.
 * Não cria índice nesta etapa.
 */
export const CONTRATO_UNICIDADE_NFCE65 = {
  documentoPorVendaAmbiente: "unico enquanto o documento oficial existir",
  numeracao: "serie+numero+ambiente unicos; numero incerto permanece vinculado ao documento",
  chaveAcesso: "unica quando oficial; chave simulada fica fora do indice oficial",
  idempotencia: "nfce65:empresa:venda:ambiente",
  rejeicao: "reprocessa o mesmo documento; nao cria segundo documento para a mesma venda",
  recuperacao: "consulta a chave/recibo anteriores antes de qualquer novo envio",
} as const;
