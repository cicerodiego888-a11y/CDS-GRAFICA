/**
 * Divisão do recebimento PDV: primeiro cobre o fiscal, depois o gerencial.
 * Sem dinheiro misto, a ordem de digitação só define a sequência da cobertura.
 * No misto, a política já aprovada permanece: desmarcado usa eletrônico primeiro;
 * marcado usa dinheiro primeiro. Em todos os casos o excedente fica gerencial.
 */

export type PagamentoDivisaoEntrada = {
  formaPagamento: string;
  valor: string;
};

export type PagamentoDivididoPdv = {
  formaPagamento: string;
  valor: string;
  valorFiscal: string;
  valorNaoFiscal: string;
};

export type CobrancaDivididaPdv = {
  formaPagamento: string;
  valor: string;
  valorFiscal: string;
  valorNaoFiscal: string;
  parcela: "fiscal" | "gerencial";
  pagamentoIndice: number;
};

function centavos(valor: string): number {
  const texto = String(valor).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) {
    throw new Error("Valor de pagamento inválido para divisão fiscal.");
  }
  const [inteiro, frac = ""] = texto.split(".");
  return Number(inteiro) * 100 + Number((frac + "00").slice(0, 2));
}

function dinheiro(centavosValor: number): string {
  return (centavosValor / 100).toFixed(2);
}

function formaEhDinheiro(forma: string): boolean {
  return forma.trim().toLowerCase() === "dinheiro";
}

function montar(
  pagamento: PagamentoDivisaoEntrada,
  valorFiscalCent: number,
): PagamentoDivididoPdv {
  const valor = centavos(pagamento.valor);
  return {
    formaPagamento: pagamento.formaPagamento,
    valor: dinheiro(valor),
    valorFiscal: dinheiro(valorFiscalCent),
    valorNaoFiscal: dinheiro(valor - valorFiscalCent),
  };
}

function cobrirNaOrdem(
  pagamentos: readonly PagamentoDivisaoEntrada[],
  totalFiscal: string,
  aceita: (pagamento: PagamentoDivisaoEntrada) => boolean,
  fiscalPorIndice: number[],
  restanteInicial: number,
): number {
  let restante = restanteInicial;
  pagamentos.forEach((pagamento, indice) => {
    if (!aceita(pagamento)) return;
    const usado = Math.max(0, Math.min(centavos(pagamento.valor), restante));
    fiscalPorIndice[indice] = usado;
    restante -= usado;
  });
  return restante;
}

export function dividirPagamentosFiscalPrimeiro(
  pagamentos: readonly PagamentoDivisaoEntrada[],
  totalFiscal: string,
): PagamentoDivididoPdv[] {
  const fiscalPorIndice = pagamentos.map(() => 0);
  cobrirNaOrdem(pagamentos, totalFiscal, () => true, fiscalPorIndice, Math.max(0, centavos(totalFiscal)));
  return pagamentos.map((pagamento, indice) => montar(pagamento, fiscalPorIndice[indice] ?? 0));
}

export function expandirCobrancasDivididasPdv(
  divididos: readonly PagamentoDivididoPdv[],
): CobrancaDivididaPdv[] {
  const cobrancas: CobrancaDivididaPdv[] = [];
  divididos.forEach((pagamento, pagamentoIndice) => {
    if (centavos(pagamento.valorFiscal) > 0) {
      cobrancas.push({
        formaPagamento: pagamento.formaPagamento,
        valor: pagamento.valorFiscal,
        valorFiscal: pagamento.valorFiscal,
        valorNaoFiscal: "0.00",
        parcela: "fiscal",
        pagamentoIndice,
      });
    }
    if (centavos(pagamento.valorNaoFiscal) > 0) {
      cobrancas.push({
        formaPagamento: pagamento.formaPagamento,
        valor: pagamento.valorNaoFiscal,
        valorFiscal: "0.00",
        valorNaoFiscal: pagamento.valorNaoFiscal,
        parcela: "gerencial",
        pagamentoIndice,
      });
    }
  });
  return cobrancas;
}

export function dividirPagamentosPdv(
  pagamentos: readonly PagamentoDivisaoEntrada[],
  totalFiscal: string,
  classificarVendaComoFiscal = false,
): PagamentoDivididoPdv[] {
  const temDinheiro = pagamentos.some((pagamento) => formaEhDinheiro(pagamento.formaPagamento));
  const temOutra = pagamentos.some((pagamento) => !formaEhDinheiro(pagamento.formaPagamento));
  const misto = temDinheiro && temOutra;
  if (!misto) {
    return dividirPagamentosFiscalPrimeiro(pagamentos, totalFiscal);
  }

  const fiscalPorIndice = pagamentos.map(() => 0);
  let restante = Math.max(0, centavos(totalFiscal));
  if (classificarVendaComoFiscal) {
    restante = cobrirNaOrdem(pagamentos, totalFiscal, (pagamento) => formaEhDinheiro(pagamento.formaPagamento), fiscalPorIndice, restante);
    cobrirNaOrdem(pagamentos, totalFiscal, (pagamento) => !formaEhDinheiro(pagamento.formaPagamento), fiscalPorIndice, restante);
  } else {
    restante = cobrirNaOrdem(pagamentos, totalFiscal, (pagamento) => !formaEhDinheiro(pagamento.formaPagamento), fiscalPorIndice, restante);
    cobrirNaOrdem(pagamentos, totalFiscal, (pagamento) => formaEhDinheiro(pagamento.formaPagamento), fiscalPorIndice, restante);
  }
  return pagamentos.map((pagamento, indice) => montar(pagamento, fiscalPorIndice[indice] ?? 0));
}
