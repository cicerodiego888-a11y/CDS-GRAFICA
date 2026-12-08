import "server-only";

import { XMLValidator } from "fast-xml-parser";
import { FiscalCommunicationAudit } from "./fiscal-communication-audit.ts";
import { FiscalConnectionManager } from "./fiscal-connection-manager.ts";
import { FiscalEndpointRegistry } from "./fiscal-endpoint-registry.ts";
import {
  FiscalCommunicationError,
  type FiscalAmbienteComunicacao,
  type FiscalAmbienteComunicacaoConfig,
  type FiscalCommunicationRequest,
  type FiscalCommunicationResponse,
  type FiscalInstalacaoMonoempresa,
} from "./fiscal-communication-types.ts";
import { impedirMisturaDeAmbiente } from "./fiscal-communication-guards.ts";
import { normalizarCnpj } from "./fiscal-pkcs12-inspector.ts";

export type FiscalCommunicationDeps = {
  instalacao: FiscalInstalacaoMonoempresa;
  configs: Map<FiscalAmbienteComunicacao, FiscalAmbienteComunicacaoConfig>;
  registry: FiscalEndpointRegistry;
  audit: FiscalCommunicationAudit;
  carregarCertificado: () => Promise<{
    pfx: Buffer;
    password: string;
    cnpjCertificado: string;
    validoAte: Date;
  } | null>;
  carregarCsc: (ambiente: FiscalAmbienteComunicacao) => Promise<{
    ambiente: FiscalAmbienteComunicacao;
    identifier: string;
    secret: string;
  } | null>;
  caExtra?: Buffer | Buffer[];
  /** Bloqueia qualquer host que não seja simulador/local (padrão true nesta sprint). */
  bloquearSefazReal?: boolean;
};

function xmlPareceValido(body: string) {
  if (!body || !body.trim()) return false;
  const result = XMLValidator.validate(body, { allowBooleanAttributes: true });
  return result === true;
}

export class FiscalCommunicationService {
  private readonly deps: FiscalCommunicationDeps;

  constructor(deps: FiscalCommunicationDeps) {
    this.deps = deps;
  }

  private config(ambiente: FiscalAmbienteComunicacao) {
    const cfg = this.deps.configs.get(ambiente);
    if (!cfg) {
      throw new FiscalCommunicationError(
        "CONFIG_AUSENTE",
        `Configuração de comunicação ausente para ${ambiente}.`,
        ambiente,
      );
    }
    if (cfg.ambiente !== ambiente) {
      throw new FiscalCommunicationError(
        "CONFIG_MISTURA_AMBIENTE",
        "Configuração de ambiente inconsistente.",
        ambiente,
      );
    }
    const cnpj = normalizarCnpj(cfg.cnpjInstalacao);
    if (!cnpj || cnpj !== this.deps.instalacao.cnpj) {
      throw new FiscalCommunicationError(
        "CNPJ_DIVERGENTE",
        "CNPJ da configuração diverge do CNPJ único da instalação.",
        ambiente,
      );
    }
    return cfg;
  }

  private async prepararTls(ambiente: FiscalAmbienteComunicacao, requerCertificado: boolean) {
    if (!requerCertificado) {
      return { ca: this.deps.caExtra };
    }
    const cert = await this.deps.carregarCertificado();
    if (!cert) {
      throw new FiscalCommunicationError("CERTIFICADO_AUSENTE", "Certificado A1 ausente na instalação.", ambiente);
    }
    if (cert.validoAte.getTime() < Date.now()) {
      throw new FiscalCommunicationError("CERTIFICADO_EXPIRADO", "Certificado A1 expirado.", ambiente);
    }
    const cnpjCert = normalizarCnpj(cert.cnpjCertificado);
    if (!cnpjCert || cnpjCert !== this.deps.instalacao.cnpj) {
      throw new FiscalCommunicationError(
        "CERTIFICADO_INCOMPATIVEL",
        "Certificado A1 incompatível com o CNPJ único da instalação.",
        ambiente,
      );
    }
    return {
      pfx: cert.pfx,
      passphrase: cert.password,
      ca: this.deps.caExtra,
    };
  }

  private async garantirCsc(ambiente: FiscalAmbienteComunicacao) {
    const csc = await this.deps.carregarCsc(ambiente);
    if (!csc) {
      throw new FiscalCommunicationError("CSC_AUSENTE", `CSC ausente para ${ambiente}.`, ambiente);
    }
    impedirMisturaDeAmbiente(ambiente, csc.ambiente, "csc");
    return csc;
  }

  async enviar(request: FiscalCommunicationRequest): Promise<FiscalCommunicationResponse> {
    const ambiente = request.ambiente;
    const started = Date.now();
    try {
      const cfg = this.config(ambiente);
      if (request.requerCsc) await this.garantirCsc(ambiente);
      const tls = await this.prepararTls(ambiente, request.requerCertificado !== false);
      const url = this.deps.registry.obterUrl(ambiente, request.endpoint);

      const manager = new FiscalConnectionManager({
        timeoutMs: cfg.timeoutMs,
        tls,
        ambiente,
      });
      const exchange = await manager.post(url, request.body, request.contentType ?? "application/xml");

      if (exchange.statusCode <= 0 || exchange.statusCode >= 600) {
        throw new FiscalCommunicationError("HTTP_INVALIDO", "Resposta HTTP inválida.", ambiente);
      }
      if (exchange.statusCode === 503 || exchange.statusCode === 502 || exchange.statusCode === 504) {
        throw new FiscalCommunicationError("SERVICO_INDISPONIVEL", "Serviço indisponível.", ambiente);
      }
      if (exchange.statusCode < 200 || exchange.statusCode >= 300) {
        throw new FiscalCommunicationError(
          "HTTP_INVALIDO",
          `HTTP ${exchange.statusCode} na comunicação fiscal.`,
          ambiente,
        );
      }
      if (!xmlPareceValido(exchange.body)) {
        throw new FiscalCommunicationError("XML_INVALIDO", "Resposta XML inválida.", ambiente);
      }

      const response: FiscalCommunicationResponse = {
        ambiente,
        endpoint: request.endpoint,
        ok: true,
        httpStatus: exchange.statusCode,
        body: exchange.body,
        duracaoMs: exchange.duracaoMs,
      };
      await this.deps.audit.registrar({
        ambiente,
        endpoint: request.endpoint,
        resultado: "sucesso",
        codigoErro: null,
        mensagem: "Comunicação fiscal simulada/local concluída.",
        httpStatus: exchange.statusCode,
        duracaoMs: exchange.duracaoMs,
        detalhes: {
          urlHost: new URL(url).host,
          bytesResposta: Buffer.byteLength(exchange.body),
          // nunca registrar body bruto se contiver segredos — apenas metadados
        },
      });
      return response;
    } catch (error) {
      const fiscalError = error instanceof FiscalCommunicationError
        ? error
        : new FiscalCommunicationError("HTTP_INVALIDO", "Falha na comunicação fiscal.", ambiente);
      await this.deps.audit.registrar({
        ambiente,
        endpoint: request.endpoint,
        resultado: fiscalError.codigo === "TIMEOUT" ? "timeout" : fiscalError.codigo === "SEFAZ_REAL_BLOQUEADA" ? "bloqueado" : "erro",
        codigoErro: fiscalError.codigo,
        mensagem: fiscalError.message,
        httpStatus: null,
        duracaoMs: Date.now() - started,
        detalhes: {},
      });
      throw fiscalError;
    }
  }
}
