/**
 * Fluxo oficial de recebimentos A/B, igual ao CDS Sistemas.
 * O servidor decide a ordem: primeiro a parte fiscal, depois a gerencial.
 */

export type FluxoRecebimentosAB = {
  fluxoVenda: "fiscal" | "nao_fiscal";
  valorA: string;
  valorB: string;
  abrirA: boolean;
  abrirB: boolean;
  somenteA: boolean;
  somenteB: boolean;
  mista: boolean;
  ordem: Array<"A" | "B">;
};

export type EtapaRecebimentoPdv = "A" | "B" | "quitada";

function centavos(valor: string): number {
  const texto = String(valor).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) {
    throw new Error("Valor inválido no fluxo de recebimentos.");
  }
  const [inteiro, frac = ""] = texto.split(".");
  return Number(inteiro) * 100 + Number((frac + "00").slice(0, 2));
}

function dinheiro(valorCentavos: number): string {
  return (Math.max(0, valorCentavos) / 100).toFixed(2);
}

export function decidirFluxoRecebimentosAB(
  valorA: string,
  valorB: string,
  opcoes: { fluxoVendaFiscal?: boolean; totalComercial?: string } = {},
): FluxoRecebimentosAB {
  const totalComercial = opcoes.totalComercial != null
    ? centavos(opcoes.totalComercial)
    : centavos(valorA) + centavos(valorB);
  const fluxoFiscal = opcoes.fluxoVendaFiscal === true;

  if (!fluxoFiscal) {
    const b = totalComercial > 0 ? totalComercial : centavos(valorB);
    return {
      fluxoVenda: "nao_fiscal",
      valorA: "0.00",
      valorB: dinheiro(b),
      abrirA: false,
      abrirB: b > 0,
      somenteA: false,
      somenteB: b > 0,
      mista: false,
      ordem: b > 0 ? ["B"] : [],
    };
  }

  const a = centavos(valorA);
  const b = centavos(valorB);
  const abrirA = a > 0;
  const abrirB = b > 0;
  const ordem: Array<"A" | "B"> = [];
  if (abrirA) ordem.push("A");
  if (abrirB) ordem.push("B");
  return {
    fluxoVenda: "fiscal",
    valorA: dinheiro(a),
    valorB: dinheiro(b),
    abrirA,
    abrirB,
    somenteA: abrirA && !abrirB,
    somenteB: !abrirA && abrirB,
    mista: abrirA && abrirB,
    ordem,
  };
}

export function etapaRecebimentoAtual(input: {
  fluxo: FluxoRecebimentosAB;
  cobertoFiscal: string;
  cobertoNaoFiscal: string;
}): EtapaRecebimentoPdv {
  if (input.fluxo.abrirA && centavos(input.cobertoFiscal) < centavos(input.fluxo.valorA)) {
    return "A";
  }
  if (input.fluxo.abrirB && centavos(input.cobertoNaoFiscal) < centavos(input.fluxo.valorB)) {
    return "B";
  }
  return "quitada";
}

export function saldoEtapaRecebimento(input: {
  fluxo: FluxoRecebimentosAB;
  etapa: EtapaRecebimentoPdv;
  cobertoFiscal: string;
  cobertoNaoFiscal: string;
}): string {
  if (input.etapa === "A") {
    return dinheiro(centavos(input.fluxo.valorA) - centavos(input.cobertoFiscal));
  }
  if (input.etapa === "B") {
    return dinheiro(centavos(input.fluxo.valorB) - centavos(input.cobertoNaoFiscal));
  }
  return "0.00";
}

export function somarCobertura(valores: readonly string[]): string {
  return dinheiro(valores.reduce((acc, valor) => acc + centavos(valor), 0));
}

export function validarSequenciaRecebimentosAB(
  pagamentos: readonly { valor: string }[],
  valorA: string,
  valorB: string,
): { ok: true } | { ok: false; erro: string } {
  let restanteA = centavos(valorA);
  let restanteB = centavos(valorB);
  for (const pagamento of pagamentos) {
    let valor: number;
    try {
      valor = centavos(pagamento.valor);
    } catch {
      return { ok: false, erro: "Informe um valor maior que zero." };
    }
    if (valor <= 0) {
      return { ok: false, erro: "Informe um valor maior que zero." };
    }
    if (restanteA > 0) {
      if (valor > restanteA) {
        return { ok: false, erro: "O valor não pode ultrapassar o saldo desta cobrança." };
      }
      restanteA -= valor;
      continue;
    }
    if (restanteB > 0) {
      if (valor > restanteB) {
        return { ok: false, erro: "O valor não pode ultrapassar o saldo desta cobrança." };
      }
      restanteB -= valor;
      continue;
    }
    return { ok: false, erro: "O total da venda já está coberto." };
  }
  return { ok: true };
}
