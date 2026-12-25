/**
 * CG-NFCE65 G2 / G2.3 — estrutura de composição fiscal/gerencial e política própria do dinheiro.
 * Não copia MIDP/MPFC nem a preservação de dinheiro do CDS Sistemas.
 * G2.3: no misto, o eletrônico entra primeiro no fiscal e o dinheiro completa a unidade inteira.
 * G2.3.2: marcado usa todos os meios integralmente; desmarcado mantém eletrônico primeiro
 * e dinheiro só para completar unidade inteira.
 * G2.3.3: a ordem de digitação não altera a classificação. Fiscal primeiro, gerencial depois.
 */

import { calcularParcelaItemVenda, type ParcelaVendaItem } from "../pdv-parcelas.ts";

const UNIDADES_FRACIONAVEIS = new Set([
  "KG", "G", "MG",
  "L", "LT", "ML",
  "M", "MT", "CM", "MM",
  "M2", "M²", "M3", "M³",
]);

export type PagamentoComposicaoG2 = {
  formaPagamento: string;
  valor: string;
};

export type FaixaFiscalG2 = {
  quantidadeFiscalMin: string;
  quantidadeFiscalMax: string;
};

export type RecebimentoClassificadoG2 = {
  formaPagamento: string;
  valor: string;
  valorFiscal: string;
  valorNaoFiscal: string;
  tipoRecebimento: "fiscal" | "nao_fiscal" | "misto";
};

export type CenarioPagamentoG2 =
  | "dinheiro_100"
  | "misto_com_dinheiro"
  | "sem_dinheiro";

function dinheiro(valor: string | number): string {
  return Number(valor).toFixed(2);
}

function centavos(valor: string): number {
  return Math.round(Number(valor) * 100);
}

function quantidade4(valor: string): number {
  return Number(Number(valor).toFixed(4));
}

export function normalizarFormaPagamentoG2(forma: string): string {
  return forma.trim();
}

export function formaEhDinheiroG2(forma: string): boolean {
  return normalizarFormaPagamentoG2(forma).toLowerCase() === "dinheiro";
}

export function cenarioPagamentoG2(pagamentos: readonly PagamentoComposicaoG2[]): CenarioPagamentoG2 {
  const temDinheiro = pagamentos.some((p) => formaEhDinheiroG2(p.formaPagamento));
  const temOutra = pagamentos.some((p) => !formaEhDinheiroG2(p.formaPagamento));
  if (temDinheiro && temOutra) return "misto_com_dinheiro";
  if (temDinheiro) return "dinheiro_100";
  return "sem_dinheiro";
}

export function campoClassificarVendaComoFiscalVisivel(
  pagamentos: readonly PagamentoComposicaoG2[],
): boolean {
  const cenario = cenarioPagamentoG2(pagamentos);
  return cenario === "dinheiro_100" || cenario === "misto_com_dinheiro";
}

/**
 * Faixa fiscal permitida pelos saldos, no mesmo recorte estrutural do CDS Sistemas.
 * mínimo = quantidade vendida − saldo gerencial, limitado a zero
 * máximo = menor valor entre quantidade vendida e saldo fiscal
 */
export function faixaFiscalPermitidaG2(
  quantidadeVendida: string,
  saldoFiscalDisponivel: string,
  saldoGerencialDisponivel: string,
): FaixaFiscalG2 {
  const vendida = quantidade4(quantidadeVendida);
  const fiscal = Math.max(0, quantidade4(saldoFiscalDisponivel));
  const gerencial = Math.max(0, quantidade4(saldoGerencialDisponivel));
  const minimo = Math.max(0, vendida - gerencial);
  const maximo = Math.min(vendida, fiscal);
  return {
    quantidadeFiscalMin: minimo.toFixed(4),
    quantidadeFiscalMax: maximo.toFixed(4),
  };
}

export function unidadePermiteQuantidadeFracionadaG2(unidade: string): boolean {
  return UNIDADES_FRACIONAVEIS.has(unidade.trim().toUpperCase());
}

