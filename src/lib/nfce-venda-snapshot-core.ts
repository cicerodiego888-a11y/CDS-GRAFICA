export type NfceVendaSnapshotLinha = {
  id: number;
  empresaId: number;
  numeroVenda: number;
  pedidoId: number;
  clienteId: number;
  statusVenda: string;
  pedidoNumeroSnapshot: number;
  pedidoOrigemSnapshot: string;
  pedidoStatusSnapshot: string;
  pedidoStatusAtual: string;
  clienteNomeSnapshot: string;
  clienteDocumentoSnapshot: string | null;
  subtotalSnapshot: number;
  descontoSnapshot: number;
  acrescimoSnapshot: number;
  totalSnapshot: number;
  totalPagoSnapshot: number;
  saldoPendenteSnapshot: number;
  item: {
    id: number;
    pedidoItemId: number | null;
    itemIdSnapshot: number;
    codigoSnapshot: string;
    descricaoSnapshot: string;
    quantidadeSnapshot: number;
    larguraSnapshot: number | null;
    alturaSnapshot: number | null;
    unidadeComercialSnapshot: string;
    precoUnitarioSnapshot: number;
    descontoSnapshot: number;
    totalSnapshot: number;
    acabamentosSnapshot: string | null;
    ncmSnapshot: string | null;
    cfopSnapshot: string | null;
    codigoServicoSnapshot: string | null;
    naturezaFiscalSnapshot: string;
  } | null;
};

export type NfceVendaSnapshotItem = Readonly<{
  vendaItemId: number;
  pedidoItemId: number | null;
  itemIdSnapshot: number;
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
  ncm: string;
  cfop: string;
  codigoServico: string | null;
  naturezaFiscal: "mercadoria";
}>;

export type NfceVendaSnapshot = Readonly<{
  vendaId: number;
  empresaId: number;
  numeroVenda: number;
  pedidoId: number;
  pedidoNumero: number;
  pedidoOrigem: string;
  pedidoStatusSnapshot: string;
  pedidoStatusAtual: "concluido";
  clienteId: number;
  clienteNome: string;
  clienteDocumento: string | null;
  valores: Readonly<{
    subtotal: number;
    desconto: number;
    acrescimo: number;
    total: number;
  }>;
  financeiroNaImportacao: Readonly<{
    totalPago: number;
    saldoPendente: number;
  }>;
  itens: readonly NfceVendaSnapshotItem[];
}>;

export type NfcePedidoItemAtual = {
  id: number;
  itemId: number;
  descricao: string;
  quantidade: number;
  largura: number | null;
  altura: number | null;
  precoUnitario: number;
  desconto: number;
  total: number;
  acabamentos: string | null;
};

export type NfcePedidoAtual = {
  id: number;
  empresaId: number;
  numero: number;
  origem: string;
  clienteId: number;
  status: string;
  subtotal: number;
  desconto: number;
  acrescimo: number;
  total: number;
  totalPago: number;
  itens: readonly NfcePedidoItemAtual[];
};

export type NfceVendaSnapshotLeitura = {
  linhas: readonly NfceVendaSnapshotLinha[];
  pedidoAtual: NfcePedidoAtual | null;
};

export type NfceSituacaoFinanceira = "pendente" | "parcial" | "quitada";

export type NfceVendaPreparacao = Readonly<{
  snapshot: NfceVendaSnapshot;
  situacaoFinanceiraAtual: Readonly<{
    status: NfceSituacaoFinanceira;
    total: number;
    totalPago: number;
    saldoPendente: number;
  }>;
}>;

export type NfceVendaSnapshotErrorCode =
  | "IDENTIFICADOR_INVALIDO"
  | "VENDA_NAO_ENCONTRADA"
  | "VENDA_INATIVA"
  | "VENDA_NAO_FINALIZADA"
  | "VENDA_INCONSISTENTE"
  | "PEDIDO_ALTERADO_APOS_SNAPSHOT"
  | "FINANCEIRO_INCONSISTENTE"
  | "SEM_ITENS"
  | "ITEM_NAO_MERCADORIA"
  | "DADO_COMERCIAL_AUSENTE"
  | "DADO_FISCAL_AUSENTE";

