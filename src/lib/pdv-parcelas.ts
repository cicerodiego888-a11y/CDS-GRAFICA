/**
 * CG-PRODUTO-01 — Parcelas fiscal/gerencial por item de venda PDV.
 *
 * Uma mesma linha vendida pode consumir os dois estoques do produto:
 * a parcela fiscal é a quantidade que saiu do Estoque Fiscal (livro fiscal)
 * e a parcela gerencial é o restante. A soma das parcelas é exatamente a
 * quantidade e o valor vendidos — nunca há terceiro estoque.
 *
 * O rateio de valor é proporcional à quantidade, com arredondamento
 * half-up em centavos; a parcela gerencial absorve o resto, garantindo
 * valorFiscal + valorNaoFiscal = valorTotal da linha.
 */

const ESCALA_QTD = BigInt(10000);
const ESCALA_CENT = BigInt(100);

export type ParcelaVendaItem = Readonly<{
  quantidadeFiscal: string;
  quantidadeNaoFiscal: string;
  valorFiscal: string;
  valorNaoFiscal: string;
}>;

export class ErroParcelaVenda extends Error {
  codigo: string;
  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroParcelaVenda";
    this.codigo = codigo;
  }
}

function decimal4(valor: string, campo: string): bigint {
  const texto = String(valor).trim();
  const negativo = texto.startsWith("-");
  const limpo = negativo ? texto.slice(1) : texto;
  if (!/^\d+(?:\.\d+)?$/.test(limpo)) {
    throw new ErroParcelaVenda("PARCELA_INVALIDA", `${campo} inválida.`);
  }
  const [inteiro, frac = ""] = limpo.split(".");
  const escalado = BigInt(inteiro) * ESCALA_QTD + BigInt((frac + "0000").slice(0, 4));
  return negativo ? -escalado : escalado;
}

function formatarDecimal4(valor: bigint): string {
  const negativo = valor < BigInt(0);
  const absoluto = negativo ? -valor : valor;
  const inteiro = absoluto / ESCALA_QTD;
  const frac = (absoluto % ESCALA_QTD).toString().padStart(4, "0");
  return `${negativo ? "-" : ""}${inteiro}.${frac}`;
}

/** Aceita "30.00", "30", "30.5" → centavos. Rejeita negativo/lixo. */
function centavosDeValor(valor: string, campo: string): bigint {
  const texto = String(valor).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) {
    throw new ErroParcelaVenda("PARCELA_INVALIDA", `${campo} inválida.`);
  }
  const [inteiro, frac = ""] = texto.split(".");
  return BigInt(inteiro) * ESCALA_CENT + BigInt((frac + "00").slice(0, 2));
}

function formatarCentavos(valor: bigint): string {
  if (valor < BigInt(0)) {
    throw new ErroParcelaVenda("PARCELA_INVALIDA", "Valor de parcela negativo.");
  }
  const inteiro = valor / ESCALA_CENT;
  const cents = (valor % ESCALA_CENT).toString().padStart(2, "0");
  return `${inteiro}.${cents}`;
}

/**
 * Calcula a parcela de uma linha de venda.
 * @param quantidade quantidade total vendida da linha (decimal, > 0)
 * @param quantidadeFiscal quantidade da linha que saiu do estoque fiscal (0..quantidade)
 * @param valorTotal subtotal da linha em centavos (money "0.00")
 */
