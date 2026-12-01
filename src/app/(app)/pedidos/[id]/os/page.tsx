import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { arquivos, clientes, empresas, ordensProducao, pedidoItens, pedidos } from "@/db/schema";
import { exigirSessao } from "@/lib/auth";
import { DocumentoImpresso } from "@/components/documento-impresso";
import { fmtData, fmtMoeda, STATUS_PEDIDO } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function OrdemServicoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tipo?: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const { tipo } = await searchParams;
  const [row] = await db.select({ p: pedidos, c: clientes, e: empresas }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).innerJoin(empresas, eq(pedidos.empresaId, empresas.id)).where(and(eq(pedidos.id, Number(id)), eq(pedidos.empresaId, s.empresa.id)));
  if (!row) notFound();
  const [its, [op], arte] = await Promise.all([
    db.select().from(pedidoItens).where(eq(pedidoItens.pedidoId, row.p.id)).orderBy(asc(pedidoItens.id)),
    db.select().from(ordensProducao).where(eq(ordensProducao.pedidoId, row.p.id)),
    db.select().from(arquivos).where(and(eq(arquivos.pedidoId, row.p.id), eq(arquivos.aprovado, true))),
  ]);
  const os = tipo !== "pedido";
  return (
    <DocumentoImpresso
      titulo={os ? "Ordem de serviço" : "Pedido"} ordemServico={os} numero={row.p.numero} empresa={row.e} cliente={row.c} itens={its}
      subtotal={row.p.subtotal} desconto={row.p.desconto} acrescimo={row.p.acrescimo} total={row.p.total} observacoes={row.p.observacoes}
      extras={[["Prazo de entrega", fmtData(row.p.prazoEntrega)], ["Prioridade", row.p.prioridade], ["Status", STATUS_PEDIDO[row.p.status]?.nome ?? row.p.status], ...(op ? [["Ordem de produção", `#${op.numero} — ${op.etapaAtual}`] as [string, string]] : []), ["Arte aprovada", arte.length ? arte.map((a) => `${a.nome} v${a.versao}`).join(", ") : "PENDENTE"], ...(!os ? [["Pago / Saldo", `${fmtMoeda(row.p.totalPago)} / ${fmtMoeda(row.p.total - row.p.totalPago)}`] as [string, string]] : [])]}
      rodape={os ? "Documento interno de produção — confira medidas, quantidades e arte aprovada antes de iniciar." : "Obrigado pela preferência!"}
    />
  );
}
