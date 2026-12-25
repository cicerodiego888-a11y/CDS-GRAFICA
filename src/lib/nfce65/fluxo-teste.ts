/**
 * CG-NFCE65-OFICIAL Etapa F — fluxo integrado só em teste.
 * Usa PostgreSQL descartável e simulador HTTPS local. Não chama SVRS/SEFAZ.
 */

import type { Pool } from "pg";
import type { MapaPagamentoFiscalNfce65, PedidoXmlNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { validarPreEmissaoNfce65 } from "./pre-emissao.ts";
import { gerarXmlNfce65 } from "./xml.ts";
import { montarQrCodeNfce65 } from "./qrcode.ts";
import { assinarXmlNfce65, verificarAssinaturaNfce65, type MaterialA1Nfce65 } from "./assinatura.ts";
import { validarXsdOficialNfce65 } from "./xsd.ts";
import {
  autorizarNfce65Soap,
  consultarProtocoloNfce65Soap,
  consultarReciboNfce65Soap,
} from "./cliente-soap.ts";
import { exigirDestinoTransporteNfce65, type MaterialTlsNfce65 } from "./transporte.ts";
import {
  criarRepositorioEmissaoNfce65,
  exigirBancoDescartavelNfce65,
  type DocumentoPersistidoNfce65,
} from "./persistencia.ts";
import type { ResultadoXsdNfce65 } from "./interfaces.ts";
import { GATE_HOMOLOGACAO_NFCE65_ETAPA_A } from "./gate-homologacao.ts";
import { comporPedidoXmlDaVendaNfce65, type ComposicaoVendaNfce65 } from "./composicao-venda.ts";

export type RepositorioFluxoNfce65 = ReturnType<typeof criarRepositorioEmissaoNfce65>;

export type PedidoFluxoTesteNfce65 = {
  databaseUrl: string;
  pool: Pool;
  pedido: PedidoXmlNfce65;
  serie: string;
  a1: MaterialA1Nfce65;
  csc: { identificadorCsc: string; csc: string; ambiente: "homologacao" };
  soapUrl: string;
  tls: MaterialTlsNfce65;
  timeoutMs?: number;
  repositorio?: RepositorioFluxoNfce65;
  validarXsd?: (xml: string) => ResultadoXsdNfce65;
};

export type ResultadoFluxoTesteNfce65 = {
  documento: DocumentoPersistidoNfce65;
  xmlAssinado: string | null;
  httpStatus: number | null;
  retransmitiu: false;
};

function repoDe(input: PedidoFluxoTesteNfce65): RepositorioFluxoNfce65 {
  return input.repositorio ?? criarRepositorioEmissaoNfce65(input.pool);
}

function exigirAmbienteTeste(input: PedidoFluxoTesteNfce65): void {
  exigirBancoDescartavelNfce65(input.databaseUrl);
  if (input.pedido.ambiente !== "homologacao") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "O fluxo de teste da Etapa F só opera em homologação.");
  }
  if (GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada) {
    throw new ErroNfce65("GATE_HOMOLOGACAO_FECHADO", "O gate de homologação deve permanecer fechado.");
  }
  exigirDestinoTransporteNfce65(input.soapUrl, "homologacao");
}

async function persistirResultadoSoap(
  repo: RepositorioFluxoNfce65,
  documentoId: number,
  xmlAssinado: string,
  resultado: Awaited<ReturnType<typeof autorizarNfce65Soap>>,
): Promise<DocumentoPersistidoNfce65> {
  if (resultado.incerto || !resultado.retorno) {
    return repo.registrarTimeout(documentoId);
  }
  if (resultado.httpStatus === 200 && resultado.retorno.autorizado !== true && resultado.retorno.reciboLote !== true && resultado.retorno.rejeitado !== true) {
    return repo.registrarTimeout(documentoId);
  }
  if (resultado.retorno.reciboLote) {
    if (!resultado.retorno.nRec) {
      return repo.registrarTimeout(documentoId);
    }
    return repo.registrarRecibo({
      documentoId,
      nRec: resultado.retorno.nRec,
      cStat: resultado.retorno.cStat ?? "103",
      xMotivo: resultado.retorno.xMotivo ?? "Lote recebido com sucesso",
    });
  }
  if (resultado.retorno.autorizado && resultado.retorno.nProt) {
    return repo.registrarAutorizacao({
      documentoId,
      nProt: resultado.retorno.nProt,
      cStat: resultado.retorno.cStatProt ?? "100",
      xMotivo: resultado.retorno.xMotivoProt ?? resultado.retorno.xMotivo ?? "Autorizado o uso da NF-e",
      xmlAutorizado: xmlAssinado,
    });
  }
  if (resultado.retorno.rejeitado) {
    return repo.registrarRejeicao({
      documentoId,
      cStat: resultado.retorno.cStatProt ?? resultado.retorno.cStat ?? "999",
      xMotivo: resultado.retorno.xMotivoProt ?? resultado.retorno.xMotivo ?? "Rejeicao simulada",
    });
  }
  return repo.registrarTimeout(documentoId);
}

