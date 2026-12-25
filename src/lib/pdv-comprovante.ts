/**
 * Comprovante comercial do PDV.
 * A classificação fiscal/gerencial permanece só no registro interno.
 */

export type ItemComprovantePdv = {
  produtoId: number;
  quantidade: string;
  descricao: string;
  subtotal: string;
};

export type RecebimentoComprovantePdv = {
  id: number | string;
  formaPagamento: string;
  valor: string;
  parcela?: string;
};

export type LinhaPagamentoComprovantePdv = {
  id: number | string;
  formaPagamento: string;
  valor: string;
};

const CLASSIFICACAO_INTERNA = /\b(fiscal|gerencial|n[aã]o[\s_-]?fiscal)\b/i;
const MENSAGEM_INTERNA = /documento fiscal n[aã]o emitido|processamento fiscal pendente/i;

export function formatarMoedaComprovante(valor: string | number): string {
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n)) return String(valor);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
}

export function formatarQuantidadeComprovante(valor: string): string {
  const n = Number(valor);
  if (!Number.isFinite(n)) return valor;
  return String(Number(n.toFixed(4)));
}

export function linhasPagamentoComprovante(
  recebimentos: readonly RecebimentoComprovantePdv[],
): LinhaPagamentoComprovantePdv[] {
  return recebimentos.map((recebimento) => ({
    id: recebimento.id,
    formaPagamento: recebimento.formaPagamento,
    valor: recebimento.valor,
  }));
}

export function somaPagamentosComprovante(recebimentos: readonly { valor: string }[]): string {
  const centavos = recebimentos.reduce((acc, recebimento) => {
    const n = Number(recebimento.valor);
    if (!Number.isFinite(n)) return acc;
    return acc + Math.round(n * 100);
  }, 0);
  return (centavos / 100).toFixed(2);
}

export function comprovanteExpoeClassificacaoInterna(texto: string): boolean {
  return CLASSIFICACAO_INTERNA.test(texto) || MENSAGEM_INTERNA.test(texto);
}

export function textoComprovanteComercial(input: {
  empresaNome: string;
  numero: number;
  tipoVenda: string;
  clienteNome: string;
  itens: readonly ItemComprovantePdv[];
  total: string;
  recebimentos: readonly RecebimentoComprovantePdv[];
  troco?: string;
}): string {
  const linhas = [
    "CDS GRÁFICA",
    input.empresaNome,
    `Venda nº ${String(input.numero).padStart(6, "0")}`,
    input.tipoVenda,
    `Cliente: ${input.clienteNome}`,
    ...input.itens.map(
      (item) =>
        `${formatarQuantidadeComprovante(item.quantidade)} x ${item.descricao} ${formatarMoedaComprovante(item.subtotal)}`,
    ),
    `TOTAL ${formatarMoedaComprovante(input.total)}`,
    ...linhasPagamentoComprovante(input.recebimentos).map(
      (linha) => `${linha.formaPagamento} ${formatarMoedaComprovante(linha.valor)}`,
    ),
  ];
  if (input.troco && input.troco !== "0.00") {
    linhas.push(`Troco ${formatarMoedaComprovante(input.troco)}`);
  }
  linhas.push("Obrigado pela preferência!");
  return linhas.join("\n");
}
