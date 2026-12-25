/**
 * Origem da mercadoria na NFC-e.
 * O CDS Sistemas usa 0 quando a origem está vazia. O Gráfica não copia esse padrão:
 * origem ausente ou inválida bloqueia a emissão, sem inventar classificação.
 */

export function origemMercadoriaValidaNfce65(valor: string | null | undefined): boolean {
  return /^[0-8]$/.test(String(valor ?? "").trim());
}
