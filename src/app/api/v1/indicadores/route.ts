import { and, count, eq, gte, inArray, ne, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { contasReceber, movimentosCaixa, orcamentos, pedidos } from "@/db/schema";
import { autenticarApi } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await autenticarApi(req, "indicadores:ler");
  if ("erro" in a) return a.erro;
  const de = new Date((new URL(req.url).searchParams.get("de") ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)) + "T00:00:00");
  const [[ped], [rec], [orc], [ar]] = await Promise.all([
    db.select({ c: count(), v: sum(pedidos.total) }).from(pedidos).where(and(eq(pedidos.empresaId, a.empresaId), ne(pedidos.status, "cancelado"), gte(pedidos.criadoEm, de))),
    db.select({ v: sum(movimentosCaixa.valor) }).from(movimentosCaixa).where(and(eq(movimentosCaixa.empresaId, a.empresaId), eq(movimentosCaixa.tipo, "entrada"), gte(movimentosCaixa.criadoEm, de))),
    db.select({ c: count() }).from(orcamentos).where(and(eq(orcamentos.empresaId, a.empresaId), inArray(orcamentos.status, ["enviado", "aguardando_aprovacao"]))),
    db.select({ v: sql<number>`coalesce(sum(${contasReceber.valor} - ${contasReceber.valorRecebido}),0)` }).from(contasReceber).where(and(eq(contasReceber.empresaId, a.empresaId), inArray(contasReceber.status, ["aberto", "parcial"]))),
  ]);
  return Response.json({ versao: "v1", origem: "cds_grafica", periodoDesde: de.toISOString().slice(0, 10), vendas: { pedidos: Number(ped.c), valor: Number(ped.v ?? 0) }, recebido: Number(rec.v ?? 0), orcamentosAguardando: Number(orc.c), aReceber: Number(ar.v ?? 0) });
}
