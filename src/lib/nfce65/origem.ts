/**
 * Origem da mercadoria na NFC-e.
 * Campo vazio segue o CDS Sistemas e entra no XML como 0.
 * Valor explicitamente cadastrado entre 0 e 8 é preservado.
 * Valor inválido continua bloqueando a emissão.
 */

import { ErroNfce65 } from "./erros.ts";

export function origemMercadoriaValidaNfce65(valor: string | null | undefined): boolean {
  return /^[0-8]$/.test(String(valor ?? "").trim());
}

export function origemMercadoriaInformadaOuVaziaNfce65(valor: string | null | undefined): boolean {
  const texto = String(valor ?? "").trim();
  return texto === "" || origemMercadoriaValidaNfce65(texto);
}

export function resolverOrigemMercadoriaXmlNfce65(valor: string | null | undefined): string {
  const texto = String(valor ?? "").trim();
  if (!texto) return "0";
  if (!origemMercadoriaValidaNfce65(texto)) {
    throw new ErroNfce65(
      "CLASSIFICACAO_FISCAL_INCOMPLETA",
      "Origem da mercadoria inválida. Informe um código de 0 a 8.",
    );
  }
  return texto;
}
