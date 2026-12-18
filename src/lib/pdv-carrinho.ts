/**
 * CG-PDV-08 — Motor de cálculo comercial do carrinho (sem persistir venda/estoque).
 * Preço/descrição/totais sempre do servidor. Empresa só da sessão.
 */

import { formatarCentavos } from "./pagamentos/core.ts";
import {
  classificarItemParaPdv,
  itemElegivelPdv,
  type OrigemCatalogoPdv,
} from "./pdv-produtos.ts";

const ZERO = BigInt(0);
const CEM = BigInt(100);
const ESCALA_QTD = BigInt(10_000); // numeric(14,4)
const LIMITE_CENTAVOS = BigInt("99999999999999");
const LIMITE_QTD_NUMERADOR = BigInt("999999999999999999"); // 14+4 dígitos

export type ProdutoCarrinhoRow = {
  id: number;
  nome: string;
  descricao: string | null;
  codigo: string;
  unidadeComercial: string;
  /** Decimal string numeric(14,2) — fonte `itens.preco_venda`. */
  precoVenda: string;
  produtoRevenda: boolean;
  tipo: string;
  ativo: boolean;
  permiteVendaDireta: boolean;
  /** Só para físico/papelaria; serviços sempre null no adapter. */
  saldoGerencial: string | null;
};

export type RepositorioCarrinhoPdv = {
  buscarProdutosPorIds(
    empresaId: number,
    ids: number[],
  ): Promise<ProdutoCarrinhoRow[]>;
};

export type ItemCarrinhoCalculado = {
  produtoId: number;
  codigo: string;
  descricao: string;
  unidade: string;
  quantidade: string;
  precoUnitario: string;
  subtotal: string;
  origemCatalogo: OrigemCatalogoPdv;
  saldoGerencial: string | null;
};

export type CarrinhoCalculado = {
  itens: ItemCarrinhoCalculado[];
  total: string;
};

export class ErroPdvCarrinho extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPdvCarrinho";
    this.codigo = codigo;
  }
}

/** Converte decimal monetário (0 permitido) para centavos — espelha numeric(14,2). */
export function centavosDePrecoUnitario(valor: unknown): bigint {
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor < 0) {
      throw new ErroPdvCarrinho("PRECO_INVALIDO", "Preço de venda inválido no cadastro.");
    }
    valor = valor.toFixed(2);
  }
  if (typeof valor !== "string") {
    throw new ErroPdvCarrinho("PRECO_INVALIDO", "Preço de venda inválido no cadastro.");
  }
  const t = valor.trim();
  if (!/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.test(t)) {
    throw new ErroPdvCarrinho("PRECO_INVALIDO", "Preço de venda inválido no cadastro.");
  }
  const [inteiro, frac = ""] = t.split(".");
  const centavos = BigInt(inteiro) * CEM + BigInt((frac + "00").slice(0, 2));
  if (centavos < ZERO || centavos > LIMITE_CENTAVOS) {
    throw new ErroPdvCarrinho("PRECO_INVALIDO", "Preço fora da precisão numeric(14,2).");
  }
  return centavos;
}

/**
 * Quantidade positiva com no máximo 4 casas (numeric(14,4) do projeto).
 * Retorna numerador na escala 10^4.
 */
export function parseQuantidadeCarrinho(valor: unknown): { numerador: bigint; texto: string } {
  let raw: string;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor) || valor <= 0) {
      throw new ErroPdvCarrinho("QUANTIDADE_INVALIDA", "Quantidade deve ser positiva.");
    }
    raw = String(valor);
  } else if (typeof valor === "string") {
    raw = valor.trim().replace(",", ".");
  } else {
    throw new ErroPdvCarrinho("QUANTIDADE_INVALIDA", "Quantidade inválida.");
  }
  if (!/^(0|[1-9]\d*)(?:\.(\d{1,4}))?$/.test(raw) || raw === "0" || /^0\.0+$/.test(raw)) {
    throw new ErroPdvCarrinho(
      "QUANTIDADE_INVALIDA",
      "Quantidade deve ser positiva com no máximo 4 casas decimais.",
    );
  }
  const [inteiro, frac = ""] = raw.split(".");
  const numerador = BigInt(inteiro) * ESCALA_QTD + BigInt((frac + "0000").slice(0, 4));
  if (numerador <= ZERO || numerador > LIMITE_QTD_NUMERADOR) {
    throw new ErroPdvCarrinho("QUANTIDADE_INVALIDA", "Quantidade fora do limite permitido.");
  }
  // Normaliza texto sem float (corta zeros à direita da fração).
  const fracNorm = (frac + "0000").slice(0, 4).replace(/0+$/, "");
  const texto = fracNorm ? `${BigInt(inteiro)}.${fracNorm}` : `${BigInt(inteiro)}`;
  return { numerador, texto };
}

