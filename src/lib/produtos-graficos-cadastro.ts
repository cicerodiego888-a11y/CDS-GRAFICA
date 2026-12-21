import type { ModalidadePreco } from "../db/schema.ts";
import {
  lerFiscalParaPdv,
  salvarItemCatalogo,
  type DadosItemCatalogo,
  type RepositorioItemCatalogo,
} from "./catalogo-produtos.ts";
import { montarClassificacaoFiscal } from "./classificacao-fiscal.ts";
import { montarClassificacaoRtcCadastro } from "./classificacao-rtc-cadastro.ts";

export const TIPOS_GRAFICOS = ["produto_grafico", "servico"] as const;
export type TipoGrafico = (typeof TIPOS_GRAFICOS)[number];

const MODALIDADES_VALIDAS = [
  "fixo",
  "unidade",
  "faixa",
  "medida_m2",
  "medida_linear",
  "composicao",
  "sob_consulta",
  "manual",
] as const satisfies readonly ModalidadePreco[];

function ehModalidadePreco(valor: string): valor is ModalidadePreco {
  return (MODALIDADES_VALIDAS as readonly string[]).includes(valor);
}

export type DadosGraficoEntrada = {
  tipoGrafico?: unknown;
  codigo?: unknown;
  nome?: unknown;
  descricao?: unknown;
  categoria?: unknown;
  unidadeComercial?: unknown;
  unidadeProducao?: unknown;
  custoEstimado?: unknown;
  precoVenda?: unknown;
  modalidade?: unknown;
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
  codigoServico?: unknown;
  naturezaFiscal?: unknown;
  fiscalParaPdv?: unknown;
  prazoPadraoDias?: unknown;
  permiteOrcamento?: unknown;
  permiteVendaDireta?: unknown;
  observacoes?: unknown;
  ativo?: unknown;
};

export type RepositorioProdutoGrafico = RepositorioItemCatalogo & {
  buscarGrafico(empresaId: number, id: number): Promise<{ id: number; produtoRevenda: boolean; tipo: string } | null>;
};

export class ErroProdutoGrafico extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroProdutoGrafico";
    this.codigo = codigo;
  }
}

function textoOpcional(valor: unknown, max = 200) {
  if (typeof valor !== "string") return null;
  const t = valor.trim();
  if (!t) return null;
  if (t.length > max) throw new ErroProdutoGrafico("TEXTO_INVALIDO", `Texto excede ${max} caracteres.`);
  return t;
}

function dinheiro(valor: unknown, campo: string) {
  if (valor == null || valor === "") return 0;
  const original = String(valor).trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(original)) {
    throw new ErroProdutoGrafico("VALOR_INVALIDO", `${campo} inválido.`);
  }
  const n = Number(original.replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 999999999999.99) {
    throw new ErroProdutoGrafico("VALOR_INVALIDO", `${campo} inválido.`);
  }
  return n;
}

export function ehTipoServicoGrafico(tipo: string) {
  return tipo === "servico" || tipo === "servico_impressao";
}

export function normalizarTipoGrafico(valor: unknown): TipoGrafico {
  const t = typeof valor === "string" ? valor.trim() : "";
  if (t === "produto_grafico" || t === "produto") return "produto_grafico";
  if (t === "servico" || t === "servico_grafico" || t === "servico_impressao") return "servico";
  throw new ErroProdutoGrafico("TIPO_INVALIDO", "Selecione Produto gráfico ou Serviço gráfico.");
}

