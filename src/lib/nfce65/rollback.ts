/**
 * CG-NFCE65-OFICIAL Etapa A — rollback nunca apaga documento fiscal produzido.
 */

import { ErroNfce65 } from "./erros.ts";

export type InventarioFiscalRollback = {
  documentosOficiais: number;
  xmlsProduzidos: number;
  protocolosProduzidos: number;
};

export function rollback0030Permitido(inventario: InventarioFiscalRollback): boolean {
  return inventario.documentosOficiais === 0
    && inventario.xmlsProduzidos === 0
    && inventario.protocolosProduzidos === 0;
}

export function exigirRollbackSemApagarDocumento(inventario: InventarioFiscalRollback): void {
  if (!rollback0030Permitido(inventario)) {
    throw new ErroNfce65(
      "ROLLBACK_APAGARIA_DOCUMENTO",
      "Rollback recusado: já existem XML, protocolo ou documento fiscal oficial. A reversão não pode apagar esse material.",
    );
  }
}

export const CONTRATO_ROLLBACK_0030 = {
  apagaDocumentosFiscais: false,
  apagaXml: false,
  apagaProtocolo: false,
  dropTabelaDocumentos: false,
  permitidoSomenteSeInventarioZerado: true,
} as const;
