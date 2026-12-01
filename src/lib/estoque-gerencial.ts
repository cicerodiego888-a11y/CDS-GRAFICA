/**
 * Contrato de Estoque Gerencial independente (Sprint 5).
 * Não lê saldo fiscal, naturezaFiscal, materiais.saldo nem itens.saldo_estoque.
 * Não grava movimentos nesta sprint — apenas identidade, vínculos e consultas.
 */

export type GrupoCatalogoGerencial = "insumo" | "produto_comercial" | "produto_grafico";

export const GRUPOS_CATALOGO_GERENCIAL: readonly GrupoCatalogoGerencial[] = [
  "insumo",
  "produto_comercial",
  "produto_grafico",
] as const;

export const LABEL_GRUPO_GERENCIAL: Record<GrupoCatalogoGerencial, string> = {
  insumo: "Insumos",
  produto_comercial: "Produtos comerciais",
  produto_grafico: "Produtos gráficos",
};

export class ErroEstoqueGerencial extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroEstoqueGerencial";
    this.codigo = codigo;
  }
}

export type IdentidadeSaldoGerencial = {
  empresaId: number;
  grupoCatalogo: GrupoCatalogoGerencial;
  materialId: number | null;
  itemId: number | null;
};

export type EntradaVinculoGerencial = {
  empresaId: number;
  grupoCatalogo: unknown;
  materialId?: unknown;
  itemId?: unknown;
  /** Campos proibidos como fonte de classificação */
  naturezaFiscal?: unknown;
  contextoFiscal?: unknown;
  saldoFiscal?: unknown;
};

export type CatalogoVinculoRepo = {
  materialDaEmpresa(empresaId: number, materialId: number): Promise<{ id: number } | null>;
  itemDaEmpresa(empresaId: number, itemId: number): Promise<{ id: number; produtoRevenda: boolean } | null>;
};

function asInt(valor: unknown, campo: string): number | null {
  if (valor == null || valor === "") return null;
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0) {
    throw new ErroEstoqueGerencial("IDENTIDADE_INVALIDA", `${campo} inválido.`);
  }
  return n;
}

export function montarIdentidadeSaldoGerencial(entrada: EntradaVinculoGerencial): IdentidadeSaldoGerencial {
  if (entrada.naturezaFiscal != null || entrada.contextoFiscal != null || entrada.saldoFiscal != null) {
    throw new ErroEstoqueGerencial(
      "FONTE_FISCAL_PROIBIDA",
      "Estoque gerencial não usa natureza fiscal, contexto fiscal nem saldo fiscal.",
    );
  }

  const grupo = String(entrada.grupoCatalogo ?? "");
  if (!GRUPOS_CATALOGO_GERENCIAL.includes(grupo as GrupoCatalogoGerencial)) {
    throw new ErroEstoqueGerencial(
      "GRUPO_INVALIDO",
      "Grupo de catálogo deve ser insumo, produto_comercial ou produto_grafico.",
    );
  }

  const empresaId = asInt(entrada.empresaId, "empresaId");
  if (empresaId == null) {
    throw new ErroEstoqueGerencial("EMPRESA_OBRIGATORIA", "empresaId é obrigatório.");
  }

  const materialId = asInt(entrada.materialId, "materialId");
  const itemId = asInt(entrada.itemId, "itemId");

  if (grupo === "insumo") {
    if (materialId == null || itemId != null) {
      throw new ErroEstoqueGerencial(
        "IDENTIDADE_INVALIDA",
        "Grupo insumo exige materialId e proíbe itemId.",
      );
    }
    return { empresaId, grupoCatalogo: "insumo", materialId, itemId: null };
  }

  if (materialId != null || itemId == null) {
    throw new ErroEstoqueGerencial(
      "IDENTIDADE_INVALIDA",
      `Grupo ${grupo} exige itemId e proíbe materialId.`,
    );
  }

  return {
    empresaId,
    grupoCatalogo: grupo as "produto_comercial" | "produto_grafico",
    materialId: null,
    itemId,
  };
}

/**
 * Valida vínculo com o catálogo da empresa autenticada.
 * Não cria saldo e não lê tabelas fiscais.
 */
export async function validarVinculoCatalogoGerencial(
  repo: CatalogoVinculoRepo,
  entrada: EntradaVinculoGerencial,
): Promise<IdentidadeSaldoGerencial> {
  const identidade = montarIdentidadeSaldoGerencial(entrada);

  if (identidade.grupoCatalogo === "insumo") {
    const material = await repo.materialDaEmpresa(identidade.empresaId, identidade.materialId!);
    if (!material) {
      throw new ErroEstoqueGerencial(
        "VINCULO_EMPRESA",
        "Insumo inexistente ou de outra empresa.",
      );
    }
    return identidade;
  }

  const item = await repo.itemDaEmpresa(identidade.empresaId, identidade.itemId!);
  if (!item) {
    throw new ErroEstoqueGerencial(
      "VINCULO_EMPRESA",
      "Item inexistente ou de outra empresa.",
    );
  }

  if (identidade.grupoCatalogo === "produto_comercial" && !item.produtoRevenda) {
    throw new ErroEstoqueGerencial(
      "VINCULO_GRUPO",
      "Item não comercial não pode vincular ao grupo produto_comercial.",
    );
  }

  if (identidade.grupoCatalogo === "produto_grafico" && item.produtoRevenda) {
    throw new ErroEstoqueGerencial(
      "VINCULO_GRUPO",
      "Produto comercial não pode vincular ao grupo produto_grafico.",
    );
  }

  return identidade;
}

export type ResumoGrupoGerencial = {
  grupo: GrupoCatalogoGerencial;
  label: string;
  cadastros: number;
  saldos: number;
  hrefCatalogo: string;
};

export function montarResumoGrupos(params: {
  insumosCadastro: number;
  comerciaisCadastro: number;
  graficosCadastro: number;
  saldosInsumo: number;
  saldosComercial: number;
  saldosGrafico: number;
}): ResumoGrupoGerencial[] {
  return [
    {
      grupo: "insumo",
      label: LABEL_GRUPO_GERENCIAL.insumo,
      cadastros: params.insumosCadastro,
      saldos: params.saldosInsumo,
      hrefCatalogo: "/insumos",
    },
    {
      grupo: "produto_comercial",
      label: LABEL_GRUPO_GERENCIAL.produto_comercial,
      cadastros: params.comerciaisCadastro,
      saldos: params.saldosComercial,
      hrefCatalogo: "/produtos-comerciais",
    },
    {
      grupo: "produto_grafico",
      label: LABEL_GRUPO_GERENCIAL.produto_grafico,
      cadastros: params.graficosCadastro,
      saldos: params.saldosGrafico,
      hrefCatalogo: "/produtos-servicos-graficos",
    },
  ];
}
