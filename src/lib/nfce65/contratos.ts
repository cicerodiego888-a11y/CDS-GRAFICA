/**
 * CG-NFCE65-OFICIAL Etapa A — contratos do motor oficial.
 * Simulação permanece em nfce-puro / nfce-simulacao.
 */

export const NATUREZA_MOTOR_NFCE65_OFICIAL = "oficial" as const;
export const MODELO_NFCE65 = "65" as const;
export const LEIAUTE_NFCE65 = "4.00" as const;
export const ETAPA_NFCE65_ATUAL = "G" as const;

export type AmbienteNfce65 = "homologacao" | "producao";

export type EstadoNfce65 =
  | "rascunho"
  | "validada"
  | "numeracao_reservada"
  | "assinada"
  | "tentativa_persistida"
  | "enviada"
  | "aguardando_recibo"
  | "reconciliacao"
  | "autorizada"
  | "rejeitada"
  | "denegada"
  | "erro_local";

export type ResultadoIncertoNfce65 =
  | "timeout"
  | "indisponibilidade"
  | "http_sem_cstat"
  | "resposta_incompleta";

export type CrtNfce65 = "1" | "2" | "3" | "4";

export type ItemClassificacaoNfce65 = {
  vendaItemId: number;
  naturezaFiscal: string;
  ncm: string | null;
  cfop: string | null;
  origemMercadoria: string | null;
  csosn: string | null;
  cst: string | null;
  cstIbsCbs: string | null;
  cClassTrib: string | null;
};

export type PagamentoEmissaoNfce65 = {
  formaPagamento: string;
  valor: string;
};

export type MapaPagamentoFiscalNfce65 = {
  aprovado: boolean;
  aprovadoEm: string | null;
  fonteAprovacao: string | null;
  /** Forma comercial do PDV → código tPag oficial. */
  codigos: Readonly<Record<string, string>>;
};

export type PedidoEmissaoNfce65 = {
  empresaId: number;
  vendaId: number;
  ambiente: AmbienteNfce65;
  dataEmissao: Date;
  crt: CrtNfce65 | null;
  opcaoRegimeRegularIbsCbs: boolean | null;
  itens: readonly ItemClassificacaoNfce65[];
  pagamentos: readonly PagamentoEmissaoNfce65[];
  mapaPagamentos: MapaPagamentoFiscalNfce65 | null;
};

export type EmitenteXmlNfce65 = {
  razaoSocial: string;
  nomeFantasia: string | null;
  cnpj: string;
  inscricaoEstadual: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  codigoMunicipioIbge: string;
  municipio: string;
  uf: string;
  cep: string;
};

export type DestinatarioXmlNfce65 = {
  documento: string | null;
  nome: string | null;
  indIEDest: "9";
};

/** Saída já calculada do motor RTC. O XML não recalcula estes valores. */
export type TributosRtcXmlNfce65 = {
  cstIbsCbs: string;
  cClassTrib: string;
  baseCalculoUtilizada: number;
  aliquotaIbsUf: number;
  aliquotaIbsMun: number;
  aliquotaCbs: number;
  ibsUf: number;
  ibsMunicipio: number;
  ibsTotal: number;
  cbs: number;
  is?: {
    aplicavel: boolean;
    cstIs?: string;
    cClassTribIs?: string;
    baseCalculoUtilizada?: number;
    aliquota?: number;
    valor?: number | null;
  } | null;
};

export type ItemXmlNfce65 = ItemClassificacaoNfce65 & {
  codigo: string;
  descricao: string;
  gtin: string | null;
  unidadeComercial: string;
  quantidade: string;
  valorUnitario: string;
  valorTotal: string;
  cest?: string | null;
  tributosRtc?: TributosRtcXmlNfce65 | null;
};

export type PedidoXmlNfce65 = Omit<PedidoEmissaoNfce65, "itens"> & {
  emitente: EmitenteXmlNfce65;
  destinatario: DestinatarioXmlNfce65 | null;
  naturezaOperacao: string;
  codigoNumerico: string;
  tipoEmissao: "1";
  itens: readonly ItemXmlNfce65[];
  /** Padrão desligado, como no CDS Sistemas. Sem recálculo de tributos. */
  rtcXmlHabilitado?: boolean;
};

export type ResultadoXmlNfce65 = {
  xml: string;
  chaveAcesso: string;
  id: string;
  modelo: typeof MODELO_NFCE65;
  leiaute: typeof LEIAUTE_NFCE65;
  tpAmb: "2";
  assinado: false;
};

export type ReservaNumeracaoNfce65 = {
  empresaId: number;
  ambiente: AmbienteNfce65;
  serie: string;
  numero: number;
  vendaId: number;
  documentoId: number;
  reservadoEm: string;
};

export type TentativaEmissaoNfce65 = {
  tentativaId: string;
  documentoId: number;
  chaveAcesso: string | null;
  serie: string;
  numero: number;
  xmlAssinadoPersistido: boolean;
  enviadaEm: string | null;
  resultado: "pendente" | "autorizada" | "rejeitada" | "denegada" | "incerto";
};

export type ConsultaReconciliacaoNfce65 = {
  consultaConcluida: boolean;
  cStat: string | null;
  protocolo: string | null;
  situacao: "autorizada" | "rejeitada" | "denegada" | "nao_encontrada" | "ainda_incerta";
};