export class NfceVendaSnapshotError extends Error {
  readonly codigo: NfceVendaSnapshotErrorCode;

  constructor(
    codigo: NfceVendaSnapshotErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "NfceVendaSnapshotError";
    this.codigo = codigo;
  }
}

export type NfceVendaSnapshotParams = {
  empresaId: number;
  vendaId: number;
};

export type LeitorLinhasNfceVenda = (
  params: NfceVendaSnapshotParams,
) => Promise<NfceVendaSnapshotLeitura>;

function exigirTexto(value: string | null, campo: string) {
  if (value === null || value.trim() === "") {
    throw new NfceVendaSnapshotError(
      campo.startsWith("fiscal.") ? "DADO_FISCAL_AUSENTE" : "DADO_COMERCIAL_AUSENTE",
      `Snapshot da venda sem o campo obrigatório ${campo}.`,
    );
  }
  return value;
}

function exigirNumero(value: number, campo: string) {
  if (!Number.isFinite(value)) {
    throw new NfceVendaSnapshotError(
      "VENDA_INCONSISTENTE",
      `Snapshot da venda contém valor inválido em ${campo}.`,
    );
  }
  return value;
}

function validarIdentificadores({ empresaId, vendaId }: NfceVendaSnapshotParams) {
  if (
    !Number.isSafeInteger(empresaId) || empresaId <= 0
    || !Number.isSafeInteger(vendaId) || vendaId <= 0
  ) {
    throw new NfceVendaSnapshotError(
      "IDENTIFICADOR_INVALIDO",
      "Empresa ou venda inválida para leitura do snapshot NFC-e.",
    );
  }
}

export function classificarSituacaoFinanceiraNfce(
  total: number,
  totalPago: number,
): NfceVendaPreparacao["situacaoFinanceiraAtual"] {
  if (
    !Number.isFinite(total)
    || !Number.isFinite(totalPago)
    || total < 0
    || totalPago < 0
    || totalPago > total
  ) {
    throw new NfceVendaSnapshotError(
      "FINANCEIRO_INCONSISTENTE",
      "Total ou valor pago do pedido está inválido.",
    );
  }

  const saldoPendente = Math.max(0, Math.round((total - totalPago) * 100) / 100);
  const status: NfceSituacaoFinanceira = totalPago === total
    ? "quitada"
    : totalPago === 0
      ? "pendente"
      : "parcial";

  return Object.freeze({ status, total, totalPago, saldoPendente });
}

