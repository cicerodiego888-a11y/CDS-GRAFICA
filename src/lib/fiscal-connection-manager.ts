import "server-only";

import { Agent, request as httpsRequest, type RequestOptions } from "node:https";
import { URL } from "node:url";
import {
  FiscalCommunicationError,
  type FiscalAmbienteComunicacao,
} from "./fiscal-communication-types.ts";

export type FiscalTlsMaterial = {
  /** PKCS#12 em bytes (certificado A1). */
  pfx?: Buffer;
  passphrase?: string;
  /** CA adicional confiável (ex.: CA do simulador local). */
  ca?: Buffer | Buffer[];
};

export type FiscalHttpExchange = {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  duracaoMs: number;
};

export class FiscalConnectionManager {
  private readonly defaults: {
    timeoutMs: number;
    tls: FiscalTlsMaterial;
    ambiente: FiscalAmbienteComunicacao;
  };

  constructor(defaults: {
    timeoutMs: number;
    tls: FiscalTlsMaterial;
    ambiente: FiscalAmbienteComunicacao;
  }) {
    this.defaults = defaults;
  }

  criarAgent(): Agent {
    const options: ConstructorParameters<typeof Agent>[0] = {
      keepAlive: false,
      rejectUnauthorized: true,
    };
    if (this.defaults.tls.ca) options.ca = this.defaults.tls.ca;
    if (this.defaults.tls.pfx) {
      options.pfx = this.defaults.tls.pfx;
      options.passphrase = this.defaults.tls.passphrase;
    }
    return new Agent(options);
  }

  async post(url: string, body: string, contentType = "application/xml"): Promise<FiscalHttpExchange> {
    const started = Date.now();
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      throw new FiscalCommunicationError(
        "HTTP_INVALIDO",
        "A comunicação fiscal exige HTTPS.",
        this.defaults.ambiente,
      );
    }

    const agent = this.criarAgent();
    const requestOptions: RequestOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || 443,
      path: `${parsed.pathname}${parsed.search}`,
      method: "POST",
      agent,
      headers: {
        "content-type": contentType,
        "content-length": Buffer.byteLength(body),
        accept: "application/xml, text/xml, */*",
      },
      timeout: this.defaults.timeoutMs,
      rejectUnauthorized: true,
      ca: this.defaults.tls.ca,
      pfx: this.defaults.tls.pfx,
      passphrase: this.defaults.tls.passphrase,
    };

    try {
      return await new Promise<FiscalHttpExchange>((resolve, reject) => {
        const req = httpsRequest(requestOptions, (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
          res.on("end", () => {
            resolve({
              statusCode: res.statusCode ?? 0,
              headers: res.headers as Record<string, string | string[] | undefined>,
              body: Buffer.concat(chunks).toString("utf8"),
              duracaoMs: Date.now() - started,
            });
          });
        });
        req.on("timeout", () => {
          req.destroy(new FiscalCommunicationError(
            "TIMEOUT",
            `Timeout de comunicação (${this.defaults.timeoutMs}ms) em ${this.defaults.ambiente}.`,
            this.defaults.ambiente,
          ));
        });
        req.on("error", (error) => {
          const message = error instanceof Error ? error.message : String(error);
          if (error instanceof FiscalCommunicationError) {
            reject(error);
            return;
          }
          if (/timeout/i.test(message)) {
            reject(new FiscalCommunicationError("TIMEOUT", message, this.defaults.ambiente));
            return;
          }
          if (/certificate|SSL|TLS|unable to verify|CERT_/i.test(message)) {
            reject(new FiscalCommunicationError("TLS_FALHA", "Falha de autenticação TLS na comunicação fiscal.", this.defaults.ambiente));
            return;
          }
          if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(message)) {
            reject(new FiscalCommunicationError("SERVICO_INDISPONIVEL", "Serviço de comunicação indisponível.", this.defaults.ambiente));
            return;
          }
          reject(new FiscalCommunicationError("HTTP_INVALIDO", "Falha de comunicação HTTPS.", this.defaults.ambiente));
        });
        req.write(body);
        req.end();
      });
    } finally {
      agent.destroy();
    }
  }
}
