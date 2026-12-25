/**
 * Depois da quitação comercial, tenta transmitir só a parte fiscal.
 * A venda já confirmada não é desfeita se a transmissão for recusada.
 */

import { and, eq } from "drizzle-orm";
import { db, pool } from "@/db";
import { vendaEventos, vendas } from "@/db/schema";
import { classificarComposicaoVendaNfce65, comporPedidoXmlDaVendaNfce65 } from "@/lib/nfce65/composicao-venda";
import { ErroNfce65 } from "@/lib/nfce65/erros";
import { GATE_HOMOLOGACAO_NFCE65_ETAPA_A, exigirAutorizacaoComunicacaoExternaNfce65 } from "@/lib/nfce65/gate-homologacao";
import { consultarMapaPagamentosPersistidoNfce65 } from "@/lib/nfce65/mapa-pagamentos-aprovacao";
import { emitirNfce65Oficial } from "@/lib/nfce65/motor";
import { gerarXmlNfce65 } from "@/lib/nfce65/xml";

export type ResultadoTransmissaoFiscalPdv = {
  tentou: boolean;
  transmitido: boolean;
  pendencia: string | null;
};

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  return url;
}

export async function transmitirParteFiscalAposPagamentoPdv(input: {
  empresaId: number;
  vendaId: number;
  operadorId: number;
  fiscalStatus: string;
}): Promise<ResultadoTransmissaoFiscalPdv> {
  if (input.fiscalStatus !== "pendente") {
    return { tentou: false, transmitido: false, pendencia: null };
  }

  const [venda] = await db
    .select({
      emitirFiscal: vendas.emitirFiscal,
      fiscalStatus: vendas.fiscalStatus,
    })
    .from(vendas)
    .where(and(eq(vendas.id, input.vendaId), eq(vendas.empresaId, input.empresaId)))
    .limit(1);

  if (!venda?.emitirFiscal || venda.fiscalStatus !== "pendente") {
    return { tentou: false, transmitido: false, pendencia: null };
  }

  try {
    const classificada = await classificarComposicaoVendaNfce65({
      databaseUrl: databaseUrl(),
      pool,
      empresaId: input.empresaId,
      vendaId: input.vendaId,
      permitirBancoOficial: true,
    });
    const pagamentosFiscais = classificada.recebimentosClassificados
      .filter((item) => Number(item.valorFiscal) > 0)
      .map((item) => ({ formaPagamento: item.formaPagamento, valor: item.valorFiscal }));
    const somaFiscal = pagamentosFiscais.reduce((acc, item) => acc + Math.round(Number(item.valor) * 100), 0);
    if (somaFiscal !== Math.round(Number(classificada.totalFiscal) * 100)) {
      throw new ErroNfce65(
        "COMPOSICAO_FISCAL_RECUSADA",
        "As duas partes do pagamento ainda não cobrem o valor fiscal.",
      );
    }

    const composicao = await comporPedidoXmlDaVendaNfce65({
      databaseUrl: databaseUrl(),
      pool,
      empresaId: input.empresaId,
      vendaId: input.vendaId,
      mapaPagamentos: await consultarMapaPagamentosPersistidoNfce65(pool, input.empresaId),
      permitirBancoOficial: true,
    });
    gerarXmlNfce65(composicao.pedido, {
      empresaId: input.empresaId,
      ambiente: "homologacao",
      serie: "1",
      numero: input.vendaId,
      vendaId: input.vendaId,
      documentoId: input.vendaId,
      reservadoEm: new Date().toISOString(),
    });
    exigirAutorizacaoComunicacaoExternaNfce65(GATE_HOMOLOGACAO_NFCE65_ETAPA_A);
    emitirNfce65Oficial(composicao.pedido);
    return { tentou: true, transmitido: true, pendencia: null };
  } catch (error) {
    const pendencia = error instanceof ErroNfce65
      ? error.message
      : "A transmissão da parte fiscal não foi concluída. A venda comercial permanece confirmada.";
    await db.insert(vendaEventos).values({
      empresaId: input.empresaId,
      vendaId: input.vendaId,
      usuarioId: input.operadorId,
      tipo: "transmissao_fiscal_pendente",
      descricao: "Parte fiscal não transmitida após a quitação comercial",
      payload: {
        codigo: error instanceof ErroNfce65 ? error.codigo : "TRANSMISSAO_FISCAL_PENDENTE",
        pendencia,
      },
    });
    return { tentou: true, transmitido: false, pendencia };
  }
}