function exigirPedidoAtual(
  snapshot: NfceVendaSnapshot,
  pedido: NfcePedidoAtual | null,
): NfceVendaPreparacao["situacaoFinanceiraAtual"] {
  if (!pedido || pedido.id !== snapshot.pedidoId || pedido.empresaId !== snapshot.empresaId) {
    throw new NfceVendaSnapshotError(
      "VENDA_INCONSISTENTE",
      "Pedido atual não corresponde ao pedido vinculado ao snapshot da venda.",
    );
  }
  if (pedido.status !== "concluido") {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_FINALIZADA",
      "A venda só pode alimentar NFC-e após a conclusão do pedido vinculado.",
    );
  }
  if (pedido.clienteId !== snapshot.clienteId) {
    throw new NfceVendaSnapshotError(
      "PEDIDO_ALTERADO_APOS_SNAPSHOT",
      "O cliente do pedido diverge do snapshot da venda.",
    );
  }
  if (
    pedido.numero !== snapshot.pedidoNumero
    || pedido.origem !== snapshot.pedidoOrigem
  ) {
    throw new NfceVendaSnapshotError(
      "PEDIDO_ALTERADO_APOS_SNAPSHOT",
      "A identificação ou origem do pedido diverge do snapshot da venda.",
    );
  }

  const headerAtual = [pedido.subtotal, pedido.desconto, pedido.acrescimo, pedido.total];
  const headerSnapshot = [
    snapshot.valores.subtotal,
    snapshot.valores.desconto,
    snapshot.valores.acrescimo,
    snapshot.valores.total,
  ];
  if (headerAtual.some((value, index) => value !== headerSnapshot[index])) {
    throw new NfceVendaSnapshotError(
      "PEDIDO_ALTERADO_APOS_SNAPSHOT",
      "Os totais atuais do pedido divergem do snapshot da venda.",
    );
  }

  const pedidoItens = new Map<number, NfcePedidoItemAtual>();
  for (const item of pedido.itens) {
    if (pedidoItens.has(item.id)) {
      throw new NfceVendaSnapshotError(
        "PEDIDO_ALTERADO_APOS_SNAPSHOT",
        "O pedido possui linhas duplicadas na leitura do snapshot.",
      );
    }
    pedidoItens.set(item.id, item);
  }
  if (pedidoItens.size !== snapshot.itens.length) {
    throw new NfceVendaSnapshotError(
      "PEDIDO_ALTERADO_APOS_SNAPSHOT",
      "A quantidade de itens do pedido diverge do snapshot da venda.",
    );
  }

  const referenciasVinculadas = new Set<number>();
  for (const item of snapshot.itens) {
    if (item.pedidoItemId === null || referenciasVinculadas.has(item.pedidoItemId)) {
      throw new NfceVendaSnapshotError(
        "PEDIDO_ALTERADO_APOS_SNAPSHOT",
        "As linhas históricas não possuem vínculo único com os itens do pedido.",
      );
    }
    referenciasVinculadas.add(item.pedidoItemId);
    const atual = pedidoItens.get(item.pedidoItemId);
    if (
      !atual
      || atual.itemId !== item.itemIdSnapshot
      || atual.descricao !== item.descricao
      || atual.quantidade !== item.quantidade
      || atual.largura !== item.largura
      || atual.altura !== item.altura
      || atual.precoUnitario !== item.precoUnitario
      || atual.desconto !== item.desconto
      || atual.total !== item.total
      || atual.acabamentos !== item.acabamentos
    ) {
      throw new NfceVendaSnapshotError(
        "PEDIDO_ALTERADO_APOS_SNAPSHOT",
        "Os itens atuais do pedido divergem do snapshot da venda.",
      );
    }
  }

  return classificarSituacaoFinanceiraNfce(pedido.total, pedido.totalPago);
}