export function calcularParcelaItemVenda(
  quantidade: string,
  quantidadeFiscal: string,
  valorTotal: string,
): ParcelaVendaItem {
  const qtdTotal = decimal4(quantidade, "Quantidade vendida");
  const qtdFiscal = decimal4(quantidadeFiscal, "Quantidade fiscal");
  const totalCent = centavosDeValor(valorTotal, "Valor total da linha");

  if (qtdTotal <= BigInt(0)) {
    throw new ErroParcelaVenda("PARCELA_INVALIDA", "Quantidade vendida deve ser positiva.");
  }
  if (qtdFiscal < BigInt(0) || qtdFiscal > qtdTotal) {
    throw new ErroParcelaVenda(
      "PARCELA_INVALIDA",
      "Quantidade fiscal fora da faixa 0..quantidade vendida.",
    );
  }

  const qtdNaoFiscal = qtdTotal - qtdFiscal;

  // Rateio proporcional em centavos: vf = round_half_up(total * qf / qt).
  // vnf = total - vf garante soma exata; a gerencial absorve o arredondamento.
  let valorFiscalCent: bigint;
  if (qtdFiscal === BigInt(0)) {
    valorFiscalCent = BigInt(0);
  } else if (qtdFiscal === qtdTotal) {
    valorFiscalCent = totalCent;
  } else {
    const numerador = totalCent * qtdFiscal;
    // round_half_up exato: floor((2a + b) / 2b)
    valorFiscalCent = (BigInt(2) * numerador + qtdTotal) / (BigInt(2) * qtdTotal);
    if (valorFiscalCent < BigInt(0) || valorFiscalCent > totalCent) {
      throw new ErroParcelaVenda("PARCELA_INVALIDA", "Rateio fiscal fora do valor da linha.");
    }
  }
  const valorNaoFiscalCent = totalCent - valorFiscalCent;

  return Object.freeze({
    quantidadeFiscal: formatarDecimal4(qtdFiscal),
    quantidadeNaoFiscal: formatarDecimal4(qtdNaoFiscal),
    valorFiscal: formatarCentavos(valorFiscalCent),
    valorNaoFiscal: formatarCentavos(valorNaoFiscalCent),
  });
}

/**
 * Distribui a quantidade fiscal total de cada produto entre as linhas do
 * carrinho (produtos repetidos recebem a parcela na ordem das linhas,
 * esgotando o estoque fiscal antes de passar ao gerencial).
 * Retorna Map<índiceDaLinha, quantidadeFiscal decimal4>.
 */
export function alocarQuantidadeFiscalPorLinha(
  linhas: readonly { produtoId: number; quantidade: string }[],
  fiscalPorProduto: ReadonlyMap<number, bigint>,
): Map<number, string> {
  const restante = new Map<number, bigint>();
  for (const [produtoId, qtd] of fiscalPorProduto) {
    if (qtd > BigInt(0)) restante.set(produtoId, qtd);
  }

  const alocacao = new Map<number, string>();
  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i];
    const disp = restante.get(linha.produtoId) ?? BigInt(0);
    const qtdLinha = decimal4(linha.quantidade, "Quantidade da linha");
    const fiscalLinha = disp < qtdLinha ? disp : qtdLinha;
    if (fiscalLinha > BigInt(0)) {
      alocacao.set(i, formatarDecimal4(fiscalLinha));
      restante.set(linha.produtoId, disp - fiscalLinha);
    }
  }
  return alocacao;
}

/** decimal4 → bigint escalado (×10000). Rejeita lixo/negativo. */
export function quantidade4BigInt(valor: string, campo = "Quantidade"): bigint {
  const texto = String(valor).trim();
  const negativo = texto.startsWith("-");
  const limpo = negativo ? texto.slice(1) : texto;
  if (!/^\d+(?:\.\d+)?$/.test(limpo)) {
    throw new ErroParcelaVenda("PARCELA_INVALIDA", `${campo} inválida.`);
  }
  const [inteiro, frac = ""] = limpo.split(".");
  const escalado = BigInt(inteiro) * ESCALA_QTD + BigInt((frac + "0000").slice(0, 4));
  return negativo ? -escalado : escalado;
}

/**
 * Rateio half-up em centavos de um valor proporcional a uma fração da
 * quantidade — usado para valorSemEstoque dentro da parcela fiscal.
 */
export function ratearValorSemEstoque(
  valorTotal: string,
  quantidadeTotal: string,
  quantidadeParcial: string,
): string {
  const totalCent = centavosDeValor(valorTotal, "Valor total da linha");
  const qtdTotal = decimal4(quantidadeTotal, "Quantidade vendida");
  const qtdParcial = decimal4(quantidadeParcial, "Quantidade sem estoque");
  if (qtdTotal <= BigInt(0) || qtdParcial <= BigInt(0) || qtdParcial > qtdTotal) {
    return "0.00";
  }
  const centavos = (BigInt(2) * totalCent * qtdParcial + qtdTotal) / (BigInt(2) * qtdTotal);
  return formatarCentavos(centavos);
}

/** Soma dos valores fiscais das parcelas (centavos). */
export function somarValorFiscalParcelas(
  parcelas: Iterable<Pick<ParcelaVendaItem, "valorFiscal">>,
): bigint {
  let total = BigInt(0);
  for (const p of parcelas) {
    total += centavosDeValor(p.valorFiscal, "valorFiscal");
  }
  return total;
}
