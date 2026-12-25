/**
 * CG-NFCE65-OFICIAL Etapa F — fachada do motor oficial.
 * O fluxo integrado de teste vive em fluxo-teste.ts. Esta fachada não transmite à SVRS.
 */

import {
  ETAPA_NFCE65_ATUAL,
  MODELO_NFCE65,
  NATUREZA_MOTOR_NFCE65_OFICIAL,
  type PedidoEmissaoNfce65,
} from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { GATE_HOMOLOGACAO_NFCE65_ETAPA_A } from "./gate-homologacao.ts";
import { montarChaveIdempotenciaNfce65 } from "./idempotencia.ts";
import { validarPreEmissaoNfce65 } from "./pre-emissao.ts";

export function recusarUsoDaSimulacaoNoMotorOficial(origem: string): never {
  throw new ErroNfce65(
    "SIMULACAO_NAO_E_MOTOR_OFICIAL",
    `O motor oficial não aceita artefato de simulação (${origem}).`,
  );
}

export function prepararEmissaoOficialNfce65(pedido: PedidoEmissaoNfce65) {
  const pre = validarPreEmissaoNfce65(pedido);
  return {
    natureza: NATUREZA_MOTOR_NFCE65_OFICIAL,
    modelo: MODELO_NFCE65,
    etapa: ETAPA_NFCE65_ATUAL,
    chaveIdempotencia: montarChaveIdempotenciaNfce65({
      empresaId: pedido.empresaId,
      vendaId: pedido.vendaId,
      ambiente: pedido.ambiente,
    }),
    pre,
    gate: GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  };
}

export function emitirNfce65Oficial(_pedido: PedidoEmissaoNfce65): never {
  throw new ErroNfce65(
    "EMISSAO_OFICIAL_NAO_LIBERADA",
    "A Etapa G/G2 compõe a venda só em teste local. A emissão oficial contra SVRS permanece bloqueada.",
  );
}

export const MotorNfce65Oficial = {
  natureza: NATUREZA_MOTOR_NFCE65_OFICIAL,
  modelo: MODELO_NFCE65,
  etapa: ETAPA_NFCE65_ATUAL,
  preparar: prepararEmissaoOficialNfce65,
  emitir: emitirNfce65Oficial,
};
