import "server-only";

import { redigirDadosAuditoria, redigirTextoAuditoria } from "./audit-redaction.ts";
import type { FiscalCommunicationAuditEvent } from "./fiscal-communication-types.ts";

export function sanitizarEventoComunicacao(
  evento: FiscalCommunicationAuditEvent,
): FiscalCommunicationAuditEvent {
  return {
    ...evento,
    mensagem: redigirTextoAuditoria(evento.mensagem),
    detalhes: redigirDadosAuditoria(evento.detalhes) as Record<string, unknown>,
  };
}

export class FiscalCommunicationAudit {
  private readonly memoria: FiscalCommunicationAuditEvent[] = [];
  private readonly persistir: boolean;

  constructor(persistir = true) {
    this.persistir = persistir;
  }

  async registrar(evento: FiscalCommunicationAuditEvent) {
    const seguro = sanitizarEventoComunicacao(evento);
    this.memoria.push(seguro);
    if (!this.persistir) return seguro;

    const { db } = await import("@/db");
    const { fiscalComunicacaoEventos } = await import("@/db/schema");
    await db.insert(fiscalComunicacaoEventos).values({
      ambiente: seguro.ambiente,
      endpoint: String(seguro.endpoint),
      resultado: seguro.resultado,
      codigoErro: seguro.codigoErro,
      mensagem: seguro.mensagem,
      httpStatus: seguro.httpStatus,
      duracaoMs: seguro.duracaoMs,
      detalhes: seguro.detalhes,
    });
    return seguro;
  }

  listarMemoria() {
    return [...this.memoria];
  }
}
