import { createHmac, timingSafeEqual } from "node:crypto";

export const OPERACOES_ESTACAO = ["vincular", "autenticar", "revogar", "renovar", "nomear", "solicitar", "consultar"] as const;
export type OperacaoEstacao = (typeof OPERACOES_ESTACAO)[number];

export function operacaoEstacaoValida(valor: unknown): valor is OperacaoEstacao {
  return typeof valor === "string" && (OPERACOES_ESTACAO as readonly string[]).includes(valor);
}

export function mensagemProvaEstacao(estacaoId: string, operacao: string, desafio: string): string {
  return `${estacaoId}\n${operacao}\n${desafio}`;
}

export function criarProvaEstacao(
  segredo: string | Buffer,
  estacaoId: string,
  operacao: string,
  desafio: string,
): string {
  return createHmac("sha256", segredo)
    .update(mensagemProvaEstacao(estacaoId, operacao, desafio), "utf8")
    .digest("hex");
}

export function provaEstacaoConfere(esperada: string, recebida: string): boolean {
  const a = Buffer.from(esperada, "utf8");
  const b = Buffer.from(recebida, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
