import Link from "next/link";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientes, itens, orcamentos, pedidos } from "@/db/schema";
import { exigirSessao } from "@/lib/auth";
import { Badge, Card, PageHeader } from "@/components/ui";
import { fmtMoeda, STATUS_ORCAMENTO, STATUS_PEDIDO } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PesquisaPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await exigirSessao();
  const { q = "" } = await searchParams;
  const f = `%${q}%`;
  const numero = Number(q.replace(/\D/g, "")) || -1;
  const [cls, its, orcs, peds] = q ? await Promise.all([
    db.select().from(clientes).where(and(eq(clientes.empresaId, s.empresa.id), or(ilike(clientes.nome, f), ilike(clientes.documento, f), ilike(clientes.telefone, f), ilike(clientes.whatsapp, f), ilike(clientes.email, f)))).limit(20),
    db.select().from(itens).where(and(eq(itens.empresaId, s.empresa.id), or(ilike(itens.nome, f), ilike(itens.codigo, f)))).limit(20),
    db.select({ o: orcamentos, cliente: clientes.nome }).from(orcamentos).innerJoin(clientes, eq(orcamentos.clienteId, clientes.id)).where(and(eq(orcamentos.empresaId, s.empresa.id), or(eq(orcamentos.numero, numero), ilike(clientes.nome, f)))).orderBy(desc(orcamentos.numero)).limit(20),
    db.select({ p: pedidos, cliente: clientes.nome }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(and(eq(pedidos.empresaId, s.empresa.id), or(eq(pedidos.numero, numero), ilike(clientes.nome, f), sql`${pedidos.observacoes} ilike ${f}`))).orderBy(desc(pedidos.numero)).limit(20),
  ]) : [[], [], [], []];
  return (
    <>
      <PageHeader titulo={`Pesquisa: “${q}”`} subtitulo="Busca rápida em clientes, itens, orçamentos e pedidos" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card titulo={`Clientes (${cls.length})`}><ul className="space-y-1 text-sm">{cls.map((c) => <li key={c.id}><Link href={`/clientes/${c.id}`} className="text-indigo-600 hover:underline">{c.nome}</Link> <span className="text-xs text-slate-400">{c.documento}</span></li>)}</ul></Card>
        <Card titulo={`Itens (${its.length})`}><ul className="space-y-1 text-sm">{its.map((i) => <li key={i.id}><Link href={`/itens/${i.id}`} className="text-indigo-600 hover:underline">{i.nome}</Link> <span className="text-xs text-slate-400">{i.codigo} • {fmtMoeda(i.precoVenda)}</span></li>)}</ul></Card>
        <Card titulo={`Orçamentos (${orcs.length})`}><ul className="space-y-1 text-sm">{orcs.map(({ o, cliente }) => <li key={o.id} className="flex items-center gap-2"><Link href={`/orcamentos/${o.id}`} className="text-indigo-600 hover:underline">#{o.numero}</Link> {cliente} <span className="text-xs text-slate-400">{fmtMoeda(o.total)}</span><Badge cor={STATUS_ORCAMENTO[o.status]?.cor}>{STATUS_ORCAMENTO[o.status]?.nome}</Badge></li>)}</ul></Card>
        <Card titulo={`Pedidos (${peds.length})`}><ul className="space-y-1 text-sm">{peds.map(({ p, cliente }) => <li key={p.id} className="flex items-center gap-2"><Link href={`/pedidos/${p.id}`} className="text-indigo-600 hover:underline">#{p.numero}</Link> {cliente} <span className="text-xs text-slate-400">{fmtMoeda(p.total)}</span><Badge cor={STATUS_PEDIDO[p.status]?.cor}>{STATUS_PEDIDO[p.status]?.nome}</Badge></li>)}</ul></Card>
      </div>
    </>
  );
}