export function quantidadeFiscalIntegraG2(unidade: string, quantidadeFiscal: string): boolean {
  if (unidadePermiteQuantidadeFracionadaG2(unidade)) return true;
  const qtd = quantidade4(quantidadeFiscal);
  if (qtd <= 0) return true;
  return Math.abs(qtd - Math.round(qtd)) <= 1e-6;
}

export function parcelaGerencialIntegralG2(quantidade: string, valorTotal: string): ParcelaVendaItem {
  return calcularParcelaItemVenda(quantidade, "0.0000", dinheiro(valorTotal));
}

/**
 * Política do dinheiro no CDS Gráfica.
 * 100% dinheiro desmarcado: gerencial, mesmo com F12 ON e estoque fiscal.
 * 100% dinheiro marcado: usa a parcela fiscal já limitada pelo estoque.
 * Misto marcado: usa a parcela fiscal limitada pelo estoque.
 * Misto desmarcado: preserva a composição da Etapa G.
 * Produto inteiro: no desmarcado, o dinheiro só completa o valor da unidade.
 */
export function aplicarPoliticaDinheiroG2(input: {
  pagamentos: readonly PagamentoComposicaoG2[];
  classificarVendaComoFiscal: boolean;
  quantidade: string;
  valorTotal: string;
  parcelaPersistida: ParcelaVendaItem;
}): {
  parcela: ParcelaVendaItem;
  politicaAplicada: "dinheiro_padrao_gerencial" | "checkbox_fiscal" | "parcela_persistida";
  lacunaMistoDesmarcado: boolean;
} {
  const cenario = cenarioPagamentoG2(input.pagamentos);
  if (cenario === "dinheiro_100" && input.classificarVendaComoFiscal !== true) {
    return {
      parcela: parcelaGerencialIntegralG2(input.quantidade, input.valorTotal),
      politicaAplicada: "dinheiro_padrao_gerencial",
      lacunaMistoDesmarcado: false,
    };
  }
  if (
    (cenario === "dinheiro_100" || cenario === "misto_com_dinheiro")
    && input.classificarVendaComoFiscal === true
  ) {
    return {
      parcela: input.parcelaPersistida,
      politicaAplicada: "checkbox_fiscal",
      lacunaMistoDesmarcado: false,
    };
  }
  return {
    parcela: input.parcelaPersistida,
    politicaAplicada: "parcela_persistida",
    lacunaMistoDesmarcado: cenario === "misto_com_dinheiro" && input.classificarVendaComoFiscal !== true,
  };
}

export function somarPagamentosEletronicosG2(pagamentos: readonly PagamentoComposicaoG2[]): string {
  const total = pagamentos
    .filter((pagamento) => !formaEhDinheiroG2(pagamento.formaPagamento))
    .reduce((acc, pagamento) => acc + centavos(pagamento.valor), 0);
  return (total / 100).toFixed(2);
}

export function somarPagamentosDinheiroG2(pagamentos: readonly PagamentoComposicaoG2[]): string {
  const total = pagamentos
    .filter((pagamento) => formaEhDinheiroG2(pagamento.formaPagamento))
    .reduce((acc, pagamento) => acc + centavos(pagamento.valor), 0);
  return (total / 100).toFixed(2);
}

/**
 * Parte do dinheiro usada para completar o valor fiscal.
 * No produto inteiro, o eletrônico pode não fechar a unidade; o dinheiro cobre o restante.
 */
export function dinheiroComplementoFiscalG2(
  pagamentos: readonly PagamentoComposicaoG2[],
  totalFiscal: string,
): string {
  const falta = Math.max(0, centavos(totalFiscal) - centavos(somarPagamentosEletronicosG2(pagamentos)));
  const dinheiroDisponivel = centavos(somarPagamentosDinheiroG2(pagamentos));
  return (Math.min(falta, dinheiroDisponivel) / 100).toFixed(2);
}

