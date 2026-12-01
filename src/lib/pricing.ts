import type { RegraPreco, DetalheCalculo, FaixaPreco } from "@/db/schema";

export type EntradaCalculo = {
  quantidade: number;
  largura?: number | null; // metros
  altura?: number | null; // metros
  precoManual?: number | null;
  custoComposicao?: number | null; // custo calculado via ficha técnica
};

export type ResultadoCalculo = {
  precoUnitario: number;
  total: number;
  detalhe: DetalheCalculo;
  exigeJustificativa: boolean;
};

function arredondarCima(valor: number, passo?: number) {
  if (!passo || passo <= 0) return valor;
  return Math.ceil(valor / passo - 1e-9) * passo;
}

function r2(v: number) {
  return Math.round(v * 100) / 100;
}

function faixaPara(qtd: number, faixas: FaixaPreco[] | undefined): FaixaPreco | undefined {
  if (!faixas?.length) return undefined;
  const ordenadas = [...faixas].sort((a, b) => a.ateQtd - b.ateQtd);
  return ordenadas.find((f) => qtd <= f.ateQtd) ?? ordenadas[ordenadas.length - 1];
}

/**
 * Motor parametrizável de formação de preços.
 * Cada item possui sua RegraPreco; o motor interpreta a modalidade sem
 * necessidade de programar regra específica por produto.
 */
export function calcularPreco(regra: RegraPreco, precoBasePadrao: number, entrada: EntradaCalculo): ResultadoCalculo {
  const qtdMin = regra.quantidadeMinima ?? 0;
  const quantidade = Math.max(entrada.quantidade || 0, qtdMin > 0 ? qtdMin : 0) || 1;
  const precoBase = regra.precoBase ?? precoBasePadrao ?? 0;
  const detalhe: DetalheCalculo = { modalidade: regra.modalidade };
  let precoUnitario = 0;
  let exigeJustificativa = false;

  switch (regra.modalidade) {
    case "fixo": {
      // valor fixo por serviço, independe de quantidade
      precoUnitario = quantidade > 0 ? precoBase / quantidade : precoBase;
      detalhe.precoAplicado = precoBase;
      detalhe.observacao = "Preço fixo por serviço";
      break;
    }
    case "unidade": {
      precoUnitario = precoBase;
      detalhe.precoAplicado = precoBase;
      break;
    }
    case "faixa": {
      const faixa = faixaPara(quantidade, regra.faixas);
      precoUnitario = faixa?.preco ?? precoBase;
      detalhe.faixaAplicada = faixa;
      detalhe.precoAplicado = precoUnitario;
      break;
    }
    case "medida_m2": {
      const largura = arredondarCima(entrada.largura ?? 0, regra.arredondarMedida);
      const altura = arredondarCima(entrada.altura ?? 0, regra.arredondarMedida);
      const areaUnitaria = largura * altura;
      const areaFaturavel = Math.max(areaUnitaria, regra.areaMinima ?? 0);
      precoUnitario = areaFaturavel * precoBase;
      detalhe.largura = largura;
      detalhe.altura = altura;
      detalhe.areaUnitaria = r2(areaUnitaria * 100) / 100;
      detalhe.areaFaturavel = areaFaturavel;
      detalhe.precoAplicado = precoBase;
      detalhe.observacao = `${areaFaturavel.toFixed(3)} m² × R$ ${precoBase.toFixed(2)}/m²`;
      break;
    }
    case "medida_linear": {
      const largura = arredondarCima(entrada.largura ?? 0, regra.arredondarMedida);
      precoUnitario = largura * precoBase;
      detalhe.largura = largura;
      detalhe.precoAplicado = precoBase;
      detalhe.observacao = `${largura.toFixed(2)} m × R$ ${precoBase.toFixed(2)}/m`;
      break;
    }
    case "composicao": {
      const custo = entrada.custoComposicao ?? 0;
      const margem = regra.margemLucro ?? 0;
      const perda = regra.perdaTecnica ?? 0;
      const custoComPerda = custo * (1 + perda / 100);
      precoUnitario = custoComPerda * (1 + margem / 100);
      if (precoUnitario <= 0) precoUnitario = precoBase;
      detalhe.precoAplicado = precoUnitario;
      detalhe.observacao = `Custo R$ ${custo.toFixed(2)} + perda ${perda}% + margem ${margem}%`;
      break;
    }
    case "manual":
    case "sob_consulta": {
      precoUnitario = entrada.precoManual ?? precoBase;
      exigeJustificativa = true;
      detalhe.precoAplicado = precoUnitario;
      detalhe.observacao = regra.modalidade === "sob_consulta" ? "Preço sob consulta definido pelo operador" : "Preço definido manualmente";
      break;
    }
  }

  // Preço manual sobrescreve o calculado (com justificativa obrigatória)
  if (entrada.precoManual != null && entrada.precoManual > 0 && regra.modalidade !== "manual" && regra.modalidade !== "sob_consulta") {
    precoUnitario = entrada.precoManual;
    exigeJustificativa = true;
    detalhe.observacao = `${detalhe.observacao ?? ""} • Preço manual aplicado`.trim();
  }

  let total = precoUnitario * quantidade;
  if (regra.precoMinimo && total < regra.precoMinimo) {
    total = regra.precoMinimo;
    detalhe.precoMinimoAplicado = true;
    precoUnitario = total / quantidade;
  }

  return { precoUnitario: r2(precoUnitario), total: r2(total), detalhe, exigeJustificativa };
}

export const MODALIDADES: { valor: RegraPreco["modalidade"]; nome: string; exemplo: string }[] = [
  { valor: "fixo", nome: "Preço fixo", exemplo: "R$ 50 por serviço" },
  { valor: "unidade", nome: "Por unidade", exemplo: "R$ 2 por cartão" },
  { valor: "faixa", nome: "Por faixa de quantidade", exemplo: "Preço cai conforme a quantidade" },
  { valor: "medida_m2", nome: "Por medida (m²)", exemplo: "R$ 150 por m²" },
  { valor: "medida_linear", nome: "Por metro linear", exemplo: "R$ 20 por metro" },
  { valor: "composicao", nome: "Composição (custo + margem)", exemplo: "Material + impressão + acabamento" },
  { valor: "manual", nome: "Por demanda (manual)", exemplo: "Valor definido pelo operador" },
  { valor: "sob_consulta", nome: "Sob consulta", exemplo: "Exige orçamento" },
];

export const UNIDADES = ["un", "pct", "folha", "m", "m²", "cm", "kg", "l", "h", "serv", "milheiro"];
