import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  estoqueGerencialMovimentos,
  estoqueMovimentos,
  vendaItens,
  vendas,
} from "@/db/schema";
import type { EvidenciaElegibilidadeFiscal } from "./nfce-elegibilidade-composicao-core.ts";

export type { EvidenciaElegibilidadeFiscal } from "./nfce-elegibilidade-composicao-core.ts";
export { validarElegibilidadeFiscalComposicao } from "./nfce-elegibilidade-composicao-core.ts";

export async function lerEvidenciaElegibilidadeFiscal(params: {
  empresaId: number;
  vendaId: number;
}): Promise<EvidenciaElegibilidadeFiscal | null> {
  const [venda] = await db
    .select({
      f12AtivoSnapshot: vendas.f12AtivoSnapshot,
      emitirFiscal: vendas.emitirFiscal,
      fiscalStatus: vendas.fiscalStatus,
    })
    .from(vendas)
    .where(and(eq(vendas.id, params.vendaId), eq(vendas.empresaId, params.empresaId)))
    .limit(1);

  if (!venda) return null;

  const prefixoChave = `empresa:${params.empresaId}:pdv-venda:${params.vendaId}:item:%`;
  const referenciaGerencial = `pdv-venda:${params.vendaId}:origem:gerencial`;

  const itensFiscais = await db
    .select({ itemId: vendaItens.itemId })
    .from(vendaItens)
    .where(and(
      eq(vendaItens.vendaId, params.vendaId),
      eq(vendaItens.fiscalParaPdvSnapshot, true),
    ));
  const idsItensFiscais = [...new Set(itensFiscais.map((item) => item.itemId))];

  const gerenciais = idsItensFiscais.length === 0 ? [] : await db
    .select({ id: estoqueGerencialMovimentos.id })
    .from(estoqueGerencialMovimentos)
    .where(
      and(
        eq(estoqueGerencialMovimentos.empresaId, params.empresaId),
        eq(estoqueGerencialMovimentos.tipoMovimento, "saida"),
        inArray(estoqueGerencialMovimentos.itemId, idsItensFiscais),
        or(
          and(
            eq(estoqueGerencialMovimentos.origemTipo, "pdv_venda"),
            eq(estoqueGerencialMovimentos.origemId, params.vendaId),
          ),
          sql`${estoqueGerencialMovimentos.chaveIdempotencia} LIKE ${prefixoChave}`,
          eq(estoqueGerencialMovimentos.referencia, referenciaGerencial),
        ),
      ),
    )
    .limit(1);

  const fiscais = await db
    .select({
      itemId: estoqueMovimentos.itemId,
      quantidade: sql<string>`sum(${estoqueMovimentos.quantidade})::text`,
    })
    .from(estoqueMovimentos)
    .where(
      and(
        eq(estoqueMovimentos.empresaId, params.empresaId),
        eq(estoqueMovimentos.vendaId, params.vendaId),
        eq(estoqueMovimentos.contexto, "fiscal"),
        eq(estoqueMovimentos.tipoEstoque, "produto_acabado"),
        eq(estoqueMovimentos.tipoMovimento, "saida"),
      ),
    )
    .groupBy(estoqueMovimentos.itemId);

  const quantidadeFiscalPorItem: Record<number, string> = {};
  for (const movimento of fiscais) {
    if (movimento.itemId != null) {
      quantidadeFiscalPorItem[movimento.itemId] = movimento.quantidade;
    }
  }

  return {
    f12AtivoSnapshot: venda.f12AtivoSnapshot,
    emitirFiscal: venda.emitirFiscal,
    fiscalStatus: venda.fiscalStatus,
    consumoGerencial: gerenciais.length > 0,
    quantidadeFiscalPorItem,
  };
}
