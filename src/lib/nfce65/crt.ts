/**
 * CRT explícito da NFC-e. O regime tributário cadastrado não define o código.
 */

import type { CrtNfce65 } from "./contratos.ts";

export const CRT_NFCE65_ROTULOS: Record<CrtNfce65, string> = {
  "1": "1 — Simples Nacional",
  "2": "2 — Simples Nacional, excesso de sublimite de receita bruta",
  "3": "3 — Regime Normal",
  "4": "4 — Simples Nacional — MEI",
};

export function crtExplicitoNfce65(valor: unknown): CrtNfce65 | null {
  if (valor === "1" || valor === "2" || valor === "3" || valor === "4") return valor;
  return null;
}

export function rotuloCrtNfce65(valor: unknown): string {
  const crt = crtExplicitoNfce65(valor);
  return crt ? CRT_NFCE65_ROTULOS[crt] : "Não determinado";
}
