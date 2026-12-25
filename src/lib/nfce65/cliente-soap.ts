/**
 * CG-NFCE65-OFICIAL Etapa D — cliente SOAP NFC-e.
 * Resultado incerto não é reenviado. Recibo não é tratado como autorização.
 */

import type { AmbienteNfce65, ConsultaReconciliacaoNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { montarChaveIdempotenciaNfce65 } from "./idempotencia.ts";
import { classificarResultadoIncerto, exigirConsultaAntesDeRetransmitir } from "./reconciliacao.ts";
import {
  montarSoapAutorizacao,
  montarSoapConsultaProtocolo,
  montarSoapRetAutorizacao,
  montarSoapStatusServico,
} from "./soap-envelope.ts";
import {
  consultaReconciliacaoDeRetorno,
  parseSoapFiscalNfce65,
  type RetornoFiscalNfce65,
} from "./soap-parser.ts";
import { exigirComunicacaoAntesDoHttpsNfce65, postSoapNfce65, type MaterialTlsNfce65 } from "./transporte.ts";
import type { ServicoSoapNfce65 } from "./soap-contratos.ts";

export type ResultadoComunicacaoNfce65 = {
  httpStatus: number;
  retorno: RetornoFiscalNfce65 | null;
  incerto: boolean;
  motivoIncerto: "timeout" | "indisponibilidade" | "http_sem_cstat" | "resposta_incompleta" | null;
  retransmitir: false;
};

type TentativaLocal = {
  chave: string;
  estado: "enviada" | "reconciliacao" | "autorizada" | "rejeitada";
  nRec: string | null;
};

const tentativas = new Map<string, TentativaLocal>();

export function limparTentativasSoapNfce65(): void {
  tentativas.clear();
}

function tpAmbDe(ambiente: AmbienteNfce65): "2" {
  if (ambiente !== "homologacao") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "A Etapa D só comunica em homologação simulada.");
  }
  return "2";
}

async function enviar(input: {
  url: string;
  ambiente: AmbienteNfce65;
  servico: ServicoSoapNfce65;
  envelope: string;
  tls: MaterialTlsNfce65;
  timeoutMs: number;
}): Promise<ResultadoComunicacaoNfce65> {
  exigirComunicacaoAntesDoHttpsNfce65(input.url, input.ambiente);
  try {
    const http = await postSoapNfce65(input);
    try {
      const retorno = parseSoapFiscalNfce65(http.body);
      if (retorno.tpAmb && retorno.tpAmb !== "2") {
        throw new ErroNfce65("AMBIENTE_INVALIDO", "Retorno fiscal de ambiente diferente de homologação.");
      }
      return {
        httpStatus: http.statusCode,
        retorno,
        incerto: false,
        motivoIncerto: null,
        retransmitir: false,
      };
    } catch (error) {
      const motivo = error instanceof ErroNfce65 && error.codigo === "SOAP_INVALIDO"
        ? "resposta_incompleta"
        : "http_sem_cstat";
      classificarResultadoIncerto(motivo === "http_sem_cstat" ? "http_sem_cstat" : "resposta_incompleta");
      return {
        httpStatus: http.statusCode,
        retorno: null,
        incerto: true,
        motivoIncerto: http.statusCode === 200 ? motivo : "http_sem_cstat",
        retransmitir: false,
      };
    }
  } catch (error) {
    if (error instanceof ErroNfce65 && (error.codigo === "TIMEOUT_COMUNICACAO" || error.codigo === "CONEXAO_INTERROMPIDA" || error.codigo === "TLS_FALHA")) {
      const motivo = error.codigo === "TIMEOUT_COMUNICACAO" ? "timeout" : "indisponibilidade";
      classificarResultadoIncerto(motivo);
      return {
        httpStatus: 0,
        retorno: null,
        incerto: true,
        motivoIncerto: motivo,
        retransmitir: false,
      };
    }
    throw error;
  }
}

