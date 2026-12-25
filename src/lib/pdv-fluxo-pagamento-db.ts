/**
 * Prévia do fluxo A/B no servidor. Não persiste venda nem baixa estoque.
 */

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { empresas, itens, pdvTerminais } from "@/db/schema";
import { consultarContextoF12Pdv } from "@/lib/f12-politica-db";
import { centavosDeDecimal, formatarCentavos } from "@/lib/pagamentos/core";
import { calcularCarrinhoPdv } from "@/lib/pdv-carrinho";
import { repositorioCarrinhoPdvDb } from "@/lib/pdv-carrinho-db";
import { vendaDinheiroPadraoGerencialPdv } from "@/lib/pdv-classificacao-fiscal";
import { planejarBaixasPorOrigem } from "@/lib/pdv-estoque-origem";
import {
  decidirFluxoRecebimentosAB,
  etapaRecebimentoAtual,
  saldoEtapaRecebimento,
  somarCobertura,
  validarSequenciaRecebimentosAB,
  type EtapaRecebimentoPdv,
  type FluxoRecebimentosAB,
} from "@/lib/pdv-fluxo-pagamento";
import { dividirPagamentosFiscalPrimeiro } from "@/lib/pdv-pagamento-divisao";
import {
  alocarQuantidadeFiscalPorLinha,
  calcularParcelaItemVenda,
  quantidade4BigInt,
  somarValorFiscalParcelas,
} from "@/lib/pdv-parcelas";
import {
  ErroPdvFinalizacao,
  normalizarFormaPagamentoPdv,
} from "@/lib/pdv-venda-finalizar";

export type FluxoPagamentoPdvPreview = {
  total: string;
  valorFiscal: string;
  valorNaoFiscal: string;
  fluxo: FluxoRecebimentosAB;
  etapaAtual: EtapaRecebimentoPdv;
  saldoEtapa: string;
  cobertoFiscal: string;
  cobertoNaoFiscal: string;
  proximaAcao: "receber_fiscal" | "receber_nao_fiscal" | "confirmar_recebimento_a" | "confirmar_recebimento_b" | "finalizar";
};

function parseTerminalId(valor: unknown): number {
  const id = typeof valor === "number" ? valor : typeof valor === "string" && /^\d+$/.test(valor.trim()) ? Number(valor.trim()) : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvFinalizacao("TERMINAL_INVALIDO", "terminalId inválido.");
  }
  return id;
}

function parsePagamentosPreview(pagamentosRaw: unknown): { formaPagamento: string; valor: string }[] {
  if (pagamentosRaw == null) return [];
  if (!Array.isArray(pagamentosRaw)) {
    throw new ErroPdvFinalizacao("PAGAMENTO_INVALIDO", "Pagamento inválido.");
  }
  return pagamentosRaw.map((raw) => {
    if (!raw || typeof raw !== "object") {
      throw new ErroPdvFinalizacao("PAGAMENTO_INVALIDO", "Pagamento inválido.");
    }
    const p = raw as { formaPagamento?: unknown; forma?: unknown; valor?: unknown };
    const formaPagamento = normalizarFormaPagamentoPdv(p.formaPagamento ?? p.forma);
    let valorCentavos: bigint;
    try {
      valorCentavos = centavosDeDecimal(typeof p.valor === "number" ? p.valor.toFixed(2) : p.valor);
    } catch {
      throw new ErroPdvFinalizacao("VALOR_PAGAMENTO_INVALIDO", "Valor de pagamento inválido.");
    }
    if (valorCentavos <= BigInt(0)) {
      throw new ErroPdvFinalizacao("VALOR_PAGAMENTO_INVALIDO", "Valor de pagamento inválido.");
    }
    return { formaPagamento, valor: formatarCentavos(valorCentavos) };
  });
}

