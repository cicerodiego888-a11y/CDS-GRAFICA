/**
 * Prontidão técnica para a primeira transmissão de homologação.
 * Não transmite e não libera o gate. CRT ausente resolve para 1 no backend.
 */

import type { MapaPagamentoFiscalNfce65 } from "./contratos.ts";
import { GATE_HOMOLOGACAO_NFCE65_ETAPA_A } from "./gate-homologacao.ts";
import { mapaPagamentosEstaAprovadoNfce65 } from "./mapa-pagamentos.ts";
import { CATALOGO_SVRS_NFCE65 } from "./soap-contratos.ts";

export type BloqueioHomologacaoNfce65 = {
  codigo: string;
  detalhe: string;
};

export type EntradaProntidaoHomologacaoNfce65 = {
  certificadoPresente: boolean;
  certificadoVigente: boolean;
  cnpjCertificadoConfere: boolean;
  cscHomologacaoPresente: boolean;
  cscHomologacaoValidadoLocalmente: boolean;
  crtPersistido: boolean;
  mapaPagamentosAprovado: boolean;
  mapaPagamentos?: MapaPagamentoFiscalNfce65 | null;
  itensComClassificacaoCompleta: boolean;
  schemaNumeracaoOficialPresente: boolean;
  endpointsHomologacaoPersistidos: boolean;
  autorizacaoPoTransmissao: boolean;
};

export function avaliarProntidaoHomologacaoNfce65(entrada: EntradaProntidaoHomologacaoNfce65): {
  prontoParaTransmissao: boolean;
  gateAberto: boolean;
  endpointsHomologacao: typeof CATALOGO_SVRS_NFCE65.homologacao;
  bloqueios: BloqueioHomologacaoNfce65[];
} {
  const bloqueios: BloqueioHomologacaoNfce65[] = [];
  if (!entrada.certificadoPresente) {
    bloqueios.push({ codigo: "CERTIFICADO_AUSENTE", detalhe: "Certificado A1 não está disponível." });
  } else if (!entrada.certificadoVigente) {
    bloqueios.push({ codigo: "CERTIFICADO_INVALIDO", detalhe: "Certificado A1 ausente de vigência." });
  }
  if (entrada.certificadoPresente && !entrada.cnpjCertificadoConfere) {
    bloqueios.push({ codigo: "CERTIFICADO_INCOMPATIVEL", detalhe: "CNPJ do certificado diverge do emitente." });
  }
  if (!entrada.cscHomologacaoPresente) {
    bloqueios.push({ codigo: "CSC_AUSENTE", detalhe: "CSC de homologação não está cadastrado." });
  } else if (!entrada.cscHomologacaoValidadoLocalmente) {
    bloqueios.push({ codigo: "CSC_NAO_VALIDADO", detalhe: "CSC de homologação ainda não passou na validação local." });
  }
  const mapaAprovado = entrada.mapaPagamentos !== undefined
    ? mapaPagamentosEstaAprovadoNfce65(entrada.mapaPagamentos)
    : entrada.mapaPagamentosAprovado;
  if (!mapaAprovado) {
    bloqueios.push({ codigo: "MAPA_PAGAMENTO_AUSENTE", detalhe: "Mapa fiscal de pagamentos ainda não foi aprovado pelo contador." });
  }
  if (!entrada.itensComClassificacaoCompleta) {
    bloqueios.push({
      codigo: "CLASSIFICACAO_FISCAL_INCOMPLETA",
      detalhe: "Há itens sem NCM, CFOP, origem e CSOSN/CST conferidos pelo contador.",
    });
  }
  if (!entrada.schemaNumeracaoOficialPresente) {
    bloqueios.push({
      codigo: "SCHEMA_NUMERACAO_AUSENTE",
      detalhe: "O banco oficial ainda não possui as tabelas de numeração e tentativas da NFC-e oficial.",
    });
  }
  if (!entrada.endpointsHomologacaoPersistidos) {
    bloqueios.push({
      codigo: "ENDPOINTS_NAO_PERSISTIDOS",
      detalhe: "Os endpoints oficiais de homologação SVRS ainda não estão persistidos na configuração.",
    });
  }
  if (!GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada || !entrada.autorizacaoPoTransmissao) {
    bloqueios.push({
      codigo: "TRANSMISSAO_AGUARDA_PO",
      detalhe: "A primeira transmissão efetiva aguarda auditoria e autorização específica do PO.",
    });
  }
  return {
    prontoParaTransmissao: bloqueios.length === 0,
    gateAberto: GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada,
    endpointsHomologacao: CATALOGO_SVRS_NFCE65.homologacao,
    bloqueios,
  };
}