export async function autorizarNfce65Soap(input: {
  url: string;
  ambiente: AmbienteNfce65;
  empresaId: number;
  vendaId: number;
  idLote: string;
  xmlAssinado: string;
  tls: MaterialTlsNfce65;
  timeoutMs?: number;
}): Promise<ResultadoComunicacaoNfce65> {
  tpAmbDe(input.ambiente);
  exigirComunicacaoAntesDoHttpsNfce65(input.url, input.ambiente);
  const chave = montarChaveIdempotenciaNfce65({
    empresaId: input.empresaId,
    vendaId: input.vendaId,
    ambiente: input.ambiente,
  });
  const anterior = tentativas.get(chave);
  if (anterior?.estado === "reconciliacao" || anterior?.estado === "enviada") {
    throw new ErroNfce65(
      "RETRANSMISSAO_SEM_CONSULTA",
      "Resultado incerto da autorização exige consulta antes de qualquer reenvio.",
    );
  }
  if (anterior?.estado === "autorizada") {
    throw new ErroNfce65("RETRANSMISSAO_SEM_CONSULTA", "Documento já autorizado não se reenvia.");
  }
  tentativas.set(chave, { chave, estado: "enviada", nRec: null });
  const resultado = await enviar({
    url: input.url,
    ambiente: input.ambiente,
    servico: "autorizacao",
    envelope: montarSoapAutorizacao({ idLote: input.idLote, xmlAssinado: input.xmlAssinado, indSinc: "1" }),
    tls: input.tls,
    timeoutMs: input.timeoutMs ?? 8000,
  });
  if (resultado.incerto) {
    tentativas.set(chave, { chave, estado: "reconciliacao", nRec: null });
    return resultado;
  }
  if (resultado.retorno?.autorizado) {
    tentativas.set(chave, { chave, estado: "autorizada", nRec: resultado.retorno.nRec });
  } else if (resultado.retorno?.reciboLote) {
    tentativas.set(chave, { chave, estado: "enviada", nRec: resultado.retorno.nRec });
  } else {
    tentativas.set(chave, { chave, estado: "rejeitada", nRec: resultado.retorno?.nRec ?? null });
  }
  return resultado;
}

export async function consultarReciboNfce65Soap(input: {
  url: string;
  ambiente: AmbienteNfce65;
  nRec: string;
  tls: MaterialTlsNfce65;
  timeoutMs?: number;
}): Promise<ResultadoComunicacaoNfce65> {
  return enviar({
    url: input.url,
    ambiente: input.ambiente,
    servico: "retAutorizacao",
    envelope: montarSoapRetAutorizacao({ tpAmb: tpAmbDe(input.ambiente), nRec: input.nRec }),
    tls: input.tls,
    timeoutMs: input.timeoutMs ?? 8000,
  });
}

export async function consultarProtocoloNfce65Soap(input: {
  url: string;
  ambiente: AmbienteNfce65;
  chaveAcesso: string;
  tls: MaterialTlsNfce65;
  timeoutMs?: number;
}): Promise<ConsultaReconciliacaoNfce65> {
  const resultado = await enviar({
    url: input.url,
    ambiente: input.ambiente,
    servico: "consultaProtocolo",
    envelope: montarSoapConsultaProtocolo({ tpAmb: tpAmbDe(input.ambiente), chNFe: input.chaveAcesso }),
    tls: input.tls,
    timeoutMs: input.timeoutMs ?? 8000,
  });
  if (resultado.incerto || !resultado.retorno) {
    return { consultaConcluida: false, cStat: null, protocolo: null, situacao: "ainda_incerta" };
  }
  return consultaReconciliacaoDeRetorno(resultado.retorno);
}

export async function statusServicoNfce65Soap(input: {
  url: string;
  ambiente: AmbienteNfce65;
  tls: MaterialTlsNfce65;
  timeoutMs?: number;
}): Promise<ResultadoComunicacaoNfce65> {
  return enviar({
    url: input.url,
    ambiente: input.ambiente,
    servico: "statusServico",
    envelope: montarSoapStatusServico({ tpAmb: tpAmbDe(input.ambiente), cUF: "23" }),
    tls: input.tls,
    timeoutMs: input.timeoutMs ?? 8000,
  });
}

export function recusarReenvioIncertoNfce65(estado: "reconciliacao", consulta: ConsultaReconciliacaoNfce65 | null): void {
  exigirConsultaAntesDeRetransmitir(estado, consulta);
}
