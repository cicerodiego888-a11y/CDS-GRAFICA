/**
 * Mapa fiscal de pagamentos do PDV.
 * Os códigos tPag só entram depois de aprovação formal persistida no backend.
 */

import { createHash } from "node:crypto";
import type { MapaPagamentoFiscalNfce65 } from "./contratos.ts";

export const FORMAS_PAGAMENTO_MAPA_NFCE65 = [
  "Dinheiro",
  "PIX",
  "Cartão de débito",
  "Cartão de crédito",
  "A Prazo",
] as const;

export type FormaPagamentoMapaNfce65 = (typeof FORMAS_PAGAMENTO_MAPA_NFCE65)[number];

/** Candidatos de conferência. Não constituem aprovação nem código vigente. */
export const CANDIDATOS_TPAG_CONFERENCIA_NFCE65: Record<FormaPagamentoMapaNfce65, readonly string[]> = {
  Dinheiro: ["01"],
  PIX: ["17", "20"],
  "Cartão de débito": ["04"],
  "Cartão de crédito": ["03"],
  "A Prazo": ["05", "91"],
};

/**
 * Mapeamento operacional do CDS Sistemas (`xmlBuilder.js` MAPA_FORMAS_PAGAMENTO),
 * adaptado aos rótulos do PDV da Gráfica. Não aprova o mapa oficial.
 */
export const MAPA_TPAG_CDS_SISTEMAS_NFCE65: Record<FormaPagamentoMapaNfce65, string> = {
  Dinheiro: "01",
  PIX: "17",
  "Cartão de débito": "04",
  "Cartão de crédito": "03",
  "A Prazo": "99",
};

export function mapaPagamentosNaoAprovadoNfce65(): MapaPagamentoFiscalNfce65 {
  return {
    aprovado: false,
    aprovadoEm: null,
    fonteAprovacao: null,
    codigos: {},
  };
}

export function mapaPagamentosEstaAprovadoNfce65(mapa: MapaPagamentoFiscalNfce65 | null | undefined): boolean {
  return Boolean(
    mapa
    && mapa.aprovado === true
    && mapa.fonteAprovacao
    && mapa.aprovadoEm
    && FORMAS_PAGAMENTO_MAPA_NFCE65.every((forma) => /^\d{2}$/.test(mapa.codigos[forma] ?? "")),
  );
}

export function codigosMapaPagamentosCanonicosNfce65(): Record<FormaPagamentoMapaNfce65, string> {
  return { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 };
}

export function versaoMapaPagamentosNfce65(
  codigos: Readonly<Record<string, string>> = MAPA_TPAG_CDS_SISTEMAS_NFCE65,
): string {
  const canonico = FORMAS_PAGAMENTO_MAPA_NFCE65
    .map((forma) => `${forma}=${String(codigos[forma] ?? "").trim()}`)
    .join("|");
  return createHash("sha256").update(canonico).digest("hex");
}

export const VERSAO_MAPA_PAGAMENTOS_NFCE65 = versaoMapaPagamentosNfce65();

export function codigosMapaPagamentosConferemNfce65(
  codigos: Readonly<Record<string, string>> | null | undefined,
): boolean {
  if (!codigos) return false;
  return FORMAS_PAGAMENTO_MAPA_NFCE65.every(
    (forma) => String(codigos[forma] ?? "").trim() === MAPA_TPAG_CDS_SISTEMAS_NFCE65[forma],
  );
}

export function mapaPagamentosAprovadoDaPersistenciaNfce65(registro: {
  aprovado: boolean;
  aprovadoEm: string | null;
  fonteAprovacao: string | null;
  versaoMapa: string | null;
  codigos: Readonly<Record<string, string>> | null;
} | null): MapaPagamentoFiscalNfce65 {
  if (
    !registro
    || registro.aprovado !== true
    || !registro.aprovadoEm
    || !registro.fonteAprovacao
    || registro.versaoMapa !== VERSAO_MAPA_PAGAMENTOS_NFCE65
    || !codigosMapaPagamentosConferemNfce65(registro.codigos)
  ) {
    return mapaPagamentosNaoAprovadoNfce65();
  }
  return {
    aprovado: true,
    aprovadoEm: registro.aprovadoEm,
    fonteAprovacao: registro.fonteAprovacao,
    codigos: codigosMapaPagamentosCanonicosNfce65(),
  };
}
