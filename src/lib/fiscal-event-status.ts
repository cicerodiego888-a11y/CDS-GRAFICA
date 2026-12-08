type ResultadoTransmissaoFiscal = {
  sucesso: boolean;
  status: "autorizada" | "rejeitada" | "erro";
  mensagem: string;
};

export function classificarResultadoTransmissao(
  ambiente: string,
  resultado: ResultadoTransmissaoFiscal,
) {
  if (ambiente === "producao") {
    return {
      documentoStatus: "erro" as const,
      eventoStatus: "ADAPTER_INDISPONIVEL",
      acaoAuditoria: "adapter_indisponivel",
      motivo: resultado.mensagem,
    };
  }

  return {
    documentoStatus: "simulada" as const,
    eventoStatus: "SIMULADO",
    acaoAuditoria: "simulada",
    motivo: resultado.sucesso ? null : `Resultado de simulação: ${resultado.mensagem}`,
  };
}

export function ehDocumentoFiscalSimulado(documento: { ambiente: string; status: string }) {
  return documento.status === "simulada"
    || (documento.ambiente === "homologacao"
      && ["assinada", "transmitida", "autorizada", "rejeitada"].includes(documento.status));
}
