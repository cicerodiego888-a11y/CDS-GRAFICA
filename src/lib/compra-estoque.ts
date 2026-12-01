import {
  ErroEstoque,
  entrarMateriaPrimaComplementar,
  payloadCanonico,
  type RepositorioEstoqueOperacao,
  type SessaoEstoque,
} from "./estoque-operacao.ts";

export type CompraEstoque = {
  id: number;
  empresaId: number;
  fornecedorId: number;
  status: string;
  total: string;
  chaveRecebimento: string | null;
  payloadRecebimento: string | null;
};

export type CompraItemEstoque = {
  id: number;
  compraId: number;
  materialId: number;
  quantidade: string;
  custoUnitario: string;
};

export type ContaPagarRecebimento = {
  id: number;
  empresaId: number;
  fornecedorId: number;
  compraId: number;
  descricao: string;
  categoria: string;
  valor: string;
  vencimento: string;
};

export interface RepositorioCompraEstoque {
  comTransacao<T>(acao: () => Promise<T>): Promise<T>;
  travarCompra(empresaId: number, compraId: number): Promise<CompraEstoque | null>;
  listarItens(compraId: number): Promise<CompraItemEstoque[]>;
  marcarRecebida(entrada: {
    compraId: number;
    empresaId: number;
    chaveRecebimento: string;
    payloadRecebimento: string;
  }): Promise<CompraEstoque>;
  criarContaPagar(entrada: Omit<ContaPagarRecebimento, "id">): Promise<ContaPagarRecebimento>;
}

function exigirSessaoCompra(sessao: SessaoEstoque) {
  if (!Number.isInteger(sessao.usuarioId) || sessao.usuarioId <= 0) {
    throw new ErroEstoque("SESSAO_INVALIDA", "Usuario autenticado e obrigatorio.");
  }
  if (!Number.isInteger(sessao.empresaId) || sessao.empresaId <= 0) {
    throw new ErroEstoque("SESSAO_INVALIDA", "Empresa da sessao e obrigatoria.");
  }
  if (!sessao.permissoes.includes("estoque.movimentar")) {
    throw new ErroEstoque("PERMISSAO_NEGADA", "A operacao exige estoque.movimentar.");
  }
  if (!sessao.permissoes.includes("compras.receber")) {
    throw new ErroEstoque("PERMISSAO_NEGADA", "A operacao exige compras.receber.");
  }
}

/**
 * Recebimento atomico: entradas complementares no contexto informado, status da compra,
 * conta a pagar e custo medio. Nao le materiais.saldo. Um unico contexto por recebimento.
 */
export async function receberCompraMateriais(
  repositorioCompra: RepositorioCompraEstoque,
  repositorioEstoque: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    compraId: number;
    contexto: unknown;
    chaveIdempotencia: string;
    vencimento: string;
  },
) {
  exigirSessaoCompra(sessao);
  if (typeof entrada.vencimento !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entrada.vencimento)) {
    throw new ErroEstoque("IDENTIDADE_INVALIDA", "Vencimento da conta a pagar invalido.");
  }
  const compraId = entrada.compraId;
  if (!Number.isInteger(compraId) || compraId <= 0) {
    throw new ErroEstoque("IDENTIDADE_INVALIDA", "Compra invalida.");
  }
  const chave = entrada.chaveIdempotencia.trim();
  if (!chave) throw new ErroEstoque("IDENTIDADE_INVALIDA", "Chave de idempotencia obrigatoria.");
  const contexto = entrada.contexto;
  const payload = payloadCanonico({
    operacao: "receber_compra",
    compraId,
    contexto: contexto === "fiscal" || contexto === "gerencial" ? contexto : String(contexto),
    vencimento: entrada.vencimento,
  });

  return repositorioCompra.comTransacao(async () => {
    const compra = await repositorioCompra.travarCompra(sessao.empresaId, compraId);
    if (!compra) throw new ErroEstoque("EMPRESA_INVALIDA", "Compra nao encontrada na empresa da sessao.");
    if (compra.chaveRecebimento === chave) {
      if (compra.payloadRecebimento !== payload) {
        throw new ErroEstoque("CONFLITO_IDEMPOTENTE", "A chave ja foi usada com outro payload.");
      }
      const itens = await repositorioCompra.listarItens(compraId);
      return { compra, itens, movimentos: [], contaPagar: null, repetido: true };
    }
    if (compra.status === "recebida") {
      throw new ErroEstoque("COMPRA_JA_RECEBIDA", "Compra ja recebida com outra chave.");
    }
    if (compra.status === "cancelada") {
      throw new ErroEstoque("COMPRA_INVALIDA", "Compra cancelada nao pode ser recebida.");
    }

    const itens = await repositorioCompra.listarItens(compraId);
    if (!itens.length) throw new ErroEstoque("COMPRA_INVALIDA", "Compra sem itens.");

    const movimentos = [];
    for (const item of itens) {
      if (!await repositorioEstoque.materialDaEmpresa(sessao.empresaId, item.materialId)) {
        throw new ErroEstoque("EMPRESA_INVALIDA", "Material da compra nao pertence a empresa da sessao.");
      }
      const resultado = await entrarMateriaPrimaComplementar(repositorioEstoque, sessao, {
        contexto,
        materialId: item.materialId,
        quantidade: item.quantidade,
        custoUnitario: item.custoUnitario,
        chaveIdempotencia: `${chave}:item:${item.materialId}`,
        motivo: `Recebimento compra #${compraId}`,
        referencia: `compra:${compraId}`,
        compraId,
      });
      movimentos.push(resultado.movimento);
    }

    const recebida = await repositorioCompra.marcarRecebida({
      compraId,
      empresaId: sessao.empresaId,
      chaveRecebimento: chave,
      payloadRecebimento: payload,
    });
    const contaPagar = await repositorioCompra.criarContaPagar({
      empresaId: sessao.empresaId,
      fornecedorId: compra.fornecedorId,
      compraId,
      descricao: `Compra #${compraId}`,
      categoria: "compra",
      valor: compra.total,
      vencimento: entrada.vencimento,
    });
    return { compra: recebida, itens, movimentos, contaPagar, repetido: false };
  });
}
