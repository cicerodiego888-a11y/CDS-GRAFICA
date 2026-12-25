/**
 * CG-NFCE65-OFICIAL Etapa A — portas dos módulos oficiais.
 * XML, XSD, assinatura, QR e SOAP local existem nas etapas B–D.
 * O cliente SVRS permanece bloqueado pelo gate.
 */

import type {
  AmbienteNfce65,
  ConsultaReconciliacaoNfce65,
  PedidoXmlNfce65,
  ReservaNumeracaoNfce65,
  TentativaEmissaoNfce65,
} from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";

export type ResultadoXsdNfce65 = { ok: true } | { ok: false; erros: string[] };

export interface GeradorXmlNfce65 {
  gerar(pedido: PedidoXmlNfce65, reserva: ReservaNumeracaoNfce65): string;
}

export interface ValidadorXsdNfce65 {
  validar(xml: string): ResultadoXsdNfce65;
}

export interface AssinadorA1Nfce65 {
  assinar(xml: string): Promise<string>;
}

export interface GeradorQrCodeNfce65 {
  montar(input: { xmlAssinado: string; ambiente: AmbienteNfce65 }): string;
}

export interface ClienteSoapSvrsNfce65 {
  autorizar(xmlAssinado: string): Promise<string>;
  consultarRecibo(nRec: string): Promise<string>;
  consultarProtocolo(chaveAcesso: string): Promise<ConsultaReconciliacaoNfce65>;
  statusServico(): Promise<string>;
}

export interface RepositorioEmissaoNfce65 {
  reservarNumeracao(input: {
    empresaId: number;
    vendaId: number;
    ambiente: AmbienteNfce65;
  }): Promise<ReservaNumeracaoNfce65>;
  persistirTentativa(tentativa: TentativaEmissaoNfce65): Promise<void>;
  registrarReconciliacao(documentoId: number, motivo: string): Promise<void>;
}

function naoImplementado(porta: string): never {
  throw new ErroNfce65(
    "MODULO_ETAPA_POSTERIOR",
    `${porta} pertence a etapa posterior. A Etapa A define apenas o contrato.`,
  );
}

export const GeradorXmlNfce65NaoImplementado: GeradorXmlNfce65 = {
  gerar() {
    return naoImplementado("GeradorXmlNfce65");
  },
};

export const ValidadorXsdNfce65NaoImplementado: ValidadorXsdNfce65 = {
  validar() {
    return naoImplementado("ValidadorXsdNfce65");
  },
};

export const AssinadorA1Nfce65NaoImplementado: AssinadorA1Nfce65 = {
  async assinar() {
    return naoImplementado("AssinadorA1Nfce65");
  },
};

export const GeradorQrCodeNfce65NaoImplementado: GeradorQrCodeNfce65 = {
  montar() {
    return naoImplementado("GeradorQrCodeNfce65");
  },
};

function svrsBloqueada(porta: string): never {
  throw new ErroNfce65(
    "GATE_HOMOLOGACAO_FECHADO",
    `${porta} não chama a SVRS. A Etapa D só admite simulador local com o gate fechado.`,
  );
}

export const ClienteSoapSvrsNfce65NaoImplementado: ClienteSoapSvrsNfce65 = {
  async autorizar() {
    return svrsBloqueada("ClienteSoapSvrsNfce65.autorizar");
  },
  async consultarRecibo() {
    return svrsBloqueada("ClienteSoapSvrsNfce65.consultarRecibo");
  },
  async consultarProtocolo() {
    return svrsBloqueada("ClienteSoapSvrsNfce65.consultarProtocolo");
  },
  async statusServico() {
    return svrsBloqueada("ClienteSoapSvrsNfce65.statusServico");
  },
};
