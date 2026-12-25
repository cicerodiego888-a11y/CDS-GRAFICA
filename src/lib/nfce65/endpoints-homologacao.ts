/**
 * Configuração proposta dos endpoints NFC-e de homologação SVRS.
 * Não persiste no banco oficial e não abre o gate de transmissão.
 */

import { CATALOGO_SVRS_NFCE65 } from "./soap-contratos.ts";
import { URLS_NFCE_CE } from "./qrcode.ts";
import { GATE_HOMOLOGACAO_NFCE65_ETAPA_A } from "./gate-homologacao.ts";

export const TIMEOUT_HOMOLOGACAO_NFCE65_MS = 15_000;

export function propostaConfiguracaoHomologacaoNfce65(input: {
  uf: string;
  cnpjInstalacao: string;
}) {
  return {
    ambiente: "homologacao" as const,
    uf: input.uf,
    cnpjInstalacao: input.cnpjInstalacao,
    modeloDocumento: "65" as const,
    versaoLeiaute: "4.00",
    timeoutMs: TIMEOUT_HOMOLOGACAO_NFCE65_MS,
    urls: {
      autorizacao: CATALOGO_SVRS_NFCE65.homologacao.autorizacao,
      retAutorizacao: CATALOGO_SVRS_NFCE65.homologacao.retAutorizacao,
      consultaProtocolo: CATALOGO_SVRS_NFCE65.homologacao.consultaProtocolo,
      statusServico: CATALOGO_SVRS_NFCE65.homologacao.statusServico,
      qrCode: URLS_NFCE_CE.homologacao.qrCode,
    },
    parametros: {
      ambienteOperacao: "homologacao_sefaz",
      transmissaoLiberada: GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir,
      simulacaoLocal: false,
    },
  };
}