export async function preverFluxoPagamentoPdv(input: {
  empresaId: number;
  terminalId: unknown;
  itens: unknown;
  pagamentos?: unknown;
  classificarVendaComoFiscal?: unknown;
}): Promise<FluxoPagamentoPdvPreview> {
  const terminalId = parseTerminalId(input.terminalId);
  const contexto = await consultarContextoF12Pdv(input.empresaId, terminalId);
  if (contexto.estado.ativo !== true && contexto.estado.ativo !== false) {
    throw new ErroPdvFinalizacao(
      "F12_NAO_CONFIGURADO",
      "F12 não configurado. Um administrador deve definir o modo F/G antes de finalizar a venda.",
    );
  }
  const f12Ativo = contexto.estado.ativo === true;

  const [terminal] = await db
    .select({ id: pdvTerminais.id, ativo: pdvTerminais.ativo })
    .from(pdvTerminais)
    .where(and(eq(pdvTerminais.id, terminalId), eq(pdvTerminais.empresaId, input.empresaId)))
    .limit(1);
  if (!terminal?.ativo) {
    throw new ErroPdvFinalizacao("TERMINAL_INATIVO", "Terminal inativo. Não é possível finalizar a venda.");
  }

  const carrinho = await calcularCarrinhoPdv(repositorioCarrinhoPdvDb(), {
    empresaId: input.empresaId,
    itens: input.itens,
  });
  const pagamentos = parsePagamentosPreview(input.pagamentos);
  const somaPagamentos = pagamentos.reduce((acc, pagamento) => acc + centavosDeDecimal(pagamento.valor), BigInt(0));
  if (somaPagamentos > centavosDeDecimal(carrinho.total)) {
    throw new ErroPdvFinalizacao("PAGAMENTOS_DIVERGENTES", "O total recebido ultrapassa o total da venda.");
  }

  const classificarVendaComoFiscal = input.classificarVendaComoFiscal === true;
  const vendaGerencialDinheiro = vendaDinheiroPadraoGerencialPdv({
    f12Ativo,
    pagamentos,
    classificarVendaComoFiscal,
  });

  const itemIds = [...new Set(carrinho.itens.map((linha) => linha.produtoId))];
  const rowsItens = itemIds.length === 0
    ? []
    : await db
      .select({ id: itens.id })
      .from(itens)
      .where(and(eq(itens.empresaId, input.empresaId), inArray(itens.id, itemIds)));
  if (rowsItens.length !== itemIds.length) {
    throw new ErroPdvFinalizacao("PRODUTO_INDISPONIVEL", "Produto indisponível.");
  }

  const [empresa] = await db
    .select({ config: empresas.config })
    .from(empresas)
    .where(eq(empresas.id, input.empresaId))
    .limit(1);
  const permitirEstoqueNegativo = empresa?.config?.estoqueNegativo === true;

  const planosEstoque = await db.transaction(async (tx) =>
    planejarBaixasPorOrigem(
      tx,
      input.empresaId,
      carrinho.itens.map((linha) => ({
        ...linha,
        livroPrioritario: f12Ativo ? "fiscal" : "gerencial",
        livroObrigatorio: vendaGerencialDinheiro ? "gerencial" : undefined,
      })),
      { permitirSemCobertura: permitirEstoqueNegativo },
    ),
  );

  const quantidadePorProduto = new Map<number, bigint>();
  for (const linha of carrinho.itens) {
    if (linha.origemCatalogo === "servico_grafico") continue;
    const atual = quantidadePorProduto.get(linha.produtoId) ?? BigInt(0);
    quantidadePorProduto.set(linha.produtoId, atual + quantidade4BigInt(linha.quantidade, "Quantidade vendida"));
  }
  const cobertaPorProduto = new Map<number, bigint>();
  const fiscalCobertaPorProduto = new Map<number, bigint>();
  for (const plano of planosEstoque) {
    cobertaPorProduto.set(plano.produtoId, (cobertaPorProduto.get(plano.produtoId) ?? BigInt(0)) + plano.quantidade);
    if (plano.livro === "fiscal") {
      fiscalCobertaPorProduto.set(
        plano.produtoId,
        (fiscalCobertaPorProduto.get(plano.produtoId) ?? BigInt(0)) + plano.quantidade,
      );
    }
  }
  const naoCobertaPorProduto = new Map<number, bigint>();
  for (const [produtoId, quantidade] of quantidadePorProduto) {
    const naoCoberta = quantidade - (cobertaPorProduto.get(produtoId) ?? BigInt(0));
    if (naoCoberta > BigInt(0)) naoCobertaPorProduto.set(produtoId, naoCoberta);
  }
  const fiscalPorProduto = new Map<number, bigint>(fiscalCobertaPorProduto);
  if (!vendaGerencialDinheiro) {
    for (const [produtoId, qtd] of naoCobertaPorProduto) {
      fiscalPorProduto.set(produtoId, (fiscalPorProduto.get(produtoId) ?? BigInt(0)) + qtd);
    }
  }
  const fiscalPorLinha = alocarQuantidadeFiscalPorLinha(
    carrinho.itens.map((linha) => ({ produtoId: linha.produtoId, quantidade: linha.quantidade })),
    fiscalPorProduto,
  );
  const parcelasPorLinha = carrinho.itens.map((linha, indice) =>
    calcularParcelaItemVenda(linha.quantidade, fiscalPorLinha.get(indice) ?? "0.0000", linha.subtotal),
  );
  const valorFiscalTotalCent = somarValorFiscalParcelas(parcelasPorLinha);
  const valorTotalCent = centavosDeDecimal(carrinho.total);
  const valorFiscal = formatarCentavos(valorFiscalTotalCent);
  const valorNaoFiscal = formatarCentavos(valorTotalCent - valorFiscalTotalCent);
  const fluxoVendaFiscal = f12Ativo && !vendaGerencialDinheiro && valorFiscalTotalCent > BigInt(0);
  const fluxo = decidirFluxoRecebimentosAB(valorFiscal, valorNaoFiscal, {
    fluxoVendaFiscal,
    totalComercial: carrinho.total,
  });

  const sequencia = validarSequenciaRecebimentosAB(pagamentos, fluxo.valorA, fluxo.valorB);
  if (!sequencia.ok) {
    throw new ErroPdvFinalizacao("PAGAMENTOS_DIVERGENTES", sequencia.erro);
  }
  const divididos = pagamentos.length > 0
    ? dividirPagamentosFiscalPrimeiro(pagamentos, fluxo.abrirA ? fluxo.valorA : "0.00")
    : [];
  const cobertoFiscal = somarCobertura(divididos.map((pagamento) => pagamento.valorFiscal));
  const cobertoNaoFiscal = somarCobertura(divididos.map((pagamento) => pagamento.valorNaoFiscal));
  const etapaAtual = etapaRecebimentoAtual({ fluxo, cobertoFiscal, cobertoNaoFiscal });
  const saldoEtapa = saldoEtapaRecebimento({ fluxo, etapa: etapaAtual, cobertoFiscal, cobertoNaoFiscal });
  const comercialFechado = somaPagamentos === centavosDeDecimal(carrinho.total);
  const proximaAcao = !comercialFechado
    ? (etapaAtual === "A" ? "receber_fiscal" : "receber_nao_fiscal")
    : fluxo.abrirA
      ? "confirmar_recebimento_a"
      : fluxo.abrirB
        ? "confirmar_recebimento_b"
        : "finalizar";

  return {
    total: carrinho.total,
    valorFiscal: fluxo.valorA,
    valorNaoFiscal: fluxo.valorB,
    fluxo,
    etapaAtual,
    saldoEtapa,
    cobertoFiscal,
    cobertoNaoFiscal,
    proximaAcao,
  };
}
