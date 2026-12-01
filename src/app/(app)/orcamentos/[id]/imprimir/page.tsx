import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, empresas, orcamentoItens, orcamentos } from "@/db/schema";
import { exigirSessao } from "@/lib/auth";
import { DocumentoImpresso } from "@/components/documento-impresso";
import { fmtData } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ImprimirOrcamentoPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const [row] = await db.select({ o: orcamentos, c: clientes, e: empresas }).from(orcamentos)
    .innerJoin(clientes, eq(orcamentos.clienteId, clientes.id)).innerJoin(empresas, eq(orcamentos.empresaId, empresas.id))
    .where(and(eq(orcamentos.id, Number(id)), eq(orcamentos.empresaId, s.empresa.id)));
  if (!row) notFound();
  const its = await db.select().from(orcamentoItens).where(eq(orcamentoItens.orcamentoId, row.o.id)).orderBy(asc(orcamentoItens.id));
  return (
    <DocumentoImpresso titulo="Orçamento" numero={row.o.numero} empresa={row.e} cliente={row.c} itens={its}
      subtotal={row.o.subtotal} desconto={row.o.desconto} acrescimo={row.o.acrescimo} total={row.o.total} observacoes={row.o.observacoes}
      extras={[["Validade", fmtData(row.o.validade)], ["Prazo estimado", `${row.o.prazoEstimadoDias} dias úteis`]]}
      rodape="Este orçamento não constitui venda confirmada. Valores sujeitos à aprovação e disponibilidade de materiais." />
  );
}
