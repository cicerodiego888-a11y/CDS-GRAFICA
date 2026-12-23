import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  estoqueGerencialMovimentos,
  estoqueMovimentos,
  vendaEventos,
  vendaItens,
  vendas,
} from "@/db/schema";
import type { EvidenciaElegibilidadeFiscal } from "./nfce-elegibilidade-composicao-core.ts";

export type { EvidenciaElegibilidadeFiscal } from "./nfce-elegibilidade-composicao-core.ts";
export { validarElegibilidadeFiscalComposicao } from "./nfce-elegibilidade-composicao-core.ts";

function parcelaDoDetalhe(detalhe: unknown): boolean {
  if (!detalhe || typeof detalhe !== "object") return false;
  const p = (detalhe as { parcelaVenda?: unknown }).parcelaVenda;
  return p != null && typeof p === "object";
}

function centavosParcela(valor: unknown): bigint | null {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) return null;
  const [inteiro, frac = ""] = texto.split(".");
  return BigInt(inteiro) * BigInt(100) + BigInt((frac + "00").slice(0, 2));
}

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

  const itensVenda = await db
    .select({
      itemId: vendaItens.itemId,
      flag: vendaItens.fiscalParaPdvSnapshot,
      detalheCalculoSnapshot: vendaItens.detalheCalculoSnapshot,
    })
    .from(vendaItens)
    .where(eq(vendaItens.vendaId, params.vendaId));
  const parcelasPersistidas = itensVenda.some((item) => parcelaDoDetalhe(item.detalheCalculoSnapshot));

  // Soma das parcelas de valor de TODOS os itens da venda (o cabeçalho
  // cobre a venda inteira). Itens sem parcelaVenda em venda com parcelas
  // tornam a soma incompleta — a comparação com o cabeçalho falha fechado.
  let somaValorFiscalCent = BigInt(0);
  let somaValorNaoFiscalCent = BigInt(0);
  let parcelasCompletas = parcelasPersistidas;
  if (parcelasPersistidas) {
    for (const item of itensVenda) {
      const detalhe = item.detalheCalculoSnapshot as {
        parcelaVenda?: { valorFiscal?: unknown; valorNaoFiscal?: unknown } | null;
      } | null;
      const parcela = detalhe?.parcelaVenda;
      if (!parcela || typeof parcela !== "object") {
        parcelasCompletas = false;
        continue;
      }
      const vf = centavosParcela(parcela.valorFiscal);
      const vnf = centavosParcela(parcela.valorNaoFiscal);
      if (vf == null || vnf == null) {
        parcelasCompletas = false;
        continue;
      }
      somaValorFiscalCent += vf;
      somaValorNaoFiscalCent += vnf;
    }
  }
  const formatarSoma = (centavos: bigint) => `${centavos / BigInt(100)}.${(centavos % BigInt(100)).toString().padStart(2, "0")}`;

  // Itens que compõem o documento fiscal: flag histórica ou parcela fiscal > 0.
  const idsComParcelaFiscal = new Set<number>();
  for (const item of itensVenda) {
    const detalhe = item.detalheCalculoSnapshot as {
      parcelaVenda?: { quantidadeFiscal?: unknown };
    } | null;
    const qf = detalhe?.parcelaVenda?.quantidadeFiscal;
    if (qf != null && Number(qf) > 0) idsComParcelaFiscal.add(item.itemId);
  }
  const idsItensFiscais = [...new Set(
    itensVenda
      .filter((item) => item.flag === true || idsComParcelaFiscal.has(item.itemId))
      .map((item) => item.itemId),
  )];

  const gerenciais = idsItensFiscais.length === 0 ? [] : await db
    .select({
      itemId: estoqueGerencialMovimentos.itemId,
      quantidade: sql<string>`sum(${estoqueGerencialMovimentos.quantidade})::text`,
    })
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
    .groupBy(estoqueGerencialMovimentos.itemId);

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
  const consumoGerencialPorItem: Record<number, string> = {};
  for (const movimento of gerenciais) {
    if (movimento.itemId != null) {
      consumoGerencialPorItem[movimento.itemId] = movimento.quantidade;
    }
  }

  // Cabeçalho das parcelas gravado no evento de finalização (jsonb).
  const [evento] = await db
    .select({ payload: vendaEventos.payload })
    .from(vendaEventos)
    .where(and(
      eq(vendaEventos.empresaId, params.empresaId),
      eq(vendaEventos.vendaId, params.vendaId),
      eq(vendaEventos.tipo, "finalizacao_comercial"),
    ))
    .orderBy(sql`${vendaEventos.criadoEm} DESC`)
    .limit(1);
  const parcelas = (evento?.payload as { parcelas?: { valorFiscal?: unknown; valorNaoFiscal?: unknown } } | null)
    ?.parcelas;

  return {
    f12AtivoSnapshot: venda.f12AtivoSnapshot,
    emitirFiscal: venda.emitirFiscal,
    fiscalStatus: venda.fiscalStatus,
    consumoGerencialPorItem,
    quantidadeFiscalPorItem,
    valorFiscalCabecalho: typeof parcelas?.valorFiscal === "string" ? parcelas.valorFiscal : null,
    valorNaoFiscalCabecalho: typeof parcelas?.valorNaoFiscal === "string" ? parcelas.valorNaoFiscal : null,
    parcelasPersistidas,
    somaValorFiscalItens: parcelasCompletas ? formatarSoma(somaValorFiscalCent) : null,
    somaValorNaoFiscalItens: parcelasCompletas ? formatarSoma(somaValorNaoFiscalCent) : null,
  };
}
