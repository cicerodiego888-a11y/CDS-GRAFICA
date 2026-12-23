import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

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

export function provaEstacaoConfere(esperada: string, recebida: unknown): boolean {
  if (typeof recebida !== "string" || recebida.length === 0) return false;
  const a = Buffer.from(esperada, "utf8");
  const b = Buffer.from(recebida, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashSegredoEstacao(segredo: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(segredo, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verificarHashSegredoEstacao(segredo: string, armazenado: string): boolean {
  const [salt, hash] = armazenado.split(":");
  if (!salt || !hash) return false;
  const calc = scryptSync(segredo, salt, 64);
  const orig = Buffer.from(hash, "hex");
  return calc.length === orig.length && timingSafeEqual(calc, orig);
}

export function normalizarEstacaoId(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const id = valor.trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
    ? id
    : null;
}

export function normalizarSegredoEstacao(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const segredo = valor.trim();
  if (!/^[0-9a-f]{64}$/i.test(segredo)) return null;
  return segredo.toLowerCase();
}

export function normalizarDesafioEstacao(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const desafio = valor.trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(desafio) ? desafio : null;
}
