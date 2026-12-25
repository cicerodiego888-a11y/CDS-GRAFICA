/**
 * Fluxo de pagamentos do PDV na UI.
 * Não recalcula o total da venda; só organiza recebimentos até fechar o total do servidor.
 */

import { normalizarValorMonetarioUi } from "./pdv-ui-finalizacao.ts";

export const FORMAS_PAGAMENTO_PDV = [
  "Dinheiro",
  "PIX",
  "Cartão de débito",
  "Cartão de crédito",
  "A Prazo",
] as const;

export type FormaPagamentoPdvUi = (typeof FORMAS_PAGAMENTO_PDV)[number];

export const OPCOES_PAGAMENTO_PDV = [
  { tecla: "1", formaPagamento: "Dinheiro", rotulo: "Dinheiro" },
  { tecla: "2", formaPagamento: "PIX", rotulo: "PIX" },
  { tecla: "3", formaPagamento: "Cartão de débito", rotulo: "Débito" },
  { tecla: "4", formaPagamento: "Cartão de crédito", rotulo: "Crédito" },
  { tecla: "6", formaPagamento: "A Prazo", rotulo: "A Prazo" },
] as const;

export type PagamentoRegistradoUi = {
  id: string;
  formaPagamento: string;
  valor: string;
  valorEntregue?: string;
};

export function novoIdPagamentoUi() {
  return `pag-${crypto.randomUUID()}`;
}

export function centavosDeValorUi(valor: string): number | null {
  const normalizado = normalizarValorMonetarioUi(valor);
  if (!normalizado) return null;
  return Math.round(Number(normalizado) * 100);
}

export function formatarCentavosUi(centavos: number): string {
  return (centavos / 100).toFixed(2);
}

export function somaPagamentosCentavos(pagamentos: readonly { valor: string }[]): number {
  return pagamentos.reduce((acc, pagamento) => acc + (centavosDeValorUi(pagamento.valor) ?? 0), 0);
}

export function saldoRestanteCentavos(
  total: string,
  pagamentos: readonly PagamentoRegistradoUi[],
  ignorarId?: string,
): number {
  const totalCentavos = centavosDeValorUi(total) ?? 0;
  const considerados = ignorarId
    ? pagamentos.filter((pagamento) => pagamento.id !== ignorarId)
    : pagamentos;
  return totalCentavos - somaPagamentosCentavos(considerados);
}

export function pagamentosFechamTotal(
  total: string,
  pagamentos: readonly PagamentoRegistradoUi[],
): boolean {
  return pagamentos.length > 0 && saldoRestanteCentavos(total, pagamentos) === 0;
}

export function pagamentoPdvTemDinheiroUi(pagamentos: readonly { formaPagamento: string }[]): boolean {
  return pagamentos.some((pagamento) => pagamento.formaPagamento === "Dinheiro");
}

export function pagamentoPdvTemPrazoUi(pagamentos: readonly { formaPagamento: string }[]): boolean {
  return pagamentos.some((pagamento) => pagamento.formaPagamento === "A Prazo");
}

export function rotuloFormaPagamentoPdv(forma: string): string {
  return OPCOES_PAGAMENTO_PDV.find((opcao) => opcao.formaPagamento === forma)?.rotulo ?? forma;
}

export function trocoDinheiroCentavos(valorPago: string, valorEntregue: string): number | null {
  const pago = centavosDeValorUi(valorPago);
  const entregue = centavosDeValorUi(valorEntregue || valorPago);
  if (pago == null || entregue == null) return null;
  return entregue - pago;
}

export function trocoValorRecebidoCentavos(
  valorRecebido: string,
  saldoRestanteCentavos: number,
): number | null {
  const recebido = centavosDeValorUi(valorRecebido);
  if (recebido == null) return null;
  return Math.max(0, recebido - Math.max(0, saldoRestanteCentavos));
}

export function validarLancamentoPagamento(entrada: {
  formaPagamento: string;
  valorInformado: string;
  saldoRestanteCentavos: number;
}): { ok: true; valor: string; valorEntregue?: string } | { ok: false; erro: string } {
  if (!FORMAS_PAGAMENTO_PDV.includes(entrada.formaPagamento as FormaPagamentoPdvUi)) {
    return { ok: false, erro: "Forma de pagamento inválida." };
  }
  if (entrada.saldoRestanteCentavos <= 0) {
    return { ok: false, erro: "O total da venda já está coberto." };
  }
  const informado = centavosDeValorUi(entrada.valorInformado);
  if (informado == null || informado <= 0) {
    return { ok: false, erro: "Informe um valor maior que zero." };
  }

  if (entrada.formaPagamento === "Dinheiro") {
    const aplicado = Math.min(informado, entrada.saldoRestanteCentavos);
    return {
      ok: true,
      valor: formatarCentavosUi(aplicado),
      valorEntregue: formatarCentavosUi(informado),
    };
  }

  if (informado > entrada.saldoRestanteCentavos) {
    return { ok: false, erro: "O valor não pode ultrapassar o saldo restante." };
  }
  return { ok: true, valor: formatarCentavosUi(informado) };
}

export function pagamentosParaPayload(
  pagamentos: readonly PagamentoRegistradoUi[],
): { formaPagamento: string; valor: string; valorEntregue?: string }[] {
  return pagamentos.map((pagamento) => {
    const linha: { formaPagamento: string; valor: string; valorEntregue?: string } = {
      formaPagamento: pagamento.formaPagamento,
      valor: pagamento.valor,
    };
    if (pagamento.formaPagamento === "Dinheiro" && pagamento.valorEntregue) {
      linha.valorEntregue = pagamento.valorEntregue;
    }
    return linha;
  });
}
