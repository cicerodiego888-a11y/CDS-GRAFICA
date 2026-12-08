import "server-only";

import type {
  FiscalAmbienteComunicacao,
  FiscalEndpointRole,
  FiscalEndpointUrls,
  FiscalModeloDocumentoComunicacao,
} from "./fiscal-communication-types.ts";
import { FiscalCommunicationError } from "./fiscal-communication-types.ts";

const CODIGOS_UF: Record<string, string> = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17",
  MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27", SE: "28", BA: "29",
  MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42", RS: "43",
  MS: "50", MT: "51", GO: "52", DF: "53",
};

function codigoUfSefaz(uf: string | null) {
  return CODIGOS_UF[(uf ?? "").toUpperCase()] ?? null;
}

/**
 * Catálogo de papéis de endpoint. URLs oficiais reais NÃO são acionadas automaticamente.
 * A comunicação usa apenas URLs persistidas na configuração do ambiente (ex.: simulador local).
 */
const ROLES: FiscalEndpointRole[] = [
  "autorizacao",
  "retAutorizacao",
  "consultaProtocolo",
  "statusServico",
  "evento",
  "inutilizacao",
  "qrCode",
];

export function listarPapeisEndpointFiscal(): FiscalEndpointRole[] {
  return [...ROLES];
}

export function criarUrlsPlaceholderCatalogo(input: {
  uf: string;
  ambiente: FiscalAmbienteComunicacao;
  modelo: FiscalModeloDocumentoComunicacao;
}): FiscalEndpointUrls {
  const codigoUf = codigoUfSefaz(input.uf);
  if (!codigoUf) {
    throw new FiscalCommunicationError(
      "CONFIG_AUSENTE",
      "UF inválida para catálogo de endpoints fiscais.",
      input.ambiente,
    );
  }
  // Placeholders documentais — não são hosts SEFAZ reais e não devem ser usados em produção
  // sem substituição explícita por URLs do ambiente (simulador ou homologação autorizada).
  const base = `https://fiscal-endpoint.local/${input.ambiente}/${codigoUf}/${input.modelo}`;
  return {
    autorizacao: `${base}/autorizacao`,
    retAutorizacao: `${base}/ret-autorizacao`,
    consultaProtocolo: `${base}/consulta-protocolo`,
    statusServico: `${base}/status-servico`,
    evento: `${base}/evento`,
    inutilizacao: `${base}/inutilizacao`,
    qrCode: `${base}/qrcode`,
  };
}

export class FiscalEndpointRegistry {
  private readonly urlsPorAmbiente: Map<FiscalAmbienteComunicacao, FiscalEndpointUrls>;

  constructor(urlsPorAmbiente: Map<FiscalAmbienteComunicacao, FiscalEndpointUrls>) {
    this.urlsPorAmbiente = urlsPorAmbiente;
  }

  static fromConfigs(
    configs: Array<{ ambiente: FiscalAmbienteComunicacao; urls: FiscalEndpointUrls }>,
  ) {
    const map = new Map<FiscalAmbienteComunicacao, FiscalEndpointUrls>();
    for (const cfg of configs) {
      map.set(cfg.ambiente, { ...cfg.urls });
    }
    return new FiscalEndpointRegistry(map);
  }

  obterUrl(ambiente: FiscalAmbienteComunicacao, endpoint: FiscalEndpointRole): string {
    const urls = this.urlsPorAmbiente.get(ambiente);
    if (!urls) {
      throw new FiscalCommunicationError(
        "CONFIG_AUSENTE",
        `Configuração de endpoints ausente para ${ambiente}.`,
        ambiente,
      );
    }
    const url = urls[endpoint];
    if (!url) {
      throw new FiscalCommunicationError(
        "ENDPOINT_AUSENTE",
        `Endpoint "${endpoint}" não configurado para ${ambiente}.`,
        ambiente,
      );
    }
    // Bloqueia acionamento acidental de hosts SEFAZ reais nesta sprint.
    if (/sefaz|svrs|nfe\.fazenda|nfce\.fazenda/i.test(url) && !/fiscal-simulador\.local|127\.0\.0\.1|localhost/i.test(url)) {
      throw new FiscalCommunicationError(
        "SEFAZ_REAL_BLOQUEADA",
        "Transmissão a endpoints SEFAZ reais está bloqueada nesta sprint.",
        ambiente,
      );
    }
    return url;
  }

  ambientesRegistrados(): FiscalAmbienteComunicacao[] {
    return [...this.urlsPorAmbiente.keys()];
  }
}
