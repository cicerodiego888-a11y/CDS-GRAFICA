import {
  NfceVendaSnapshotError,
  type NfcePdvSnapshotFiscal,
} from "./nfce-venda-snapshot-core.ts";

/**
 * Evidência lida do banco para decidir se a venda pode compor documento fiscal.
 * Ausência de qualquer parte impede a composição.
 */
export type EvidenciaElegibilidadeFiscal = {
  f12AtivoSnapshot: boolean | null;
  emitirFiscal: boolean | null;
  fiscalStatus: string | null;
  consumoGerencial: boolean;
  quantidadeFiscalPorItem: Readonly<Record<number, string>>;
};

function recusar(motivo: string): never {
  throw new NfceVendaSnapshotError(
    "VENDA_NAO_ELEGIVEL",
    `Composição fiscal recusada. ${motivo}`,
  );
}

function quantidade4(valor: string | number): bigint | null {
  const texto = String(valor).trim();
  if (!/^\d+(?:\.\d+)?$/.test(texto)) return null;
  const [inteiro, frac = ""] = texto.split(".");
  if (frac.length > 4 && /[1-9]/.test(frac.slice(4))) return null;
  return BigInt(inteiro) * BigInt(10000) + BigInt((frac + "0000").slice(0, 4));
}

export function validarElegibilidadeFiscalComposicao(
  snapshot: NfcePdvSnapshotFiscal,
  evidencia: EvidenciaElegibilidadeFiscal | null | undefined,
) {
  if (!evidencia) {
    recusar("A evidência de elegibilidade fiscal da venda está ausente.");
  }

  if (evidencia.f12AtivoSnapshot !== true) {
    recusar("A venda não possui snapshot de F12 fiscal ativo. Venda gerencial com F12 OFF não compõe NFC-e nem NF-e.");
  }
  if (evidencia.emitirFiscal !== true) {
    recusar("A venda não está marcada para emissão fiscal.");
  }
  if (evidencia.fiscalStatus == null || evidencia.fiscalStatus.trim() === "") {
    recusar("O status fiscal da venda está ausente.");
  }
  if (evidencia.fiscalStatus === "nao_emitido" || evidencia.fiscalStatus === "nao_aplicavel") {
    recusar(`O status fiscal ${evidencia.fiscalStatus} não permite composição fiscal.`);
  }
  if (evidencia.fiscalStatus !== "pendente") {
    recusar(`O status fiscal ${evidencia.fiscalStatus} não demonstra elegibilidade para composição.`);
  }
  if (snapshot.fiscalStatus !== evidencia.fiscalStatus) {
    recusar("O status fiscal do snapshot diverge do status fiscal gravado na venda.");
  }
  if (evidencia.consumoGerencial !== false) {
    recusar("A venda consumiu Estoque Gerencial. Produto com origem física gerencial não compõe documento fiscal.");
  }
  if (!evidencia.quantidadeFiscalPorItem) {
    recusar("A evidência dos movimentos do Estoque Fiscal está ausente.");
  }

  const vendidoPorItem = new Map<number, bigint>();
  for (const item of snapshot.itens) {
    const quantidade = quantidade4(item.quantidade);
    if (quantidade == null || quantidade <= BigInt(0)) {
      recusar(`A quantidade do item ${item.itemIdSnapshot} não permite comprovar a origem física.`);
    }
    vendidoPorItem.set(
      item.itemIdSnapshot,
      (vendidoPorItem.get(item.itemIdSnapshot) ?? BigInt(0)) + quantidade,
    );
  }

  for (const [itemId, quantidadeVendida] of vendidoPorItem) {
    const registrada = evidencia.quantidadeFiscalPorItem[itemId];
    if (registrada == null) {
      recusar(`Não há movimento de saída do Estoque Fiscal vinculado à venda para o item ${itemId}.`);
    }
    const quantidadeFiscal = quantidade4(registrada);
    if (quantidadeFiscal == null || quantidadeFiscal !== quantidadeVendida) {
      recusar(`A quantidade fiscal movimentada do item ${itemId} não corresponde à quantidade vendida.`);
    }
  }
}
