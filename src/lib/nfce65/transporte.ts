/**
 * CG-NFCE65-OFICIAL Etapa D — transporte HTTPS com A1.
 * Só aceita simulador local. SVRS/SEFAZ permanecem bloqueados pelo gate.
 */

import { Agent, request as httpsRequest } from "node:https";
import type { AmbienteNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { classificarAmbienteOperacaoNfce65, hostLocalNfce65 } from "./ambiente-operacao.ts";
import {
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  exigirAutorizacaoComunicacaoExternaNfce65,
  hostEhHomologacaoSvrsNfce,
  hostEhProducaoNfce,
} from "./gate-homologacao.ts";
import { SOAP_CONTENT_TYPE, soapActionNfce65, type ServicoSoapNfce65 } from "./soap-contratos.ts";

export type MaterialTlsNfce65 = {
  pfx: Buffer;
  senha: string;
  ca?: Buffer;
};

export type RespostaHttpNfce65 = {
  statusCode: number;
  body: string;
  duracaoMs: number;
};

export function exigirDestinoTransporteNfce65(
  url: string,
  ambiente: AmbienteNfce65,
  _opcoesIgnoradas: { comunicacaoHomologacaoLiberada?: boolean } = {},
): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ErroNfce65("ENDPOINT_INVALIDO", "URL de transporte inválida.");
  }
  if (parsed.protocol !== "https:") {
    throw new ErroNfce65("ENDPOINT_INVALIDO", "A comunicação fiscal exige HTTPS.");
  }
  const host = parsed.hostname.toLowerCase();
  const operacao = classificarAmbienteOperacaoNfce65({ ambiente, url });
  if (ambiente === "producao" || operacao === "producao" || hostEhProducaoNfce(host) || host === "nfce.svrs.rs.gov.br") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "Produção permanece bloqueada.");
  }
  if (hostLocalNfce65(host) || host === "127.0.0.1") return parsed;
  // O gate oficial é a única autoridade. Opção de chamada não abre SVRS/SEFAZ.
  void _opcoesIgnoradas;
  if (!GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada
    || !GATE_HOMOLOGACAO_NFCE65_ETAPA_A.cadastrarEndpointsReais
    || !GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir) {
    throw new ErroNfce65("GATE_HOMOLOGACAO_FECHADO", "Gate de homologação fechado: SVRS/SEFAZ não serão chamados.");
  }
  exigirAutorizacaoComunicacaoExternaNfce65(GATE_HOMOLOGACAO_NFCE65_ETAPA_A);
  if (!hostEhHomologacaoSvrsNfce(host)) {
    throw new ErroNfce65("HOST_NAO_AUTORIZADO", "Somente o host oficial de homologação SVRS pode ser usado.");
  }
  return parsed;
}

export function exigirComunicacaoAntesDoHttpsNfce65(url: string, ambiente: AmbienteNfce65): URL {
  return exigirDestinoTransporteNfce65(url, ambiente);
}

export async function postSoapNfce65(input: {
  url: string;
  ambiente: AmbienteNfce65;
  servico: ServicoSoapNfce65;
  envelope: string;
  tls: MaterialTlsNfce65;
  timeoutMs: number;
}): Promise<RespostaHttpNfce65> {
  const destino = exigirComunicacaoAntesDoHttpsNfce65(input.url, input.ambiente);
  const started = Date.now();
  const passphrase = input.tls.senha;
  const agent = new Agent({
    keepAlive: false,
    rejectUnauthorized: true,
    pfx: input.tls.pfx,
    passphrase,
    ca: input.tls.ca,
    minVersion: "TLSv1.2",
  });
  try {
    return await new Promise<RespostaHttpNfce65>((resolve, reject) => {
      const req = httpsRequest({
        protocol: destino.protocol,
        hostname: destino.hostname,
        port: destino.port || 443,
        path: `${destino.pathname}${destino.search}`,
        method: "POST",
        agent,
        timeout: input.timeoutMs,
        headers: {
          "content-type": `${SOAP_CONTENT_TYPE}; action="${soapActionNfce65(input.servico)}"`,
          "content-length": Buffer.byteLength(input.envelope),
          accept: "application/soap+xml, text/xml, */*",
        },
      }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
            duracaoMs: Date.now() - started,
          });
        });
        res.on("error", () => {
          reject(new ErroNfce65("CONEXAO_INTERROMPIDA", "A resposta HTTPS foi interrompida."));
        });
      });
      req.on("timeout", () => {
        req.destroy();
        reject(new ErroNfce65("TIMEOUT_COMUNICACAO", `Timeout de comunicação (${input.timeoutMs}ms).`));
      });
      req.on("error", (error) => {
        const message = error instanceof Error ? error.message : String(error);
        if (/timeout/i.test(message)) {
          reject(new ErroNfce65("TIMEOUT_COMUNICACAO", "Timeout de comunicação."));
          return;
        }
        if (/certificate|SSL|TLS|unable to verify|CERT_|alert/i.test(message)) {
          reject(new ErroNfce65("TLS_FALHA", "Falha de autenticação TLS."));
          return;
        }
        if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ECONNRESET|socket hang up/i.test(message)) {
          reject(new ErroNfce65("CONEXAO_INTERROMPIDA", "Conexão HTTPS interrompida ou indisponível."));
          return;
        }
        reject(new ErroNfce65("CONEXAO_INTERROMPIDA", "Falha de comunicação HTTPS."));
      });
      req.write(input.envelope);
      req.end();
    });
  } finally {
    agent.destroy();
  }
}