export function montarDadosProdutoGrafico(
  entrada: DadosGraficoEntrada,
  opts?: { tipoExistente?: string },
): DadosItemCatalogo {
  const familia = normalizarTipoGrafico(entrada.tipoGrafico);
  const nome = typeof entrada.nome === "string" ? entrada.nome.trim() : "";
  if (!nome) throw new ErroProdutoGrafico("NOME_OBRIGATORIO", "Nome é obrigatório.");

  let codigo = typeof entrada.codigo === "string" ? entrada.codigo.trim() : "";
  if (!codigo) codigo = familia === "servico" ? `SRV-${Date.now().toString().slice(-8)}` : `GRAF-${Date.now().toString().slice(-8)}`;
  if (codigo.length > 40) throw new ErroProdutoGrafico("CODIGO_INVALIDO", "Código excede 40 caracteres.");

  const unidadeComercial = (typeof entrada.unidadeComercial === "string" && entrada.unidadeComercial.trim())
    ? entrada.unidadeComercial.trim()
    : (familia === "servico" ? "serv" : "un");

  const precoVenda = dinheiro(entrada.precoVenda, "Preço de venda");
  const custoEstimado = dinheiro(entrada.custoEstimado, "Custo estimado");
  const modalidadeBruta = typeof entrada.modalidade === "string" ? entrada.modalidade.trim() : "unidade";
  const modalidade: ModalidadePreco = ehModalidadePreco(modalidadeBruta) ? modalidadeBruta : "unidade";

  // Finalidade operacional ≠ naturezaFiscal. Defaults só orientam o tipo escolhido.
  let naturezaFiscal = typeof entrada.naturezaFiscal === "string" && entrada.naturezaFiscal.trim()
    ? entrada.naturezaFiscal.trim()
    : (familia === "servico" ? "servico" : "mercadoria");
  if (naturezaFiscal !== "mercadoria" && naturezaFiscal !== "servico") {
    throw new ErroProdutoGrafico("NATUREZA_FISCAL_INVALIDA", "Natureza fiscal inválida.");
  }

  const ativo = entrada.ativo === false || entrada.ativo === "off" || entrada.ativo === "false" ? false : true;
  const prazo = Number(entrada.prazoPadraoDias ?? (familia === "servico" ? 1 : 3));
  if (!Number.isFinite(prazo) || prazo < 0 || prazo > 3650) {
    throw new ErroProdutoGrafico("PRAZO_INVALIDO", "Prazo padrão inválido.");
  }

  // Preserva tipos gráficos legados (ex.: comunicacao_visual) ao manter a família "produto".
  let tipo: string = familia;
  if (familia === "produto_grafico" && opts?.tipoExistente && !ehTipoServicoGrafico(opts.tipoExistente)) {
    tipo = opts.tipoExistente;
  }

  const fiscal = montarClassificacaoFiscal(entrada);
  const rtc = montarClassificacaoRtcCadastro(entrada);
  const fiscalParaPdv = lerFiscalParaPdv(entrada.fiscalParaPdv);
  return {
    codigo,
    codigoBarras: null,
    produtoRevenda: false,
    nome,
    descricao: textoOpcional(entrada.descricao, 2000),
    categoria: textoOpcional(entrada.categoria, 80),
    tipo,
    unidadeComercial,
    unidadeProducao: familia === "produto_grafico" ? textoOpcional(entrada.unidadeProducao, 40) : null,
    custoEstimado,
    precoVenda,
    regraPreco: { modalidade, precoBase: precoVenda },
    prazoPadraoDias: Math.round(prazo),
    ncm: naturezaFiscal === "mercadoria" ? fiscal.ncm : null,
    cfop: naturezaFiscal === "mercadoria" ? fiscal.cfop : null,
    cst: naturezaFiscal === "mercadoria" ? fiscal.cst : null,
    csosn: naturezaFiscal === "mercadoria" ? fiscal.csosn : null,
    origemMercadoria: naturezaFiscal === "mercadoria" ? fiscal.origemMercadoria : null,
    cest: naturezaFiscal === "mercadoria" ? fiscal.cest : null,
    aliquotaIcms: naturezaFiscal === "mercadoria" ? fiscal.aliquotaIcms : null,
    aliquotaPis: naturezaFiscal === "mercadoria" ? fiscal.aliquotaPis : null,
    aliquotaCofins: naturezaFiscal === "mercadoria" ? fiscal.aliquotaCofins : null,
    cstIbsCbs: rtc.cstIbsCbs,
    cClassTrib: rtc.cClassTrib,
    codigoServico: familia === "servico" || naturezaFiscal === "servico"
      ? textoOpcional(entrada.codigoServico, 20)
      : null,
    naturezaFiscal,
    fiscalParaPdv,
    permiteOrcamento: entrada.permiteOrcamento === false || entrada.permiteOrcamento === "off" || entrada.permiteOrcamento === "false"
      ? false
      : true,
    permiteVendaDireta: entrada.permiteVendaDireta === false || entrada.permiteVendaDireta === "off" || entrada.permiteVendaDireta === "false"
      ? false
      : true,
    imagemUrl: null,
    observacoes: textoOpcional(entrada.observacoes, 2000),
    ativo,
  };
}

export async function salvarProdutoGrafico(
  repositorio: RepositorioProdutoGrafico,
  entrada: { empresaId: number; id?: number; dados: DadosGraficoEntrada },
) {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroProdutoGrafico("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  let tipoExistente: string | undefined;
  if (entrada.id) {
    if (!Number.isInteger(entrada.id) || entrada.id <= 0) {
      throw new ErroProdutoGrafico("ITEM_INVALIDO", "Item gráfico inválido.");
    }
    const existente = await repositorio.buscarGrafico(entrada.empresaId, entrada.id);
    if (!existente) {
      throw new ErroProdutoGrafico("ITEM_AUSENTE", "Item gráfico não encontrado nesta empresa.");
    }
    if (existente.produtoRevenda) {
      throw new ErroProdutoGrafico(
        "ITEM_COMERCIAL",
        "Produto comercial não pode ser editado nesta tela de catálogo gráfico.",
      );
    }
    tipoExistente = existente.tipo;
  }

  const dados = montarDadosProdutoGrafico(entrada.dados, { tipoExistente });
  const id = await salvarItemCatalogo(repositorio, {
    empresaId: entrada.empresaId,
    id: entrada.id,
    dados,
  });
  return { id, criado: !entrada.id, dados };
}