export function montarSnapshotNfceVenda(
  params: NfceVendaSnapshotParams,
  rows: readonly NfceVendaSnapshotLinha[],
): NfceVendaSnapshot {
  validarIdentificadores(params);
  const first = rows[0];
  if (!first) {
    throw new NfceVendaSnapshotError("VENDA_NAO_ENCONTRADA", "Venda não encontrada na empresa informada.");
  }
  if (first.id !== params.vendaId || first.empresaId !== params.empresaId) {
    throw new NfceVendaSnapshotError("VENDA_NAO_ENCONTRADA", "Venda não encontrada na empresa informada.");
  }
  if (first.statusVenda !== "aberta") {
    throw new NfceVendaSnapshotError("VENDA_INATIVA", "Venda cancelada ou inativa não pode alimentar NFC-e.");
  }
  if (first.pedidoStatusAtual !== "concluido") {
    throw new NfceVendaSnapshotError("VENDA_NAO_FINALIZADA", "A venda só pode alimentar NFC-e após a conclusão do pedido vinculado.");
  }
  if (!Number.isSafeInteger(first.pedidoId) || first.pedidoId <= 0) {
    throw new NfceVendaSnapshotError("VENDA_INCONSISTENTE", "Pedido vinculado à venda inválido.");
  }

  const itens = rows.flatMap((row) => {
    if (row.id !== first.id || row.empresaId !== first.empresaId || row.pedidoId !== first.pedidoId) {
      throw new NfceVendaSnapshotError("VENDA_INCONSISTENTE", "A consulta retornou dados de mais de uma venda.");
    }
    if (!row.item) return [];
    if (row.item.naturezaFiscalSnapshot !== "mercadoria") {
      throw new NfceVendaSnapshotError(
        "ITEM_NAO_MERCADORIA",
        `O item ${row.item.id} não está classificado como mercadoria no snapshot.`,
      );
    }

    const item = row.item;
    return [Object.freeze({
      vendaItemId: item.id,
      pedidoItemId: item.pedidoItemId,
      itemIdSnapshot: item.itemIdSnapshot,
      codigo: exigirTexto(item.codigoSnapshot, `itens[${item.id}].codigo`),
      descricao: exigirTexto(item.descricaoSnapshot, `itens[${item.id}].descricao`),
      quantidade: exigirNumero(item.quantidadeSnapshot, `itens[${item.id}].quantidade`),
      largura: item.larguraSnapshot,
      altura: item.alturaSnapshot,
      unidadeComercial: exigirTexto(item.unidadeComercialSnapshot, `itens[${item.id}].unidadeComercial`),
      precoUnitario: exigirNumero(item.precoUnitarioSnapshot, `itens[${item.id}].precoUnitario`),
      desconto: exigirNumero(item.descontoSnapshot, `itens[${item.id}].desconto`),
      total: exigirNumero(item.totalSnapshot, `itens[${item.id}].total`),
      acabamentos: item.acabamentosSnapshot,
      ncm: exigirTexto(item.ncmSnapshot, `fiscal.itens[${item.id}].ncm`),
      cfop: exigirTexto(item.cfopSnapshot, `fiscal.itens[${item.id}].cfop`),
      codigoServico: item.codigoServicoSnapshot,
      naturezaFiscal: "mercadoria" as const,
    })];
  });

  if (itens.length === 0) {
    throw new NfceVendaSnapshotError("SEM_ITENS", "Venda sem itens não pode alimentar NFC-e.");
  }

  const valores = Object.freeze({
    subtotal: exigirNumero(first.subtotalSnapshot, "subtotal"),
    desconto: exigirNumero(first.descontoSnapshot, "desconto"),
    acrescimo: exigirNumero(first.acrescimoSnapshot, "acrescimo"),
    total: exigirNumero(first.totalSnapshot, "total"),
  });
  const financeiroNaImportacao = Object.freeze({
    totalPago: exigirNumero(first.totalPagoSnapshot, "totalPago"),
    saldoPendente: exigirNumero(first.saldoPendenteSnapshot, "saldoPendente"),
  });

  return Object.freeze({
    vendaId: first.id,
    empresaId: first.empresaId,
    numeroVenda: first.numeroVenda,
    pedidoId: first.pedidoId,
    pedidoNumero: first.pedidoNumeroSnapshot,
    pedidoOrigem: first.pedidoOrigemSnapshot,
    pedidoStatusSnapshot: first.pedidoStatusSnapshot,
    pedidoStatusAtual: "concluido" as const,
    clienteId: first.clienteId,
    clienteNome: exigirTexto(first.clienteNomeSnapshot, "cliente.nome"),
    clienteDocumento: first.clienteDocumentoSnapshot,
    valores,
    financeiroNaImportacao,
    itens: Object.freeze(itens),
  });
}

export async function prepararSnapshotNfceVenda(
  params: NfceVendaSnapshotParams,
  lerLinhas: LeitorLinhasNfceVenda,
): Promise<NfceVendaPreparacao> {
  validarIdentificadores(params);
  const leitura = await lerLinhas(params);
  const snapshot = montarSnapshotNfceVenda(params, leitura.linhas);
  const situacaoFinanceiraAtual = exigirPedidoAtual(snapshot, leitura.pedidoAtual);
  return Object.freeze({ snapshot, situacaoFinanceiraAtual });
}

export async function lerSnapshotNfceVenda(
  params: NfceVendaSnapshotParams,
  lerLinhas: LeitorLinhasNfceVenda,
): Promise<NfceVendaSnapshot> {
  return (await prepararSnapshotNfceVenda(params, lerLinhas)).snapshot;
}