export async function emitirFluxoTesteNfce65(input: PedidoFluxoTesteNfce65): Promise<ResultadoFluxoTesteNfce65> {
  exigirAmbienteTeste(input);
  validarPreEmissaoNfce65(input.pedido);
  const repo = repoDe(input);
  const existente = await repo.recuperarPorVenda({
    empresaId: input.pedido.empresaId,
    vendaId: input.pedido.vendaId,
    ambiente: input.pedido.ambiente,
  });
  if (existente?.estado === "autorizada") {
    return { documento: existente, xmlAssinado: existente.xmlEnviado, httpStatus: null, retransmitiu: false };
  }
  if (existente && (existente.estado === "reconciliacao" || existente.estado === "enviada" || existente.estado === "aguardando_recibo")) {
    throw new ErroNfce65(
      "RETRANSMISSAO_SEM_CONSULTA",
      "Resultado incerto ou recibo pendente exige consulta antes de qualquer reenvio.",
    );
  }

  const reserva = await repo.reservarNumeracao({
    empresaId: input.pedido.empresaId,
    vendaId: input.pedido.vendaId,
    ambiente: input.pedido.ambiente,
    serie: input.serie,
  });
  const xml = gerarXmlNfce65(input.pedido, reserva);
  const qr = montarQrCodeNfce65({
    xml: xml.xml,
    ambiente: "homologacao",
    ambienteCsc: input.csc.ambiente,
    identificadorCsc: input.csc.identificadorCsc,
    csc: input.csc.csc,
  });
  const xmlAssinado = assinarXmlNfce65(qr.xmlComSupl, input.a1);
  const assinatura = verificarAssinaturaNfce65(xmlAssinado);
  if (!assinatura.ok) {
    throw new ErroNfce65("ASSINATURA_INVALIDA", assinatura.motivo);
  }
  const xsd = (input.validarXsd ?? validarXsdOficialNfce65)(xmlAssinado);
  if (!xsd.ok) {
    throw new ErroNfce65("XSD_INVALIDO", xsd.erros.join(" | ") || "XML reprovado no XSD oficial.");
  }

  try {
    await repo.persistirTentativa({
      documentoId: reserva.documentoId,
      xmlAssinado,
      chaveAcesso: xml.chaveAcesso,
      qrCode: qr.qrCode,
      digestValue: assinatura.digest,
    });
  } catch (error) {
    throw error instanceof ErroNfce65
      ? error
      : new ErroNfce65("TENTATIVA_NAO_PERSISTIDA", "Falha ao persistir a tentativa antes do envio.");
  }

  await repo.marcarEnviada(reserva.documentoId);
  let soap;
  try {
    soap = await autorizarNfce65Soap({
      url: input.soapUrl,
      ambiente: "homologacao",
      empresaId: input.pedido.empresaId,
      vendaId: input.pedido.vendaId,
      idLote: String(reserva.documentoId),
      xmlAssinado,
      tls: input.tls,
      timeoutMs: input.timeoutMs,
    });
  } catch (error) {
    await repo.registrarTimeout(reserva.documentoId);
    throw error;
  }

  try {
    const documento = await persistirResultadoSoap(repo, reserva.documentoId, xmlAssinado, soap);
    return {
      documento,
      xmlAssinado,
      httpStatus: soap.httpStatus,
      retransmitiu: false,
    };
  } catch (error) {
    try {
      await repo.registrarTimeout(reserva.documentoId);
    } catch {
      /* o estado enviado permanece incerto mesmo se o timeout não gravar */
    }
    if (error instanceof ErroNfce65) throw error;
    const detalhe = error instanceof Error ? error.message : String(error);
    throw new ErroNfce65("TENTATIVA_NAO_PERSISTIDA", `Falha ao persistir o resultado depois do envio: ${detalhe}`);
  }
}

