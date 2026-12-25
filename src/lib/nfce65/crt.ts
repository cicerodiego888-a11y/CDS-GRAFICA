/**
 * CRT da NFC-e.
 * Valor explícito 1, 2, 3 ou 4 é preservado.
 * Ausente, nulo ou vazio resolve para 1, como no CDS Sistemas.
 * O regime tributário cadastrado não define o código.
 * Valor inválido continua bloqueado.
 */

import type { CrtNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

export const CRT_PADRAO_NFCE65: CrtNfce65 = "1";

export const CRT_NFCE65_ROTULOS: Record<CrtNfce65, string> = {
  "1": "1 — Simples Nacional",
  "2": "2 — Simples Nacional, excesso de sublimite de receita bruta",
  "3": "3 — Regime Normal",
  "4": "4 — Simples Nacional — MEI",
};

export function crtExplicitoNfce65(valor: unknown): CrtNfce65 | null {
  const texto = String(valor ?? "").trim();
  if (texto === "1" || texto === "2" || texto === "3" || texto === "4") return texto;
  return null;
}

export function resolverCrtNfce65(valor: unknown): CrtNfce65 {
  if (valor == null || String(valor).trim() === "") return CRT_PADRAO_NFCE65;
  const explicito = crtExplicitoNfce65(valor);
  if (!explicito) {
    throw new ErroNfce65(
      "CLASSIFICACAO_FISCAL_INCOMPLETA",
      "CRT inválido. Informe 1, 2, 3 ou 4.",
    );
  }
  return explicito;
}

export function rotuloCrtNfce65(valor: unknown): string {
  const crt = crtExplicitoNfce65(valor);
  return crt ? CRT_NFCE65_ROTULOS[crt] : "Não determinado";
}
