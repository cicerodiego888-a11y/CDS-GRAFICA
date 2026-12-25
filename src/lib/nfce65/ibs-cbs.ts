/**
 * CG-NFCE65-OFICIAL Etapa A — regra IBS/CBS vigente na data da emissão.
 * Não inventa alíquota, CST nem cClassTrib.
 *
 * Fontes:
 * - Cronograma RFB atualizado em 2026-12-23: Simples Nacional em 2027-03-01
 *   para optantes fora do regime regular de IBS/CBS.
 * - Ato Conjunto RFB/CGIBS nº 4/2026 e nº 7/2026.
 * - NT 2025.002-RTC v1.61 e NT 2026.005 (CRT, tpRegimeIBSCBS, cAtivSN, gTribSN).
 */

import type { CrtNfce65, ItemClassificacaoNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

export const DATA_OBRIGATORIEDADE_REGIME_NORMAL = "2026-08-03";
export const DATA_OBRIGATORIEDADE_SIMPLES_NACIONAL = "2027-03-01";

export type DecisaoIbsCbsNfce65 = {
  dataEmissaoCivil: string;
  crt: CrtNfce65;
  grupoObrigatorio: boolean;
  grupoPermitido: boolean;
  fonte: string;
};

export function dataCivilBrasil(data: Date): string {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) {
    throw new ErroNfce65("IBS_CBS_ENQUADRAMENTO_INSUFICIENTE", "Data de emissão inválida para regra IBS/CBS.");
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(data);
}

export function avaliarRegraIbsCbsVigente(input: {
  dataEmissao: Date;
  crt: CrtNfce65 | null;
  opcaoRegimeRegularIbsCbs: boolean | null;
}): DecisaoIbsCbsNfce65 {
  if (input.crt !== "1" && input.crt !== "2" && input.crt !== "3" && input.crt !== "4") {
    throw new ErroNfce65(
      "IBS_CBS_ENQUADRAMENTO_INSUFICIENTE",
      "CRT histórico ausente ou inválido. A emissão oficial não presume enquadramento.",
    );
  }

  const data = dataCivilBrasil(input.dataEmissao);

  if (input.crt === "4") {
    throw new ErroNfce65(
      "IBS_CBS_ENQUADRAMENTO_INSUFICIENTE",
      "MEI exige confirmação normativa específica de IBS/CBS na data da emissão.",
    );
  }

  if (input.crt === "3") {
    const obrigatorio = data >= DATA_OBRIGATORIEDADE_REGIME_NORMAL;
    return {
      dataEmissaoCivil: data,
      crt: input.crt,
      grupoObrigatorio: obrigatorio,
      grupoPermitido: true,
      fonte: "Ato Conjunto RFB/CGIBS nº 4/2026; NT 2025.002-RTC; obrigação legal do regime normal a partir de 2026-08-03.",
    };
  }

  if (input.opcaoRegimeRegularIbsCbs === true) {
    const obrigatorio = data >= DATA_OBRIGATORIEDADE_REGIME_NORMAL;
    return {
      dataEmissaoCivil: data,
      crt: input.crt,
      grupoObrigatorio: obrigatorio,
      grupoPermitido: true,
      fonte: "NT 2026.005: Simples com opção pelo regime regular de IBS/CBS segue o grupo regular na data vigente.",
    };
  }

  if (input.opcaoRegimeRegularIbsCbs !== false) {
    throw new ErroNfce65(
      "IBS_CBS_ENQUADRAMENTO_INSUFICIENTE",
      "Opção do Simples Nacional pelo regime regular de IBS/CBS não está confirmada na data da emissão.",
    );
  }

  const obrigatorio = data >= DATA_OBRIGATORIEDADE_SIMPLES_NACIONAL;
  return {
    dataEmissaoCivil: data,
    crt: input.crt,
    grupoObrigatorio: obrigatorio,
    grupoPermitido: true,
    fonte: "Cronograma RFB 2026-12-23 e Ato Conjunto RFB/CGIBS nº 7/2026: Simples fora do regime regular a partir de 2027-03-01.",
  };
}

function texto(valor: string | null | undefined): string {
  return (valor ?? "").trim();
}

export function itemTemClassificacaoIbsCbs(item: ItemClassificacaoNfce65): boolean {
  return texto(item.cstIbsCbs).length > 0 && texto(item.cClassTrib).length > 0;
}

export function itemTemIbsCbsParcial(item: ItemClassificacaoNfce65): boolean {
  const cst = texto(item.cstIbsCbs).length > 0;
  const classe = texto(item.cClassTrib).length > 0;
  return cst !== classe;
}

export function exigirIbsCbsConformeVigencia(
  decisao: DecisaoIbsCbsNfce65,
  itens: readonly ItemClassificacaoNfce65[],
): void {
  for (const item of itens) {
    if (itemTemIbsCbsParcial(item)) {
      throw new ErroNfce65(
        "IBS_CBS_CLASSIFICACAO_INCOMPLETA",
        `Item ${item.vendaItemId}: CST IBS/CBS e cClassTrib devem existir juntos. Nenhum código será inventado.`,
      );
    }
    if (decisao.grupoObrigatorio && !itemTemClassificacaoIbsCbs(item)) {
      throw new ErroNfce65(
        "IBS_CBS_CLASSIFICACAO_INCOMPLETA",
        `Item ${item.vendaItemId}: IBS/CBS obrigatório na data ${decisao.dataEmissaoCivil} e classificação ausente.`,
      );
    }
    if (!decisao.grupoPermitido && itemTemClassificacaoIbsCbs(item)) {
      throw new ErroNfce65(
        "IBS_CBS_CLASSIFICACAO_INCOMPLETA",
        `Item ${item.vendaItemId}: grupo IBS/CBS não admitido para o enquadramento vigente.`,
      );
    }
  }
}
