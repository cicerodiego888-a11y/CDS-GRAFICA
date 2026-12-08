/**
 * Tipos da camada de comunicação fiscal (instalação monoempresa).
 * Isolamento apenas entre homologação e produção.
 */

export type FiscalAmbienteComunicacao = "homologacao" | "producao";

export type FiscalModeloDocumentoComunicacao = "55" | "65" | "NFS";

export type FiscalEndpointRole =
  | "autorizacao"
  | "retAutorizacao"
  | "consultaProtocolo"
  | "statusServico"
  | "evento"
  | "inutilizacao"
  | "qrCode";

export type FiscalEndpointUrls = Partial<Record<FiscalEndpointRole, string>>;

export type FiscalAmbienteComunicacaoConfig = {
  ambiente: FiscalAmbienteComunicacao;
  uf: string;
  /** CNPJ único da instalação (somente dígitos). */
  cnpjInstalacao: string;
  urls: FiscalEndpointUrls;
  modeloDocumento: FiscalModeloDocumentoComunicacao;
  versaoLeiaute: string;
  timeoutMs: number;
  parametros: Record<string, string | number | boolean>;
};

export type FiscalInstalacaoMonoempresa = {
  empresaId: number;
  cnpj: string;
  uf: string | null;
  razaoSocial: string;
};

export type FiscalCommunicationErrorCode =
  | "AMBIENTE_INVALIDO"
  | "CONFIG_AUSENTE"
  | "CONFIG_MISTURA_AMBIENTE"
  | "CNPJ_INSTALACAO_INVALIDO"
  | "CNPJ_DIVERGENTE"
  | "CERTIFICADO_AUSENTE"
  | "CERTIFICADO_EXPIRADO"
  | "CERTIFICADO_INCOMPATIVEL"
  | "CSC_AUSENTE"
  | "CSC_AMBIENTE_INCORRETO"
  | "ENDPOINT_AUSENTE"
  | "TIMEOUT"
  | "TLS_FALHA"
  | "HTTP_INVALIDO"
  | "XML_INVALIDO"
  | "SERVICO_INDISPONIVEL"
  | "SEFAZ_REAL_BLOQUEADA";

export class FiscalCommunicationError extends Error {
  codigo: FiscalCommunicationErrorCode;
  ambiente: FiscalAmbienteComunicacao | null;

  constructor(
    codigo: FiscalCommunicationErrorCode,
    message: string,
    ambiente: FiscalAmbienteComunicacao | null = null,
  ) {
    super(message);
    this.name = "FiscalCommunicationError";
    this.codigo = codigo;
    this.ambiente = ambiente;
  }
}

export type FiscalCommunicationRequest = {
  ambiente: FiscalAmbienteComunicacao;
  endpoint: FiscalEndpointRole;
  body: string;
  contentType?: string;
  /** Exige CSC do mesmo ambiente (NFC-e). */
  requerCsc?: boolean;
  /** Exige certificado A1 compatível com o CNPJ da instalação. */
  requerCertificado?: boolean;
};

export type FiscalCommunicationResponse = {
  ambiente: FiscalAmbienteComunicacao;
  endpoint: FiscalEndpointRole;
  ok: boolean;
  httpStatus: number;
  body: string;
  duracaoMs: number;
};

export type FiscalCommunicationAuditEvent = {
  ambiente: FiscalAmbienteComunicacao;
  endpoint: FiscalEndpointRole | string;
  resultado: "sucesso" | "erro" | "timeout" | "bloqueado";
  codigoErro: FiscalCommunicationErrorCode | null;
  mensagem: string;
  httpStatus: number | null;
  duracaoMs: number | null;
  detalhes: Record<string, unknown>;
};
