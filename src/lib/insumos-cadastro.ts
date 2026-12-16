import { montarClassificacaoFiscal } from "./classificacao-fiscal.ts";

export type DadosInsumoCadastro = {
  codigo: string;
  nome: string;
  categoria: string | null;
  unidade: string;
  estoqueMinimo: number;
  custoMedio: number;
  fornecedorId: number | null;
  ncm: string | null;
  cfop: string | null;
  cst: string | null;
  csosn: string | null;
  origemMercadoria: string | null;
  cest: string | null;
  aliquotaIcms: number | null;
  aliquotaPis: number | null;
  aliquotaCofins: number | null;
  ativo: boolean;
};

export type RepositorioInsumosCadastro = {
  codigoEmUso(empresaId: number, codigo: string, excetoId?: number): Promise<boolean>;
  fornecedorDaEmpresa(empresaId: number, fornecedorId: number): Promise<boolean>;
  criar(empresaId: number, dados: DadosInsumoCadastro): Promise<number>;
  atualizar(empresaId: number, id: number, dados: DadosInsumoCadastro): Promise<boolean>;
  buscar(empresaId: number, id: number): Promise<{ id: number } | null>;
};

export class ErroInsumoCadastro extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroInsumoCadastro";
    this.codigo = codigo;
  }
}

const CATEGORIAS = new Set([
  "Papel", "Lona", "Adesivo", "Tinta", "Vinil", "Bobina", "Chapa", "Acabamento", "Embalagem", "Outro",
]);

export function normalizarCodigoInsumo(valor: unknown) {
  if (typeof valor !== "string") return null;
  const codigo = valor.trim();
  return codigo.length ? codigo : null;
}

export function validarDadosInsumo(entrada: {
  codigo?: unknown;
  nome?: unknown;
  categoria?: unknown;
  unidade?: unknown;
  estoqueMinimo?: unknown;
  custoMedio?: unknown;
  fornecedorId?: unknown;
  ncm?: unknown;
  cfop?: unknown;
  cst?: unknown;
  csosn?: unknown;
  origemMercadoria?: unknown;
  cest?: unknown;
  aliquotaIcms?: unknown;
  aliquotaPis?: unknown;
  aliquotaCofins?: unknown;
  ativo?: unknown;
}): DadosInsumoCadastro {
  const nome = typeof entrada.nome === "string" ? entrada.nome.trim() : "";
  if (!nome) throw new ErroInsumoCadastro("NOME_OBRIGATORIO", "Nome do insumo é obrigatório.");

  let codigo = normalizarCodigoInsumo(entrada.codigo);
  if (!codigo) {
    codigo = `INS-${Date.now().toString().slice(-8)}`;
  }
  if (codigo.length > 40) throw new ErroInsumoCadastro("CODIGO_INVALIDO", "Código excede 40 caracteres.");

  const unidade = typeof entrada.unidade === "string" && entrada.unidade.trim()
    ? entrada.unidade.trim()
    : "un";
  if (unidade.length > 20) throw new ErroInsumoCadastro("UNIDADE_INVALIDA", "Unidade inválida.");

  const categoriaBruta = typeof entrada.categoria === "string" ? entrada.categoria.trim() : "";
  const categoria = categoriaBruta || null;
  if (categoria && categoria.length > 60) {
    throw new ErroInsumoCadastro("CATEGORIA_INVALIDA", "Categoria excede 60 caracteres.");
  }

  const estoqueMinimo = Number(entrada.estoqueMinimo ?? 0);
  if (!Number.isFinite(estoqueMinimo) || estoqueMinimo < 0) {
    throw new ErroInsumoCadastro("ESTOQUE_MINIMO_INVALIDO", "Estoque mínimo inválido.");
  }

  const custoMedio = Number(entrada.custoMedio ?? 0);
  if (!Number.isFinite(custoMedio) || custoMedio < 0) {
    throw new ErroInsumoCadastro("CUSTO_INVALIDO", "Custo médio inválido.");
  }

  let fornecedorId: number | null = null;
  if (entrada.fornecedorId != null && entrada.fornecedorId !== "" && entrada.fornecedorId !== 0) {
    const id = Number(entrada.fornecedorId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ErroInsumoCadastro("FORNECEDOR_INVALIDO", "Fornecedor inválido.");
    }
    fornecedorId = id;
  }

  const fiscal = montarClassificacaoFiscal(entrada);
  const ativo = entrada.ativo === false || entrada.ativo === "off" || entrada.ativo === "false"
    ? false
    : true;

  return {
    codigo,
    nome,
    categoria,
    unidade,
    estoqueMinimo,
    custoMedio,
    fornecedorId,
    ncm: fiscal.ncm,
    cfop: fiscal.cfop,
    cst: fiscal.cst,
    csosn: fiscal.csosn,
    origemMercadoria: fiscal.origemMercadoria,
    cest: fiscal.cest,
    aliquotaIcms: fiscal.aliquotaIcms,
    aliquotaPis: fiscal.aliquotaPis,
    aliquotaCofins: fiscal.aliquotaCofins,
    ativo,
  };
}

export async function salvarInsumoCadastro(
  repositorio: RepositorioInsumosCadastro,
  entrada: {
    empresaId: number;
    id?: number;
    dados: Parameters<typeof validarDadosInsumo>[0];
  },
) {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroInsumoCadastro("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  const dados = validarDadosInsumo(entrada.dados);
  if (await repositorio.codigoEmUso(entrada.empresaId, dados.codigo, entrada.id)) {
    throw new ErroInsumoCadastro("CODIGO_DUPLICADO", "Já existe um insumo com este código nesta empresa.");
  }
  if (dados.fornecedorId && !await repositorio.fornecedorDaEmpresa(entrada.empresaId, dados.fornecedorId)) {
    throw new ErroInsumoCadastro("FORNECEDOR_INVALIDO", "Fornecedor não pertence à empresa.");
  }

  if (entrada.id) {
    if (!Number.isInteger(entrada.id) || entrada.id <= 0) {
      throw new ErroInsumoCadastro("INSUMO_INVALIDO", "Insumo inválido.");
    }
    const existente = await repositorio.buscar(entrada.empresaId, entrada.id);
    if (!existente) throw new ErroInsumoCadastro("INSUMO_AUSENTE", "Insumo não encontrado nesta empresa.");
    const ok = await repositorio.atualizar(entrada.empresaId, entrada.id, dados);
    if (!ok) throw new ErroInsumoCadastro("INSUMO_AUSENTE", "Insumo não encontrado nesta empresa.");
    return { id: entrada.id, criado: false, dados };
  }

  const id = await repositorio.criar(entrada.empresaId, dados);
  return { id, criado: true, dados };
}

export const CATEGORIAS_INSUMO = [...CATEGORIAS];
