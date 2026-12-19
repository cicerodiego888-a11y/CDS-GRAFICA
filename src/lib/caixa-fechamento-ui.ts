/**
 * CX-UI-01 — conferência visual de fechamento de caixa.
 * Contagem física é local. Não fecha sessão e não inventa valores.
 */

export const NAO_DISPONIVEL = "Não disponível";

export type DenominacaoCaixa = {
  id: string;
  rotulo: string;
  valorCentavos: number;
  grupo: "cedula" | "moeda";
};

export const DENOMINACOES_CAIXA: DenominacaoCaixa[] = [
  { id: "200", rotulo: "Cédulas de R$ 200", valorCentavos: 20000, grupo: "cedula" },
  { id: "100", rotulo: "Cédulas de R$ 100", valorCentavos: 10000, grupo: "cedula" },
  { id: "50", rotulo: "Cédulas de R$ 50", valorCentavos: 5000, grupo: "cedula" },
  { id: "20", rotulo: "Cédulas de R$ 20", valorCentavos: 2000, grupo: "cedula" },
  { id: "10", rotulo: "Cédulas de R$ 10", valorCentavos: 1000, grupo: "cedula" },
  { id: "5", rotulo: "Cédulas de R$ 5", valorCentavos: 500, grupo: "cedula" },
  { id: "2", rotulo: "Cédulas de R$ 2", valorCentavos: 200, grupo: "cedula" },
  { id: "1", rotulo: "Moedas de R$ 1", valorCentavos: 100, grupo: "moeda" },
  { id: "050", rotulo: "Moedas de R$ 0,50", valorCentavos: 50, grupo: "moeda" },
  { id: "025", rotulo: "Moedas de R$ 0,25", valorCentavos: 25, grupo: "moeda" },
  { id: "010", rotulo: "Moedas de R$ 0,10", valorCentavos: 10, grupo: "moeda" },
  { id: "005", rotulo: "Moedas de R$ 0,05", valorCentavos: 5, grupo: "moeda" },
];

export type ContagemCaixa = Record<string, string>;

export type ValorCaixa = number | null;

export type ResumoFechamentoCaixa = {
  empresaNome: string;
  terminalId: number;
  terminalCodigo: string;
  terminalNome: string;
  caixaSessaoId: number;
  operadorId: number;
  operadorNome: string | null;
  abertoEm: string | null;
  status: string;
  saldoInicial: ValorCaixa;
  totalVendas: ValorCaixa;
  totalDinheiro: ValorCaixa;
  totalPix: ValorCaixa;
  totalDebito: ValorCaixa;
  totalCredito: ValorCaixa;
  suprimentos: ValorCaixa;
  sangrias: ValorCaixa;
};

export type SituacaoConferencia =
  | "pendente de conferência"
  | "caixa conferido"
  | "caixa fechado com diferença";

export function contagemVazia(): ContagemCaixa {
  return Object.fromEntries(DENOMINACOES_CAIXA.map((d) => [d.id, ""]));
}

export function parseQuantidadeContagem(valor: string): number | null {
  const t = valor.trim();
  if (t === "") return 0;
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isInteger(n) || n < 0 || n > 99999) return null;
  return n;
}

export function calcularTotalContadoCentavos(contagem: ContagemCaixa): number | null {
  let total = 0;
  for (const denom of DENOMINACOES_CAIXA) {
    const qtd = parseQuantidadeContagem(contagem[denom.id] ?? "");
    if (qtd == null) return null;
    total += qtd * denom.valorCentavos;
  }
  return total;
}

export function reaisDeCentavos(centavos: number): number {
  return centavos / 100;
}

export function formatarValorCaixa(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return NAO_DISPONIVEL;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
}

export function dinheiroEsperadoCentavos(entrada: {
  saldoInicial: number | null;
  totalDinheiro: number | null;
  suprimentos: number | null;
  sangrias: number | null;
}): number | null {
  if (
    entrada.saldoInicial == null
    || entrada.totalDinheiro == null
    || entrada.suprimentos == null
    || entrada.sangrias == null
  ) {
    return null;
  }
  return Math.round(
    (entrada.saldoInicial + entrada.totalDinheiro + entrada.suprimentos - entrada.sangrias) * 100,
  );
}

export function diferencaConferenciaCentavos(
  totalContadoCentavos: number | null,
  totalEsperadoCentavos: number | null,
): number | null {
  if (totalContadoCentavos == null || totalEsperadoCentavos == null) return null;
  return totalContadoCentavos - totalEsperadoCentavos;
}

export function situacaoConferencia(entrada: {
  conferido: boolean;
  sessaoStatus: string;
  diferencaCentavos: number | null;
}): SituacaoConferencia {
  if (!entrada.conferido) return "pendente de conferência";
  if (entrada.diferencaCentavos == null) return "pendente de conferência";
  if (entrada.diferencaCentavos === 0) return "caixa conferido";
  if (entrada.sessaoStatus === "fechada") return "caixa fechado com diferença";
  return "pendente de conferência";
}

export function rotuloSituacaoConferencia(situacao: SituacaoConferencia): string {
  if (situacao === "caixa conferido") return "Caixa conferido";
  if (situacao === "caixa fechado com diferença") return "Caixa fechado com diferença";
  return "Pendente de conferência";
}