/** subtotal = round_half_up(precoCentavos * qtd / 10000) */
export function subtotalCentavos(precoCentavos: bigint, quantidadeNumerador: bigint): bigint {
  const produto = precoCentavos * quantidadeNumerador;
  return (produto + BigInt(5_000)) / ESCALA_QTD;
}

function parseProdutoId(valor: unknown): number {
  const id =
    typeof valor === "number"
      ? valor
      : typeof valor === "string" && /^\d+$/.test(valor.trim())
        ? Number(valor.trim())
        : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvCarrinho("PRODUTO_INVALIDO", "Identificador de produto inválido.");
  }
  return id;
}

/**
 * Calcula o carrinho. Ignora preço/desconto/total/descrição/empresa do cliente.
 * Não bloqueia por saldo insuficiente (validação na finalização).
 */
export async function calcularCarrinhoPdv(
  repositorio: RepositorioCarrinhoPdv,
  entrada: {
    empresaId: number;
    itens: unknown;
  },
): Promise<CarrinhoCalculado> {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroPdvCarrinho("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  if (!Array.isArray(entrada.itens) || entrada.itens.length === 0) {
    throw new ErroPdvCarrinho("CARRINHO_VAZIO", "Informe ao menos um item no carrinho.");
  }
  if (entrada.itens.length > 100) {
    throw new ErroPdvCarrinho("CARRINHO_LIMITE", "Carrinho excede o limite de 100 itens.");
  }

  const pedidos: { produtoId: number; quantidadeNumerador: bigint; quantidadeTexto: string }[] = [];
  for (const raw of entrada.itens) {
    if (!raw || typeof raw !== "object") {
      throw new ErroPdvCarrinho("ITEM_INVALIDO", "Item do carrinho inválido.");
    }
    const linha = raw as Record<string, unknown>;
    const produtoId = parseProdutoId(linha.produtoId);
    const q = parseQuantidadeCarrinho(linha.quantidade);
    pedidos.push({
      produtoId,
      quantidadeNumerador: q.numerador,
      quantidadeTexto: q.texto,
    });
  }

  const ids = [...new Set(pedidos.map((p) => p.produtoId))];
  const rows = await repositorio.buscarProdutosPorIds(entrada.empresaId, ids);
  const porId = new Map(rows.map((r) => [r.id, r]));

  const itens: ItemCarrinhoCalculado[] = [];
  let totalCentavos = ZERO;

  for (const pedido of pedidos) {
    const row = porId.get(pedido.produtoId);
    if (!row) {
      throw new ErroPdvCarrinho(
        "PRODUTO_AUSENTE",
        `Produto ${pedido.produtoId} não encontrado nesta instalação.`,
      );
    }
    if (!itemElegivelPdv(row)) {
      throw new ErroPdvCarrinho(
        "PRODUTO_INDISPONIVEL",
        `Produto ${row.codigo} inativo ou não vendável no PDV.`,
      );
    }
    const origem = classificarItemParaPdv(row);
    // Origens previstas: comercial | gráfico | serviço. Insumos não vêm de `itens`.
    if (
      origem !== "produto_comercial" &&
      origem !== "produto_grafico" &&
      origem !== "servico_grafico"
    ) {
      throw new ErroPdvCarrinho("ORIGEM_INVALIDA", "Origem de catálogo não permitida no PDV.");
    }

    const precoCentavos = centavosDePrecoUnitario(row.precoVenda);
    const sub = subtotalCentavos(precoCentavos, pedido.quantidadeNumerador);
    totalCentavos += sub;

    const saldoGerencial =
      origem === "servico_grafico" ? null : row.saldoGerencial;

    itens.push({
      produtoId: row.id,
      codigo: row.codigo,
      descricao: row.descricao?.trim() || row.nome,
      unidade: row.unidadeComercial,
      quantidade: pedido.quantidadeTexto,
      precoUnitario: formatarCentavos(precoCentavos),
      subtotal: formatarCentavos(sub),
      origemCatalogo: origem,
      saldoGerencial,
    });
  }

  return {
    itens,
    total: formatarCentavos(totalCentavos),
  };
}

export function statusHttpErroPdvCarrinho(erro: ErroPdvCarrinho): number {
  switch (erro.codigo) {
    case "PRODUTO_AUSENTE":
      return 404;
    case "PRODUTO_INDISPONIVEL":
    case "ORIGEM_INVALIDA":
      return 409;
    case "CARRINHO_VAZIO":
    case "CARRINHO_LIMITE":
    case "ITEM_INVALIDO":
    case "PRODUTO_INVALIDO":
    case "QUANTIDADE_INVALIDA":
    case "PRECO_INVALIDO":
    case "EMPRESA_INVALIDA":
      return 422;
    default:
      return 400;
  }
}
