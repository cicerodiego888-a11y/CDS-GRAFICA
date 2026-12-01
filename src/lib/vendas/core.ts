export type OrigemImportacaoVenda = "importacao_automatica" | "importacao_manual";

export type ResultadoImportacaoVenda = {
  vendaId: number;
  jaExistia: boolean;
};

export type PedidoImportacaoCore = {
  id: number;
  empresaId: number;
  numero: number;
  clienteId: number;
  usuarioId: number | null;
  origem: string;
  status: string;
  prazoEntrega: string | null;
  subtotal: number;
  desconto: number;
  acrescimo: number;
  total: number;
  totalPago: number;
  observacoes: string | null;
};

export type ClienteImportacaoCore = {
  nome: string;
  documento: string | null;
};

export type ItemImportacaoCore = {
  id: number;
  itemId: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  largura: number | null;
  altura: number | null;
  unidadeComercial: string;
  precoUnitario: number;
  desconto: number;
  total: number;
  acabamentos: string | null;
  detalheCalculo: unknown;
  ncm: string | null;
  cfop: string | null;
  codigoServico: string | null;
  naturezaFiscal: string;
};

export type RepositorioImportacaoCore = {
  lockPedido: (pedidoId: number, empresaId: number) => Promise<boolean>;
  unlockPedido?: () => void;
  buscarVendaExistente: (pedidoId: number, empresaId: number) => Promise<{ id: number } | null>;
  buscarPedido: (pedidoId: number, empresaId: number) => Promise<PedidoImportacaoCore | null>;
  buscarCliente: (clienteId: number, empresaId: number) => Promise<ClienteImportacaoCore | null>;
  buscarItens: (pedidoId: number) => Promise<ItemImportacaoCore[]>;
  obterProximoNumero: (empresaId: number) => Promise<number>;
  criarVenda: (dados: Record<string, unknown>) => Promise<{ id: number }>;
  criarItensVenda: (itens: Record<string, unknown>[]) => Promise<void>;
};

export function montarChaveImportacao(empresaId: number, pedidoId: number) {
  return `empresa:${empresaId}:pedido:${pedidoId}:importacao-venda`;
}

export function calcularSaldoPendentePedido(pedido: Pick<PedidoImportacaoCore, "total" | "totalPago">) {
  const bruto = Number(pedido.total ?? 0);
  const recebido = Number(pedido.totalPago ?? 0);

  if (!Number.isFinite(bruto) || bruto < 0) {
    throw new Error("Inconsistencia financeira: o total do pedido deve ser maior ou igual a zero.");
  }
  if (!Number.isFinite(recebido) || recebido < 0) {
    throw new Error("Inconsistencia financeira: o recebido do pedido deve ser maior ou igual a zero.");
  }
  if (recebido > bruto) {
    throw new Error("Inconsistencia financeira: recebido excede o total do pedido.");
  }

  const saldo = bruto - recebido;
  if (!Number.isFinite(saldo) || saldo < 0) {
    throw new Error("Inconsistencia financeira: saldo pendente negativo.");
  }
  return Math.round(saldo * 100) / 100;
}

export async function executarImportacaoVenda(
  params: {
    empresaId: number;
    pedidoId: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
  repositorio: RepositorioImportacaoCore,
): Promise<ResultadoImportacaoVenda> {
  try {
    const bloqueado = await repositorio.lockPedido(params.pedidoId, params.empresaId);
    if (!bloqueado) throw new Error("Pedido nao encontrado.");

    const existente = await repositorio.buscarVendaExistente(params.pedidoId, params.empresaId);
    if (existente) return { vendaId: existente.id, jaExistia: true };

    const pedido = await repositorio.buscarPedido(params.pedidoId, params.empresaId);
    if (!pedido) throw new Error("Pedido nao encontrado.");
    if (pedido.status === "cancelado") throw new Error("Pedido cancelado nao pode ser importado para venda.");

    const cliente = await repositorio.buscarCliente(pedido.clienteId, params.empresaId);
    if (!cliente) throw new Error("Cliente do pedido nao encontrado.");

    const itensPedido = await repositorio.buscarItens(params.pedidoId);
    if (!itensPedido.length) throw new Error("Pedido sem itens nao pode ser importado para venda.");

    const numero = await repositorio.obterProximoNumero(params.empresaId);
    const saldoPendente = calcularSaldoPendentePedido(pedido);
    const chaveImportacao = montarChaveImportacao(params.empresaId, params.pedidoId);

    const venda = await repositorio.criarVenda({
      empresaId: params.empresaId,
      pedidoId: pedido.id,
      numero,
      clienteId: pedido.clienteId,
      usuarioId: params.usuarioId ?? null,
      origem: params.origem,
      status: "aberta",
      pedidoNumeroSnapshot: pedido.numero,
      pedidoOrigemSnapshot: pedido.origem,
      pedidoStatusSnapshot: pedido.status,
      clienteNomeSnapshot: cliente.nome,
      clienteDocumentoSnapshot: cliente.documento,
      pedidoPrazoEntregaSnapshot: pedido.prazoEntrega,
      pedidoObservacoesSnapshot: pedido.observacoes,
      subtotalSnapshot: pedido.subtotal,
      descontoSnapshot: pedido.desconto,
      acrescimoSnapshot: pedido.acrescimo,
      totalSnapshot: pedido.total,
      totalPagoSnapshot: pedido.totalPago,
      saldoPendenteSnapshot: saldoPendente,
      chaveImportacao,
    });

    await repositorio.criarItensVenda(itensPedido.map((it) => ({
      vendaId: venda.id,
      pedidoItemId: it.id,
      itemId: it.itemId,
      codigoSnapshot: it.codigo,
      descricaoSnapshot: it.descricao,
      quantidadeSnapshot: it.quantidade,
      larguraSnapshot: it.largura,
      alturaSnapshot: it.altura,
      unidadeComercialSnapshot: it.unidadeComercial,
      precoUnitarioSnapshot: it.precoUnitario,
      descontoSnapshot: it.desconto,
      totalSnapshot: it.total,
      acabamentosSnapshot: it.acabamentos,
      detalheCalculoSnapshot: it.detalheCalculo ?? null,
      ncmSnapshot: it.ncm,
      cfopSnapshot: it.cfop,
      codigoServicoSnapshot: it.codigoServico,
      naturezaFiscalSnapshot: it.naturezaFiscal,
    })));

    return { vendaId: venda.id, jaExistia: false };
  } finally {
    repositorio.unlockPedido?.();
  }
}
