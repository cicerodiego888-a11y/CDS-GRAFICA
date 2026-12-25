/**
 * CG-NFCE-65-09 — composição fiscal dos itens da NFC-e.
 * Recebe somente o snapshot histórico já preparado da venda PDV.
 * Não consulta cadastro, não gera XML e não altera a venda.
 */

import {
  NfceVendaSnapshotError,
  type NfcePdvSnapshotFiscal,
  type NfcePdvSnapshotItem,
} from "./nfce-venda-snapshot-core.ts";
import {
  validarElegibilidadeFiscalComposicao,
  type EvidenciaElegibilidadeFiscal,
} from "./nfce-elegibilidade-composicao-core.ts";

export type NfceComposicaoItem = Readonly<{
  vendaItemId: number;
  itemIdSnapshot: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  unidadeComercial: string;
  precoUnitario: number;
  desconto: number;
  total: number;
  ncm: string;
  cfop: string;
  naturezaFiscal: "mercadoria";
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

export type NfceComposicaoFiscal = Readonly<{
  modelo: "65";
  vendaId: number;
  empresaId: number;
  numeroVenda: number;
  origem: "pdv";
  statusVenda: "confirmada";
  fiscalStatus: string | null;
  clienteId: number;
  clienteNome: string;
  clienteDocumento: string | null;
  valores: NfcePdvSnapshotFiscal["valores"];
  itens: readonly NfceComposicaoItem[];
}>;

function textoObrigatorio(valor: string | null | undefined, campo: string, itemId: number): string {
  if (valor == null || valor.trim() === "") {
    throw new NfceVendaSnapshotError(
      "DADO_FISCAL_AUSENTE",
      `Composição fiscal recusada. Item ${itemId}: ${campo} ausente. O cadastro atual não completa o histórico.`,
    );
  }
  return valor;
}

function textoHistorico(valor: string | null | undefined): string | null {
  return valor ?? null;
}

function aliquotaHistorica(valor: number | null | undefined): number | null {
  return valor ?? null;
}

function recusarItem(item: NfcePdvSnapshotItem): never {
  const natureza = String(item.naturezaFiscal);
  if (natureza === "servico" || item.codigoServico) {
    throw new NfceVendaSnapshotError(
      "SERVICO_GRAFICO",
      `Composição fiscal recusada. Item ${item.vendaItemId} é serviço e não é elegível para NFC-e.`,
    );
  }
  throw new NfceVendaSnapshotError(
    "ITEM_NAO_MERCADORIA",
    `Composição fiscal recusada. Item ${item.vendaItemId} não está classificado como mercadoria.`,
  );
}

function comporItem(item: NfcePdvSnapshotItem): NfceComposicaoItem {
  if (String(item.naturezaFiscal) !== "mercadoria") recusarItem(item);
  if (item.codigoServico) recusarItem(item);

  // CG-PRODUTO-01 — o documento fiscal recebe somente a parcela fiscal:
  // quantidade e valor efetivamente consumidos do Estoque Fiscal.
  // Itens legados (sem parcela persistida) chegam com parcela = linha integral.
  const quantidadeFiscal = item.parcelaPersistida ? item.quantidadeFiscal : item.quantidade;
  const valorFiscal = item.parcelaPersistida ? item.valorFiscal : item.total;
  const precoUnitarioFiscal = quantidadeFiscal > 0
    ? Number((valorFiscal / quantidadeFiscal).toFixed(6))
    : item.precoUnitario;

  return Object.freeze({
    vendaItemId: item.vendaItemId,
    itemIdSnapshot: item.itemIdSnapshot,
    codigo: item.codigo,
    descricao: item.descricao,
    quantidade: quantidadeFiscal,
    unidadeComercial: item.unidadeComercial,
    precoUnitario: precoUnitarioFiscal,
    desconto: item.desconto,
    total: valorFiscal,
    ncm: textoObrigatorio(item.ncm, "ncm", item.vendaItemId),
    cfop: textoObrigatorio(item.cfop, "cfop", item.vendaItemId),
    naturezaFiscal: "mercadoria" as const,
    cst: textoHistorico(item.cst),
    csosn: textoHistorico(item.csosn),
    origemMercadoria: textoHistorico(item.origemMercadoria),
    cest: textoHistorico(item.cest),
    aliquotaIcms: aliquotaHistorica(item.aliquotaIcms),
    aliquotaPis: aliquotaHistorica(item.aliquotaPis),
    aliquotaCofins: aliquotaHistorica(item.aliquotaCofins),
    cstIbsCbs: textoHistorico(item.cstIbsCbs),
    cClassTrib: textoHistorico(item.cClassTrib),
  });
}

export function comporItensNfceDoSnapshot(
  snapshot: NfcePdvSnapshotFiscal,
  evidencia?: EvidenciaElegibilidadeFiscal | null,
): NfceComposicaoFiscal {
  validarElegibilidadeFiscalComposicao(snapshot, evidencia);
  if (snapshot.origem !== "pdv" || snapshot.statusVenda !== "confirmada" || snapshot.pedidoId !== null) {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_ELEGIVEL",
      "Composição fiscal recusada. A NFC-e desta etapa usa somente snapshot de venda PDV confirmada.",
    );
  }
  if (snapshot.itens.length === 0) {
    throw new NfceVendaSnapshotError("SEM_ITENS", "Composição fiscal recusada. Snapshot sem itens.");
  }
  if (snapshot.itens.some((item) => item.fiscalParaPdvSnapshot !== true)) {
    throw new NfceVendaSnapshotError(
      "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL",
      "Composição fiscal recusada. O conjunto contém item sem elegibilidade fiscal confirmada no snapshot.",
    );
  }

  const itens = snapshot.itens.map((item) => comporItem(item));
  const idsSnapshot = new Set(snapshot.itens.map((item) => item.vendaItemId));
  if (itens.some((item) => !idsSnapshot.has(item.vendaItemId)) || itens.length !== snapshot.itens.length) {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_ELEGIVEL",
      "Composição fiscal recusada. A composição só pode conter itens do snapshot da venda.",
    );
  }

  const valores = montarValoresFiscais(snapshot, itens);

  return Object.freeze({
    modelo: "65" as const,
    vendaId: snapshot.vendaId,
    empresaId: snapshot.empresaId,
    numeroVenda: snapshot.numeroVenda,
    origem: "pdv" as const,
    statusVenda: "confirmada" as const,
    fiscalStatus: snapshot.fiscalStatus,
    clienteId: snapshot.clienteId,
    clienteNome: snapshot.clienteNome,
    clienteDocumento: snapshot.clienteDocumento,
    valores,
    itens: Object.freeze(itens),
  });
}

