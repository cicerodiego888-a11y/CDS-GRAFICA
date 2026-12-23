import {
  NfceVendaSnapshotError,
  type NfcePdvSnapshotFiscal,
} from "./nfce-venda-snapshot-core.ts";

/**
 * Evidência lida do banco para decidir se a venda pode compor documento fiscal.
 * Ausência de qualquer parte impede a composição.
 *
 * CG-PRODUTO-01 — a comparação usa a parcela fiscal persistida no snapshot
 * do item (quantidadeFiscal/valorFiscal), não mais a quantidade vendida
 * integral. O consumo gerencial é legítimo até a parcela não fiscal.
 */
export type EvidenciaElegibilidadeFiscal = {
  f12AtivoSnapshot: boolean | null;
  emitirFiscal: boolean | null;
  fiscalStatus: string | null;
  /** Soma da quantidade gerencial movimentada por itemId de catálogo. */
  consumoGerencialPorItem: Readonly<Record<number, string>>;
  /** Soma da quantidade fiscal movimentada por itemId de catálogo. */
  quantidadeFiscalPorItem: Readonly<Record<number, string>>;
  /** Parcelas do cabeçalho gravadas no evento de finalização (jsonb). */
  valorFiscalCabecalho?: string | null;
  valorNaoFiscalCabecalho?: string | null;
  /** true quando a venda tem parcelas persistidas por item. */
  parcelasPersistidas?: boolean;
  /**
   * Soma das parcelas de valor de TODOS os venda_itens (não apenas os do
   * conjunto fiscal): o cabeçalho cobre a venda inteira, incluindo itens
   * 100% gerenciais e serviços. null quando não há parcelas persistidas.
   */
  somaValorFiscalItens?: string | null;
  somaValorNaoFiscalItens?: string | null;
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

function centavosDe(valor: string | number): bigint | null {
  const texto = String(valor).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) return null;
  const [inteiro, frac = ""] = texto.split(".");
  return BigInt(inteiro) * BigInt(100) + BigInt((frac + "00").slice(0, 2));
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
  if (!evidencia.quantidadeFiscalPorItem || !evidencia.consumoGerencialPorItem) {
    recusar("A evidência dos movimentos dos estoques está ausente.");
  }

  // Cada item do conjunto fiscal precisa de movimento fiscal igual à sua
  // parcela fiscal e de consumo gerencial igual à sua parcela não fiscal.
  const fiscalEsperadoPorItem = new Map<number, bigint>();
  const gerencialEsperadoPorItem = new Map<number, bigint>();
  for (const item of snapshot.itens) {
    const fiscal = quantidade4(item.quantidadeFiscal);
    const gerencial = quantidade4(item.quantidadeNaoFiscal);
    if (fiscal == null || gerencial == null || fiscal <= BigInt(0)) {
      recusar(`A parcela fiscal do item ${item.itemIdSnapshot} não permite comprovar a origem física.`);
    }
    fiscalEsperadoPorItem.set(
      item.itemIdSnapshot,
      (fiscalEsperadoPorItem.get(item.itemIdSnapshot) ?? BigInt(0)) + fiscal,
    );
    gerencialEsperadoPorItem.set(
      item.itemIdSnapshot,
      (gerencialEsperadoPorItem.get(item.itemIdSnapshot) ?? BigInt(0)) + gerencial,
    );
  }

  for (const [itemId, quantidadeFiscalEsperada] of fiscalEsperadoPorItem) {
    const registrada = evidencia.quantidadeFiscalPorItem[itemId];
    if (registrada == null) {
      recusar(`Não há movimento de saída do Estoque Fiscal vinculado à venda para o item ${itemId}.`);
    }
    const quantidadeFiscal = quantidade4(registrada);
    if (quantidadeFiscal == null || quantidadeFiscal !== quantidadeFiscalEsperada) {
      recusar(`A quantidade fiscal movimentada do item ${itemId} não corresponde à parcela fiscal do snapshot.`);
    }

    const gerencialEsperada = gerencialEsperadoPorItem.get(itemId) ?? BigInt(0);
    const gerencialRegistrada = evidencia.consumoGerencialPorItem[itemId];
    const gerencialMovimentada = gerencialRegistrada == null
      ? BigInt(0)
      : quantidade4(gerencialRegistrada);
    if (gerencialMovimentada == null || gerencialMovimentada !== gerencialEsperada) {
      recusar(`O consumo do Estoque Gerencial do item ${itemId} diverge da parcela não fiscal do snapshot.`);
    }
  }

  // Cabeçalho: as somas das parcelas de TODOS os itens da venda devem
  // igualar os valores fiscal e não fiscal gravados na finalização.
  // O snapshot.itens cobre só o conjunto fiscal; por isso a soma vem da
  // evidência (todos os venda_itens), não do snapshot.
  const usaParcelas = snapshot.itens.some((item) => item.parcelaPersistida)
    || evidencia.parcelasPersistidas === true;
  if (usaParcelas) {
    if (evidencia.valorFiscalCabecalho == null || evidencia.valorNaoFiscalCabecalho == null) {
      recusar("As parcelas fiscais do cabeçalho da venda estão ausentes.");
    }
    if (evidencia.somaValorFiscalItens == null || evidencia.somaValorNaoFiscalItens == null) {
      recusar("As parcelas de valor dos itens da venda estão ausentes.");
    }
    // Valida a parcela de cada item do conjunto fiscal antes de comparar.
    for (const item of snapshot.itens) {
      if (centavosDe(item.valorFiscal) == null || centavosDe(item.valorNaoFiscal) == null) {
        recusar(`A parcela de valor do item ${item.itemIdSnapshot} é inválida.`);
      }
    }
    if (centavosDe(evidencia.somaValorFiscalItens) !== centavosDe(evidencia.valorFiscalCabecalho)) {
      recusar("A soma das parcelas fiscais dos itens diverge do valor fiscal do cabeçalho da venda.");
    }
    if (centavosDe(evidencia.somaValorNaoFiscalItens) !== centavosDe(evidencia.valorNaoFiscalCabecalho)) {
      recusar("A soma das parcelas não fiscais dos itens diverge do valor não fiscal do cabeçalho da venda.");
    }
  }
}