export async function consultarReciboFluxoTesteNfce65(input: PedidoFluxoTesteNfce65 & { documentoId: number }): Promise<ResultadoFluxoTesteNfce65> {
  exigirAmbienteTeste(input);
  const repo = repoDe(input);
  const atual = await repo.recuperarAposReinicio(input.documentoId);
  if (atual.estado === "autorizada") {
    return { documento: atual, xmlAssinado: atual.xmlEnviado, httpStatus: null, retransmitiu: false };
  }
  if (!atual.nRec) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Consulta de recibo exige nRec persistido.");
  }
  const soap = await consultarReciboNfce65Soap({
    url: input.soapUrl,
    ambiente: "homologacao",
    nRec: atual.nRec,
    tls: input.tls,
    timeoutMs: input.timeoutMs,
  });
  if (soap.incerto || !soap.retorno) {
    const documento = await repo.registrarTimeout(atual.id);
    return { documento, xmlAssinado: atual.xmlEnviado, httpStatus: soap.httpStatus, retransmitiu: false };
  }
  if (soap.retorno.autorizado && soap.retorno.nProt) {
    const documento = await repo.registrarAutorizacao({
      documentoId: atual.id,
      nProt: soap.retorno.nProt,
      cStat: soap.retorno.cStatProt ?? "100",
      xMotivo: soap.retorno.xMotivoProt ?? soap.retorno.xMotivo ?? "Autorizado o uso da NF-e",
      xmlAutorizado: atual.xmlEnviado ?? "",
    });
    return { documento, xmlAssinado: atual.xmlEnviado, httpStatus: soap.httpStatus, retransmitiu: false };
  }
  if (soap.retorno.rejeitado) {
    const documento = await repo.registrarRejeicao({
      documentoId: atual.id,
      cStat: soap.retorno.cStatProt ?? soap.retorno.cStat ?? "999",
      xMotivo: soap.retorno.xMotivoProt ?? soap.retorno.xMotivo ?? "Rejeicao simulada",
    });
    return { documento, xmlAssinado: atual.xmlEnviado, httpStatus: soap.httpStatus, retransmitiu: false };
  }
  const documento = await repo.registrarReconciliacao({
    documentoId: atual.id,
    consulta: { consultaConcluida: true, cStat: soap.retorno.cStat, protocolo: soap.retorno.nProt, situacao: "ainda_incerta" },
  });
  return { documento, xmlAssinado: atual.xmlEnviado, httpStatus: soap.httpStatus, retransmitiu: false };
}

export async function reconciliarFluxoTesteNfce65(input: PedidoFluxoTesteNfce65 & { documentoId: number }): Promise<{
  documento: DocumentoPersistidoNfce65;
  consulta: Awaited<ReturnType<typeof consultarProtocoloNfce65Soap>>;
}> {
  exigirAmbienteTeste(input);
  const repo = repoDe(input);
  const atual = await repo.recuperarAposReinicio(input.documentoId);
  if (!atual.chaveAcesso) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Reconciliação exige chave de acesso persistida.");
  }
  const consulta = await consultarProtocoloNfce65Soap({
    url: input.soapUrl,
    ambiente: "homologacao",
    chaveAcesso: atual.chaveAcesso,
    tls: input.tls,
    timeoutMs: input.timeoutMs,
  });
  if (consulta.situacao === "autorizada" && consulta.protocolo) {
    const documento = await repo.registrarAutorizacao({
      documentoId: atual.id,
      nProt: consulta.protocolo,
      cStat: consulta.cStat ?? "100",
      xMotivo: "Autorizado o uso da NF-e",
      xmlAutorizado: atual.xmlEnviado ?? "",
    });
    return { documento, consulta };
  }
  const documento = await repo.registrarReconciliacao({
    documentoId: atual.id,
    consulta,
  });
  return { documento, consulta };
}

export async function recuperarFluxoTesteNfce65(input: {
  databaseUrl: string;
  pool: Pool;
  documentoId: number;
}): Promise<DocumentoPersistidoNfce65> {
  exigirBancoDescartavelNfce65(input.databaseUrl);
  return criarRepositorioEmissaoNfce65(input.pool).recuperarAposReinicio(input.documentoId);
}

export async function emitirFluxoTesteDaVendaNfce65(
  input: Omit<PedidoFluxoTesteNfce65, "pedido"> & {
    empresaId: number;
    vendaId: number;
    mapaPagamentos: MapaPagamentoFiscalNfce65 | null;
    classificarVendaComoFiscal?: boolean;
    crt?: "1" | "2" | "3" | "4" | null;
  },
): Promise<ResultadoFluxoTesteNfce65 & { composicao: ComposicaoVendaNfce65 }> {
  const composicao = await comporPedidoXmlDaVendaNfce65({
    databaseUrl: input.databaseUrl,
    pool: input.pool,
    empresaId: input.empresaId,
    vendaId: input.vendaId,
    mapaPagamentos: input.mapaPagamentos,
    classificarVendaComoFiscal: input.classificarVendaComoFiscal,
    ...(input.crt !== undefined ? { crt: input.crt } : {}),
  });
  const resultado = await emitirFluxoTesteNfce65({
    ...input,
    pedido: composicao.pedido,
  });
  return { ...resultado, composicao };
}
