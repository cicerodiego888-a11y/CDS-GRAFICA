/**
 * CG-NFCE65-OFICIAL Etapa A — pré-condições de emissão.
 * Sem mapa de pagamentos aprovado e sem classificação completa, a emissão não abre.
 */

import type {
  CrtNfce65,
  ItemClassificacaoNfce65,
  MapaPagamentoFiscalNfce65,
  PagamentoEmissaoNfce65,
  PedidoEmissaoNfce65,
} from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { avaliarRegraIbsCbsVigente, exigirIbsCbsConformeVigencia } from "./ibs-cbs.ts";
import { origemMercadoriaValidaNfce65 } from "./origem.ts";

function texto(valor: string | null | undefined): string {
  return (valor ?? "").trim();
}

export function exigirMapaPagamentosAprovado(
  mapa: MapaPagamentoFiscalNfce65 | null,
  pagamentos: readonly PagamentoEmissaoNfce65[],
): MapaPagamentoFiscalNfce65 {
  if (!mapa) {
    throw new ErroNfce65(
      "MAPA_PAGAMENTO_AUSENTE",
      "Emissão oficial bloqueada: mapa fiscal de pagamentos ainda não foi aprovado.",
    );
  }
  if (mapa.aprovado !== true || !texto(mapa.fonteAprovacao) || !texto(mapa.aprovadoEm)) {
    throw new ErroNfce65(
      "MAPA_PAGAMENTO_NAO_APROVADO",
      "Emissão oficial bloqueada: o mapa de pagamentos não possui aprovação formal.",
    );
  }
  if (pagamentos.length === 0) {
    throw new ErroNfce65("FORMA_PAGAMENTO_SEM_CODIGO", "Emissão oficial exige ao menos um pagamento histórico.");
  }
  for (const pagamento of pagamentos) {
    const codigo = mapa.codigos[pagamento.formaPagamento];
    if (!codigo || !/^\d{2}$/.test(codigo)) {
      throw new ErroNfce65(
        "FORMA_PAGAMENTO_SEM_CODIGO",
        `Forma "${pagamento.formaPagamento}" não possui código fiscal aprovado.`,
      );
    }
  }
  return mapa;
}

export function exigirClassificacaoFiscalCompleta(
  crt: CrtNfce65 | null,
  itens: readonly ItemClassificacaoNfce65[],
): void {
  if (crt !== "1" && crt !== "2" && crt !== "3" && crt !== "4") {
    throw new ErroNfce65(
      "CLASSIFICACAO_FISCAL_INCOMPLETA",
      "CRT ausente. A emissão não infere o código a partir do regime cadastrado.",
    );
  }
  if (itens.length === 0) {
    throw new ErroNfce65("CLASSIFICACAO_FISCAL_INCOMPLETA", "Composição fiscal sem itens.");
  }
  for (const item of itens) {
    if (item.naturezaFiscal !== "mercadoria") {
      throw new ErroNfce65(
        "CLASSIFICACAO_FISCAL_INCOMPLETA",
        `Item ${item.vendaItemId}: NFC-e oficial aceita somente mercadoria.`,
      );
    }
    const faltas: string[] = [];
    if (!/^\d{8}$/.test(texto(item.ncm))) faltas.push("NCM");
    if (!/^\d{4}$/.test(texto(item.cfop))) faltas.push("CFOP");
    if (!origemMercadoriaValidaNfce65(item.origemMercadoria)) faltas.push("origem");
    if (crt === "1" || crt === "2" || crt === "4") {
      if (!/^\d{3}$/.test(texto(item.csosn))) faltas.push("CSOSN");
    } else if (!/^\d{2}$/.test(texto(item.cst))) {
      faltas.push("CST");
    }
    if (faltas.length > 0) {
      throw new ErroNfce65(
        "CLASSIFICACAO_FISCAL_INCOMPLETA",
        `Item ${item.vendaItemId}: classificação incompleta (${faltas.join(", ")}). Nenhum valor será inventado.`,
      );
    }
  }
}

export function validarPreEmissaoNfce65(pedido: PedidoEmissaoNfce65): {
  mapa: MapaPagamentoFiscalNfce65;
  ibsCbs: ReturnType<typeof avaliarRegraIbsCbsVigente>;
} {
  if (pedido.ambiente === "producao") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "Emissão oficial em produção permanece bloqueada.");
  }
  if (pedido.ambiente !== "homologacao") {
    throw new ErroNfce65("AMBIENTE_INVALIDO", "Ambiente oficial inválido.");
  }
  exigirClassificacaoFiscalCompleta(pedido.crt, pedido.itens);
  const mapa = exigirMapaPagamentosAprovado(pedido.mapaPagamentos, pedido.pagamentos);
  const ibsCbs = avaliarRegraIbsCbsVigente({
    dataEmissao: pedido.dataEmissao,
    crt: pedido.crt,
    opcaoRegimeRegularIbsCbs: pedido.opcaoRegimeRegularIbsCbs,
  });
  exigirIbsCbsConformeVigencia(ibsCbs, pedido.itens);
  return { mapa, ibsCbs };
}
