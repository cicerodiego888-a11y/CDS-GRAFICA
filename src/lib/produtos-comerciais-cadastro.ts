import {
  lerFiscalParaPdv,
  salvarItemCatalogo,
  type DadosItemCatalogo,
  type RepositorioItemCatalogo,
} from "./catalogo-produtos.ts";
import { montarClassificacaoFiscal } from "./classificacao-fiscal.ts";
import { montarClassificacaoRtcCadastro } from "./classificacao-rtc-cadastro.ts";

export type DadosProdutoComercialEntrada = {
  codigo?: unknown;
  codigoBarras?: unknown;
  nome?: unknown;
  descricao?: unknown;
  categoria?: unknown;
  unidadeComercial?: unknown;
  custoEstimado?: unknown;
  precoVenda?: unknown;
  estoqueMinimo?: unknown;
  ncm?: unknown;
  cfop?: unknown;
  cst?: unknown;
  csosn?: unknown;
  origemMercadoria?: unknown;
  cest?: unknown;
  aliquotaIcms?: unknown;
  aliquotaPis?: unknown;
  aliquotaCofins?: unknown;
  cstIbsCbs?: unknown;
  cClassTrib?: unknown;
  naturezaFiscal?: unknown;
  fiscalParaPdv?: unknown;
  observacoes?: unknown;
  ativo?: unknown;
};

export type RepositorioProdutoComercial = RepositorioItemCatalogo & {
  buscarComercial(empresaId: number, id: number): Promise<{ id: number; produtoRevenda: boolean } | null>;
};

export class ErroProdutoComercial extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroProdutoComercial";
    this.codigo = codigo;
  }
}

function textoOpcional(valor: unknown, max = 200) {
  if (typeof valor !== "string") return null;
  const t = valor.trim();
  if (!t) return null;
  if (t.length > max) throw new ErroProdutoComercial("TEXTO_INVALIDO", `Texto excede ${max} caracteres.`);
  return t;
}

function dinheiro(valor: unknown, campo: string) {
  if (valor == null || valor === "") return 0;
  const original = String(valor).trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(original)) {
    throw new ErroProdutoComercial("VALOR_INVALIDO", `${campo} inválido.`);
  }
  const n = Number(original.replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 999999999999.99) {
    throw new ErroProdutoComercial("VALOR_INVALIDO", `${campo} inválido.`);
  }
  return n;
}

export function montarDadosProdutoComercial(entrada: DadosProdutoComercialEntrada): DadosItemCatalogo {
  const nome = typeof entrada.nome === "string" ? entrada.nome.trim() : "";
  if (!nome) throw new ErroProdutoComercial("NOME_OBRIGATORIO", "Nome do produto comercial é obrigatório.");

  let codigo = typeof entrada.codigo === "string" ? entrada.codigo.trim() : "";
  if (!codigo) codigo = `COM-${Date.now().toString().slice(-8)}`;
  if (codigo.length > 40) throw new ErroProdutoComercial("CODIGO_INVALIDO", "Código excede 40 caracteres.");

  const codigoBarras = textoOpcional(entrada.codigoBarras, 40);
  const unidadeComercial = (typeof entrada.unidadeComercial === "string" && entrada.unidadeComercial.trim())
    ? entrada.unidadeComercial.trim()
    : "un";
  if (unidadeComercial.length > 20) {
    throw new ErroProdutoComercial("UNIDADE_INVALIDA", "Unidade comercial inválida.");
  }

  const estoqueMinimo = Number(entrada.estoqueMinimo ?? 0);
  if (!Number.isFinite(estoqueMinimo) || estoqueMinimo < 0) {
    throw new ErroProdutoComercial("ESTOQUE_MINIMO_INVALIDO", "Estoque mínimo inválido.");
  }

  const naturezaFiscal = typeof entrada.naturezaFiscal === "string" && entrada.naturezaFiscal.trim()
    ? entrada.naturezaFiscal.trim()
    : "mercadoria";
  if (naturezaFiscal !== "mercadoria" && naturezaFiscal !== "servico") {
    throw new ErroProdutoComercial("NATUREZA_FISCAL_INVALIDA", "Natureza fiscal inválida.");
  }

  const precoVenda = dinheiro(entrada.precoVenda, "Preço de venda");
  const custoEstimado = dinheiro(entrada.custoEstimado, "Custo de aquisição");
  const ativo = entrada.ativo === false || entrada.ativo === "off" || entrada.ativo === "false"
    ? false
    : true;

  // Finalidade comercial é explícita e independente de naturezaFiscal.
  const fiscal = montarClassificacaoFiscal(entrada);
  const rtc = montarClassificacaoRtcCadastro(entrada);
  const fiscalParaPdv = lerFiscalParaPdv(entrada.fiscalParaPdv);
  return {
    codigo,
    codigoBarras,
    produtoRevenda: true,
    nome,
    descricao: textoOpcional(entrada.descricao, 2000),
    categoria: textoOpcional(entrada.categoria, 80),
    tipo: "produto",
    unidadeComercial,
    unidadeProducao: null,
    custoEstimado,
    precoVenda,
    regraPreco: { modalidade: "unidade", precoBase: precoVenda },
    prazoPadraoDias: 0,
    ncm: fiscal.ncm,
    cfop: fiscal.cfop,
    cst: fiscal.cst,
    csosn: fiscal.csosn,
    origemMercadoria: fiscal.origemMercadoria,
    cest: fiscal.cest,
    aliquotaIcms: fiscal.aliquotaIcms,
    aliquotaPis: fiscal.aliquotaPis,
    aliquotaCofins: fiscal.aliquotaCofins,
    cstIbsCbs: rtc.cstIbsCbs,
    cClassTrib: rtc.cClassTrib,
    codigoServico: null,
    naturezaFiscal,
    fiscalParaPdv,
    permiteOrcamento: false,
    permiteVendaDireta: true,
    imagemUrl: null,
    observacoes: textoOpcional(entrada.observacoes, 2000),
    ativo,
    estoqueMinimo,
  };
}

export async function salvarProdutoComercial(
  repositorio: RepositorioProdutoComercial,
  entrada: { empresaId: number; id?: number; dados: DadosProdutoComercialEntrada },
) {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroProdutoComercial("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }

  const dados = montarDadosProdutoComercial(entrada.dados);
  if (entrada.id) {
    if (!Number.isInteger(entrada.id) || entrada.id <= 0) {
      throw new ErroProdutoComercial("PRODUTO_INVALIDO", "Produto comercial inválido.");
    }
    const existente = await repositorio.buscarComercial(entrada.empresaId, entrada.id);
    if (!existente) {
      throw new ErroProdutoComercial("PRODUTO_AUSENTE", "Produto comercial não encontrado nesta empresa.");
    }
    if (!existente.produtoRevenda) {
      throw new ErroProdutoComercial(
        "NAO_COMERCIAL",
        "Este item não é um produto comercial. A edição por esta tela é bloqueada.",
      );
    }
  }

  const id = await salvarItemCatalogo(repositorio, {
    empresaId: entrada.empresaId,
    id: entrada.id,
    dados,
  });
  return { id, criado: !entrada.id, dados };
}