function centavosDeNumero(valor: number, campo: string): number {
  if (!Number.isFinite(valor)) {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_ELEGIVEL",
      `Composição fiscal recusada. ${campo} inválido.`,
    );
  }
  return Math.round(valor * 100);
}

/**
 * CG-F12-POLITICA-02 — o cabeçalho da composição contém somente valores fiscais.
 * Desconto/acréscimo comercial misto não é rateado: divergência recusa a composição.
 */
function montarValoresFiscais(
  snapshot: NfcePdvSnapshotFiscal,
  itens: readonly NfceComposicaoItem[],
): NfcePdvSnapshotFiscal["valores"] {
  if (snapshot.valores.desconto !== 0 || snapshot.valores.acrescimo !== 0) {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_ELEGIVEL",
      "Composição fiscal recusada. Desconto ou acréscimo comercial não pode entrar no documento fiscal sem regra aprovada de rateio.",
    );
  }

  let somaCentavos = 0;
  for (const item of itens) {
    somaCentavos += centavosDeNumero(item.total, `item ${item.vendaItemId}.total`);
  }
  const totalFiscal = somaCentavos / 100;
  const totalComercialCentavos = centavosDeNumero(snapshot.valores.total, "total comercial");
  if (somaCentavos > totalComercialCentavos) {
    throw new NfceVendaSnapshotError(
      "VENDA_NAO_ELEGIVEL",
      "Composição fiscal recusada. A soma fiscal dos itens supera o total comercial da venda.",
    );
  }

  return Object.freeze({
    subtotal: totalFiscal,
    desconto: 0,
    acrescimo: 0,
    total: totalFiscal,
    totalPago: totalFiscal,
  });
}
