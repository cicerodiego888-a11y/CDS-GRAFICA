export type NfceVendaSnapshotLinha = {
  id: number;
  empresaId: number;
  numeroVenda: number;
  pedidoId: number;
  clienteId: number | null;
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
  | "DADO_FISCAL_AUSENTE"
  | "ORIGEM_INVALIDA"
  | "VENDA_NAO_CONFIRMADA"
  | "SERVICO_GRAFICO"
  | "TRATAMENTO_FISCAL_NAO_CONFIGURADO"
  | "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL"
  | "VENDA_NAO_ELEGIVEL";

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
  if (first.clienteId == null) {
    throw new NfceVendaSnapshotError(
      "DADO_COMERCIAL_AUSENTE",
      "Venda sem cliente não pode alimentar NFC-e oficial.",
    );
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

export type NfcePdvSnapshotItemLinha = {
  id: number;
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
  ncmSnapshot: string | null;
  cfopSnapshot: string | null;
  codigoServicoSnapshot: string | null;
  naturezaFiscalSnapshot: string;
  fiscalParaPdvSnapshot: boolean | null;
  cstSnapshot?: string | null;
  csosnSnapshot?: string | null;
  origemMercadoriaSnapshot?: string | null;
  cestSnapshot?: string | null;
  aliquotaIcmsSnapshot?: number | null;
  aliquotaPisSnapshot?: number | null;
  aliquotaCofinsSnapshot?: number | null;
  cstIbsCbsSnapshot?: string | null;
  cClassTribSnapshot?: string | null;
  detalheCalculoSnapshot: {
    observacao?: string;
    parcelaVenda?: {
      quantidadeFiscal?: unknown;
      quantidadeNaoFiscal?: unknown;
      valorFiscal?: unknown;
      valorNaoFiscal?: unknown;
    } | null;
  } | null;
};

export type NfcePdvSnapshotLeitura = {
  venda: {
    id: number;
    empresaId: number;
    numeroVenda: number;
    pedidoId: number | null;
    clienteId: number | null;
    origem: string;
    statusVenda: string;
    fiscalStatus: string | null;
    clienteNomeSnapshot: string;
    clienteDocumentoSnapshot: string | null;
    subtotalSnapshot: number;
    descontoSnapshot: number;
    acrescimoSnapshot: number;
    totalSnapshot: number;
    totalPagoSnapshot: number;
    emitenteRazaoSocialSnapshot?: string | null;
    emitenteNomeFantasiaSnapshot?: string | null;
    emitenteCnpjSnapshot?: string | null;
    emitenteInscricaoEstadualSnapshot?: string | null;
    emitenteInscricaoMunicipalSnapshot?: string | null;
    emitenteCepSnapshot?: string | null;
    emitenteEnderecoSnapshot?: string | null;
    emitenteNumeroSnapshot?: string | null;
    emitenteBairroSnapshot?: string | null;
    emitenteCidadeSnapshot?: string | null;
    emitenteUfSnapshot?: string | null;
    emitenteCodigoMunicipioIbgeSnapshot?: string | null;
    regimeTributarioSnapshot?: string | null;
  } | null;
  itens: readonly NfcePdvSnapshotItemLinha[];
};

export type NfcePdvSnapshotItem = Readonly<{
  vendaItemId: number;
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
  ncm: string;
  cfop: string;
  codigoServico: string | null;
  naturezaFiscal: "mercadoria";
  fiscalParaPdvSnapshot: true;
  /** CG-PRODUTO-01 — parcela que compõe o documento fiscal (pode ser parcial). */
  quantidadeFiscal: number;
  quantidadeNaoFiscal: number;
  valorFiscal: number;
  valorNaoFiscal: number;
  /** true quando a parcela veio de detalhe_calculo_snapshot.parcelaVenda. */
  parcelaPersistida: boolean;
  cst: string | null;
  csosn: string | null;
  origemMercadoria: string | null;
  cest: string | null;
  aliquotaIcms: number | null;
  aliquotaPis: number | null;
  aliquotaCofins: number | null;
  cstIbsCbs: string | null;
  cClassTrib: string | null;
}>;

export type NfcePdvSnapshotEmitente = Readonly<{
  razaoSocial: string | null;
  nomeFantasia: string | null;
  cnpj: string | null;
  inscricaoEstadual: string | null;
  inscricaoMunicipal: string | null;
  cep: string | null;
  endereco: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  codigoMunicipioIbge: string | null;
  regimeTributario: string | null;
}>;

export type NfcePdvSnapshotFiscal = Readonly<{
  vendaId: number;
  empresaId: number;
  numeroVenda: number;
  pedidoId: null;
  origem: "pdv";
  statusVenda: "confirmada";
  fiscalStatus: string | null;
  clienteId: number;
  clienteNome: string;
  clienteDocumento: string | null;
  valores: Readonly<{
    subtotal: number;
    desconto: number;
    acrescimo: number;
    total: number;
    totalPago: number;
  }>;
  emitente: NfcePdvSnapshotEmitente;
  itens: readonly NfcePdvSnapshotItem[];
}>;

export type LeitorSnapshotFiscalPdv = (
  params: NfceVendaSnapshotParams,
) => Promise<NfcePdvSnapshotLeitura>;

function origemCatalogoHistorica(detalhe: { observacao?: string } | null): string | null {
  const observacao = detalhe?.observacao;
  if (typeof observacao !== "string" || !observacao.startsWith("pdv:")) return null;
  return observacao.slice(4);
}

// CG-PRODUTO-01 — parcela fiscal/gerencial persistida em detalhe_calculo_snapshot.
type ParcelaVendaSnapshot = {
  quantidadeFiscal: string;
  quantidadeNaoFiscal: string;
  valorFiscal: string;
  valorNaoFiscal: string;
};

function lerParcelaVenda(detalhe: NfcePdvSnapshotItemLinha["detalheCalculoSnapshot"]): ParcelaVendaSnapshot | null {
  const bruta = detalhe?.parcelaVenda;
  if (!bruta || typeof bruta !== "object") return null;
  const campos = ["quantidadeFiscal", "quantidadeNaoFiscal", "valorFiscal", "valorNaoFiscal"] as const;
  const saida: Record<string, string> = {};
  for (const campo of campos) {
    const valor = bruta[campo];
    if (typeof valor !== "string" && typeof valor !== "number") return null;
    saida[campo] = String(valor);
  }
  return saida as unknown as ParcelaVendaSnapshot;
}

function decimal4Snapshot(valor: string): bigint | null {
  const texto = String(valor).trim();
  if (!/^\d+(?:\.\d{1,4})?$/.test(texto)) return null;
  const [inteiro, frac = ""] = texto.split(".");
  return BigInt(inteiro) * BigInt(10000) + BigInt((frac + "0000").slice(0, 4));
}

function centavosSnapshot(valor: string): bigint | null {
  const texto = String(valor).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) return null;
  const [inteiro, frac = ""] = texto.split(".");
  return BigInt(inteiro) * BigInt(100) + BigInt((frac + "00").slice(0, 2));
}

function textoHistoricoOpcional(valor: string | null | undefined): string | null {
  return valor ?? null;
}

function aliquotaHistoricaOpcional(valor: number | null | undefined): number | null {
  return valor ?? null;
}

function campoFiscalHistorico(valor: string | null, campo: string): string {
  if (valor === null || valor.trim() === "") {
    throw new NfceVendaSnapshotError(
      "DADO_FISCAL_AUSENTE",
      `Snapshot da venda sem o campo obrigatório ${campo}. O cadastro atual não completa o histórico.`,
    );
  }
  return valor;
}

export function montarSnapshotFiscalVendaPdv(
  params: NfceVendaSnapshotParams,
  leitura: NfcePdvSnapshotLeitura,
): NfcePdvSnapshotFiscal {
  validarIdentificadores(params);
  const venda = leitura.venda;
  if (!venda || venda.id !== params.vendaId || venda.empresaId !== params.empresaId) {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_ENCONTRADA",
      "Venda não encontrada na empresa informada.",
    );
  }
  if (venda.origem !== "pdv") {
    throw new NfceVendaSnapshotError(
      "ORIGEM_INVALIDA",
      `Venda ${venda.id} tem origem ${venda.origem}. A preparação fiscal desta etapa aceita somente origem pdv.`,
    );
  }
  if (venda.statusVenda !== "confirmada") {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_CONFIRMADA",
      `Venda ${venda.id} não está confirmada. Status atual: ${venda.statusVenda}.`,
    );
  }
  if (venda.pedidoId != null) {
    throw new NfceVendaSnapshotError(
      "VENDA_INCONSISTENTE",
      `Venda PDV ${venda.id} possui pedido_id ${venda.pedidoId}. A preparação desta etapa lê venda PDV sem pedido.`,
    );
  }
  if (venda.clienteId == null) {
    throw new NfceVendaSnapshotError(
      "DADO_COMERCIAL_AUSENTE",
      "Venda sem cliente não pode alimentar NFC-e oficial.",
    );
  }
  if (leitura.itens.length === 0) {
    throw new NfceVendaSnapshotError("SEM_ITENS", "Venda sem itens não pode alimentar NFC-e.");
  }

  const pendencias: string[] = [];
  const itens: NfcePdvSnapshotItem[] = [];

  for (const item of leitura.itens) {
    const origemHistorica = origemCatalogoHistorica(item.detalheCalculoSnapshot);
    if (item.fiscalParaPdvSnapshot == null) {
      pendencias.push(`item ${item.id}: tratamento fiscal no PDV não configurado no snapshot`);
      continue;
    }
    if (!item.fiscalParaPdvSnapshot) continue;

    // Serviço e não mercadoria são rejeitados antes da parcela: mesmo com
    // parcela fiscal zerada o item não pode ser omitido em silêncio.
    if (origemHistorica === "servico_grafico" || item.naturezaFiscalSnapshot === "servico") {
      pendencias.push(`item ${item.id}: serviço gráfico não é elegível para NFC-e`);
      continue;
    }
    if (item.naturezaFiscalSnapshot !== "mercadoria") {
      pendencias.push(
        `item ${item.id}: natureza fiscal ${item.naturezaFiscalSnapshot || "ausente"} não é mercadoria`,
      );
      continue;
    }

    // CG-PRODUTO-01 — quando a parcela foi persistida, ela é a autoridade:
    // o documento fiscal recebe somente quantidade/valor fiscais da linha.
    // Vendas antigas (sem parcelaVenda) mantêm a semântica integral do flag.
    const parcela = lerParcelaVenda(item.detalheCalculoSnapshot);
    const parcelaPersistida = parcela != null;
    let quantidadeFiscal = 0;
    let quantidadeNaoFiscal = 0;
    let valorFiscal = 0;
    let valorNaoFiscal = 0;
    if (parcela) {
      const qtdVendida = decimal4Snapshot(String(item.quantidadeSnapshot));
      const qf = decimal4Snapshot(parcela.quantidadeFiscal);
      const qnf = decimal4Snapshot(parcela.quantidadeNaoFiscal);
      const vf = centavosSnapshot(parcela.valorFiscal);
      const vnf = centavosSnapshot(parcela.valorNaoFiscal);
      const totalCent = BigInt(Math.round(exigirNumero(item.totalSnapshot, `itens[${item.id}].total`) * 100));
      const divergente =
        qtdVendida == null || qf == null || qnf == null || vf == null || vnf == null
        || qf + qnf !== qtdVendida
        || qf < BigInt(0) || qnf < BigInt(0)
        || vf + vnf !== totalCent
        || vf < BigInt(0) || vnf < BigInt(0);
      if (divergente) {
        pendencias.push(`item ${item.id}: parcela fiscal/gerencial diverge do total vendido`);
        continue;
      }
      quantidadeFiscal = Number(parcela.quantidadeFiscal);
      quantidadeNaoFiscal = Number(parcela.quantidadeNaoFiscal);
      valorFiscal = Number(parcela.valorFiscal);
      valorNaoFiscal = Number(parcela.valorNaoFiscal);
      if (qf === BigInt(0)) continue; // linha 100% gerencial: fora do documento fiscal
    } else {
      quantidadeFiscal = item.quantidadeSnapshot;
      valorFiscal = item.totalSnapshot;
    }

    if (item.ncmSnapshot == null || item.ncmSnapshot.trim() === "") {
      pendencias.push(`item ${item.id}: ncm ausente`);
      continue;
    }
    if (item.cfopSnapshot == null || item.cfopSnapshot.trim() === "") {
      pendencias.push(`item ${item.id}: cfop ausente`);
      continue;
    }
    itens.push(Object.freeze({
      vendaItemId: item.id,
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
      ncm: campoFiscalHistorico(item.ncmSnapshot, `fiscal.itens[${item.id}].ncm`),
      cfop: campoFiscalHistorico(item.cfopSnapshot, `fiscal.itens[${item.id}].cfop`),
      codigoServico: item.codigoServicoSnapshot,
      naturezaFiscal: "mercadoria" as const,
      fiscalParaPdvSnapshot: true as const,
      quantidadeFiscal,
      quantidadeNaoFiscal,
      valorFiscal,
      valorNaoFiscal,
      parcelaPersistida,
      cst: textoHistoricoOpcional(item.cstSnapshot),
      csosn: textoHistoricoOpcional(item.csosnSnapshot),
      origemMercadoria: textoHistoricoOpcional(item.origemMercadoriaSnapshot),
      cest: textoHistoricoOpcional(item.cestSnapshot),
      aliquotaIcms: aliquotaHistoricaOpcional(item.aliquotaIcmsSnapshot),
      aliquotaPis: aliquotaHistoricaOpcional(item.aliquotaPisSnapshot),
      aliquotaCofins: aliquotaHistoricaOpcional(item.aliquotaCofinsSnapshot),
      cstIbsCbs: textoHistoricoOpcional(item.cstIbsCbsSnapshot),
      cClassTrib: textoHistoricoOpcional(item.cClassTribSnapshot),
    }));
  }

  if (pendencias.length > 0) {
    const vendaMista = itens.length > 0;
    const soTratamento = pendencias.every((texto) => texto.includes("tratamento fiscal no PDV"));
    const soServico = !vendaMista && pendencias.every((texto) => texto.includes("serviço gráfico"));
    const soNatureza = !vendaMista && pendencias.every((texto) => texto.includes("não é mercadoria"));
    const soFiscal = !vendaMista && pendencias.every((texto) => texto.includes("ausente"));
    const codigo = soTratamento
      ? "TRATAMENTO_FISCAL_NAO_CONFIGURADO"
      : soServico
      ? "SERVICO_GRAFICO"
      : soNatureza
        ? "ITEM_NAO_MERCADORIA"
        : soFiscal
          ? "DADO_FISCAL_AUSENTE"
          : "VENDA_NAO_ELEGIVEL";
    throw new NfceVendaSnapshotError(
      codigo,
      `Preparação fiscal recusada integralmente. Pendências: ${pendencias.join("; ")}.`,
    );
  }

  if (itens.length === 0) {
    throw new NfceVendaSnapshotError(
      "SEM_ITENS",
      "A venda não possui itens classificados para composição fiscal.",
    );
  }

  return Object.freeze({
    vendaId: venda.id,
    empresaId: venda.empresaId,
    numeroVenda: venda.numeroVenda,
    pedidoId: null,
    origem: "pdv" as const,
    statusVenda: "confirmada" as const,
    fiscalStatus: venda.fiscalStatus,
    clienteId: venda.clienteId,
    clienteNome: exigirTexto(venda.clienteNomeSnapshot, "cliente.nome"),
    clienteDocumento: venda.clienteDocumentoSnapshot,
    valores: Object.freeze({
      subtotal: exigirNumero(venda.subtotalSnapshot, "subtotal"),
      desconto: exigirNumero(venda.descontoSnapshot, "desconto"),
      acrescimo: exigirNumero(venda.acrescimoSnapshot, "acrescimo"),
      total: exigirNumero(venda.totalSnapshot, "total"),
      totalPago: exigirNumero(venda.totalPagoSnapshot, "totalPago"),
    }),
    emitente: Object.freeze({
      razaoSocial: textoHistoricoOpcional(venda.emitenteRazaoSocialSnapshot),
      nomeFantasia: textoHistoricoOpcional(venda.emitenteNomeFantasiaSnapshot),
      cnpj: textoHistoricoOpcional(venda.emitenteCnpjSnapshot),
      inscricaoEstadual: textoHistoricoOpcional(venda.emitenteInscricaoEstadualSnapshot),
      inscricaoMunicipal: textoHistoricoOpcional(venda.emitenteInscricaoMunicipalSnapshot),
      cep: textoHistoricoOpcional(venda.emitenteCepSnapshot),
      endereco: textoHistoricoOpcional(venda.emitenteEnderecoSnapshot),
      numero: textoHistoricoOpcional(venda.emitenteNumeroSnapshot),
      bairro: textoHistoricoOpcional(venda.emitenteBairroSnapshot),
      cidade: textoHistoricoOpcional(venda.emitenteCidadeSnapshot),
      uf: textoHistoricoOpcional(venda.emitenteUfSnapshot),
      codigoMunicipioIbge: textoHistoricoOpcional(venda.emitenteCodigoMunicipioIbgeSnapshot),
      regimeTributario: textoHistoricoOpcional(venda.regimeTributarioSnapshot),
    }),
    itens: Object.freeze(itens),
  });
}

export async function prepararSnapshotFiscalVendaPdv(
  params: NfceVendaSnapshotParams,
  lerVenda: LeitorSnapshotFiscalPdv,
): Promise<NfcePdvSnapshotFiscal> {
  validarIdentificadores(params);
  const leitura = await lerVenda(params);
  return montarSnapshotFiscalVendaPdv(params, leitura);
}