function montarRecebimentoG2(
  pagamento: PagamentoComposicaoG2,
  usado: number,
): RecebimentoClassificadoG2 {
  const disponivel = centavos(pagamento.valor);
  const valorFiscal = (usado / 100).toFixed(2);
  const valorNaoFiscal = ((disponivel - usado) / 100).toFixed(2);
  const tipoRecebimento = usado <= 0
    ? "nao_fiscal"
    : usado === disponivel
      ? "fiscal"
      : "misto";
  return {
    formaPagamento: pagamento.formaPagamento,
    valor: dinheiro(pagamento.valor),
    valorFiscal,
    valorNaoFiscal,
    tipoRecebimento,
  };
}

function classificarRecebimentosDinheiroPrimeiroG2(
  originais: readonly PagamentoComposicaoG2[],
  totalFiscal: string,
): RecebimentoClassificadoG2[] {
  let restante = centavos(totalFiscal);
  const fiscalPorIndice = originais.map(() => 0);

  originais.forEach((pagamento, indice) => {
    if (!formaEhDinheiroG2(pagamento.formaPagamento)) return;
    const disponivel = centavos(pagamento.valor);
    const usado = Math.max(0, Math.min(disponivel, restante));
    fiscalPorIndice[indice] = usado;
    restante -= usado;
  });

  originais.forEach((pagamento, indice) => {
    if (formaEhDinheiroG2(pagamento.formaPagamento)) return;
    const disponivel = centavos(pagamento.valor);
    const usado = Math.max(0, Math.min(disponivel, restante));
    fiscalPorIndice[indice] = usado;
    restante -= usado;
  });

  return originais.map((pagamento, indice) => montarRecebimentoG2(pagamento, fiscalPorIndice[indice] ?? 0));
}

function classificarRecebimentosEletronicoPrimeiroG2(
  originais: readonly PagamentoComposicaoG2[],
  totalFiscal: string,
): RecebimentoClassificadoG2[] {
  let restante = centavos(totalFiscal);
  const fiscalPorIndice = originais.map(() => 0);

  originais.forEach((pagamento, indice) => {
    if (formaEhDinheiroG2(pagamento.formaPagamento)) return;
    const disponivel = centavos(pagamento.valor);
    const usado = Math.max(0, Math.min(disponivel, restante));
    fiscalPorIndice[indice] = usado;
    restante -= usado;
  });

  originais.forEach((pagamento, indice) => {
    if (!formaEhDinheiroG2(pagamento.formaPagamento)) return;
    const disponivel = centavos(pagamento.valor);
    const usado = Math.max(0, Math.min(disponivel, restante));
    fiscalPorIndice[indice] = usado;
    restante -= usado;
  });

  return originais.map((pagamento, indice) => montarRecebimentoG2(pagamento, fiscalPorIndice[indice] ?? 0));
}

/**
 * A ordem de digitação não altera a classificação.
 * Marcado no misto: dinheiro entra integralmente no fiscal; o eletrônico cobre o restante.
 * Desmarcado no misto: eletrônico primeiro; dinheiro só completa o fiscal restante.
 * Em ambos, o fiscal é preenchido primeiro e o excedente permanece gerencial.
 */
export function classificarRecebimentosG2(
  originais: readonly PagamentoComposicaoG2[],
  totalFiscal: string,
  opcoes?: { classificarVendaComoFiscal?: boolean },
): RecebimentoClassificadoG2[] {
  const misto = cenarioPagamentoG2(originais) === "misto_com_dinheiro";
  if (misto && opcoes?.classificarVendaComoFiscal !== true) {
    return classificarRecebimentosEletronicoPrimeiroG2(originais, totalFiscal);
  }
  if (misto && opcoes?.classificarVendaComoFiscal === true) {
    return classificarRecebimentosDinheiroPrimeiroG2(originais, totalFiscal);
  }
  return classificarRecebimentosEletronicoPrimeiroG2(originais, totalFiscal);
}
