/**
 * CG-PDV-07 / 07B — Consulta de produtos/serviços para seleção no PDV.
 * Classificação real do modelo (sem inventar campos):
 * - Insumos → tabela `materiais` (nunca consultada aqui).
 * - Papelaria / comercial → `itens.produto_revenda = true`.
 * - Produto gráfico físico → `itens.produto_revenda = false` e tipo ≠ serviço.
 * - Serviço gráfico → `ehTipoServicoGrafico` (`servico` | `servico_impressao`) — incluído (07B); sem saldo.
 * GTIN/EAN disponível no cadastro de itens = `codigo_barras` (não há coluna `gtin` em `itens`).
 */

import { ehTipoServicoGrafico } from "./produtos-graficos-cadastro.ts";

export type OrigemCatalogoPdv = "produto_comercial" | "produto_grafico" | "servico_grafico";

export type PdvProdutoSelecao = {
  id: number;
  descricao: string;
  codigo: string;
  /** Código de barras / GTIN do cadastro (`itens.codigo_barras`), quando houver. */
  gtin: string | null;
  unidade: string;
  precoVenda: number;
  origemCatalogo: OrigemCatalogoPdv;
  /** Saldo do ledger gerencial (`estoque_gerencial_saldos`); null se não houver registro. */
  saldoGerencial: number | null;
  /** Disponível do Estoque Fiscal oficial, já descontada a reserva. Não é saldo gerencial. */
  saldoFiscalDisponivel: number | null;
  /** Disponível do Estoque Gerencial oficial, já descontada a reserva. */
  saldoGerencialDisponivel: number | null;
  /**
   * Quantidade física disponível dos dois livros oficiais, para validação com F12 OFF.
   * É leitura calculada. Não é saldo persistido e não substitui `saldoGerencial`.
   */
  disponibilidadeFisica: number | null;
};

export type ItemCatalogoPdvRow = {
  id: number;
  nome: string;
  descricao: string | null;
  codigo: string;
  codigoBarras: string | null;
  unidadeComercial: string;
  precoVenda: number;
  produtoRevenda: boolean;
  tipo: string;
  ativo: boolean;
  permiteVendaDireta: boolean;
  saldoGerencial: number | null;
  saldoFiscalDisponivel?: number | null;
  saldoGerencialDisponivel?: number | null;
};

export type RepositorioPdvProdutos = {
  listar(entrada: {
    empresaId: number;
    busca: string | null;
    pagina: number;
    limite: number;
  }): Promise<{ itens: ItemCatalogoPdvRow[]; total: number }>;
};

export class ErroPdvProdutos extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPdvProdutos";
    this.codigo = codigo;
  }
}

export const PDV_PRODUTOS_LIMITE_MAX = 50;
export const PDV_PRODUTOS_LIMITE_PADRAO = 20;

/**
 * Decide a origem de catálogo no PDV.
 * Insumos não passam por aqui — vivem em `materiais`.
 */
export function classificarItemParaPdv(item: {
  produtoRevenda: boolean;
  tipo: string;
}): OrigemCatalogoPdv {
  if (item.produtoRevenda) return "produto_comercial";
  if (ehTipoServicoGrafico(item.tipo)) return "servico_grafico";
  return "produto_grafico";
}

export function itemElegivelPdv(item: {
  ativo: boolean;
  permiteVendaDireta: boolean;
  produtoRevenda: boolean;
  tipo: string;
}): boolean {
  return item.ativo === true && item.permiteVendaDireta === true;
}

export function mapearProdutoPdv(row: ItemCatalogoPdvRow): PdvProdutoSelecao | null {
  if (!itemElegivelPdv(row)) return null;
  const origem = classificarItemParaPdv(row);
  const descricao = row.descricao?.trim() || row.nome;
  // Serviço gráfico: nunca expõe saldo (não há estoque físico nesta etapa).
  const servico = origem === "servico_grafico";
  const saldoGerencial =
    servico || row.saldoGerencial == null
      ? null
      : Number(row.saldoGerencial);
  const saldoFiscalDisponivel = servico ? null : Number(row.saldoFiscalDisponivel ?? 0);
  const saldoGerencialDisponivel = servico ? null : Number(row.saldoGerencialDisponivel ?? 0);
  const disponibilidadeFisica = servico
    ? null
    : Number(((saldoFiscalDisponivel ?? 0) + (saldoGerencialDisponivel ?? 0)).toFixed(4));
  return {
    id: row.id,
    descricao,
    codigo: row.codigo,
    gtin: row.codigoBarras?.trim() || null,
    unidade: row.unidadeComercial,
    precoVenda: Number(row.precoVenda),
    origemCatalogo: origem,
    saldoGerencial,
    saldoFiscalDisponivel,
    saldoGerencialDisponivel,
    disponibilidadeFisica,
  };
}

export function validarPaginacaoPdv(entrada: {
  pagina?: unknown;
  limite?: unknown;
}): { pagina: number; limite: number } {
  const pagina = parseInteiroPositivo(entrada.pagina, 1, 1_000_000);
  const limite = parseInteiroPositivo(entrada.limite, PDV_PRODUTOS_LIMITE_PADRAO, PDV_PRODUTOS_LIMITE_MAX);
  if (pagina == null) {
    throw new ErroPdvProdutos("PAGINA_INVALIDA", "Parâmetro pagina inválido.");
  }
  if (limite == null) {
    throw new ErroPdvProdutos(
      "LIMITE_INVALIDO",
      `Parâmetro limite inválido (máximo ${PDV_PRODUTOS_LIMITE_MAX}).`,
    );
  }
  return { pagina, limite };
}

function parseInteiroPositivo(valor: unknown, padrao: number, maximo: number): number | null {
  if (valor == null || valor === "") return padrao;
  const raw = typeof valor === "number" ? String(valor) : typeof valor === "string" ? valor.trim() : "";
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n <= 0 || n > maximo) return null;
  return n;
}

export function normalizarBuscaPdv(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor !== "string") {
    throw new ErroPdvProdutos("BUSCA_INVALIDA", "Parâmetro de busca inválido.");
  }
  const t = valor.trim();
  if (!t) return null;
  if (t.length > 80) {
    throw new ErroPdvProdutos("BUSCA_INVALIDA", "Busca excede 80 caracteres.");
  }
  return t;
}

export async function listarProdutosPdv(
  repositorio: RepositorioPdvProdutos,
  entrada: {
    empresaId: number;
    busca?: unknown;
    pagina?: unknown;
    limite?: unknown;
  },
) {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroPdvProdutos("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  const { pagina, limite } = validarPaginacaoPdv(entrada);
  const busca = normalizarBuscaPdv(entrada.busca);

  const { itens, total } = await repositorio.listar({
    empresaId: entrada.empresaId,
    busca,
    pagina,
    limite,
  });

  const dados = itens
    .map(mapearProdutoPdv)
    .filter((p): p is PdvProdutoSelecao => p != null);

  return { dados, pagina, limite, total };
}

export function statusHttpErroPdvProdutos(erro: ErroPdvProdutos): number {
  switch (erro.codigo) {
    case "EMPRESA_INVALIDA":
    case "PAGINA_INVALIDA":
    case "LIMITE_INVALIDO":
    case "BUSCA_INVALIDA":
      return 422;
    default:
      return 400;
  }
}
