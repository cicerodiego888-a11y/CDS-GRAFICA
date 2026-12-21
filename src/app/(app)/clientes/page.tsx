import Link from "next/link";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientes, contasReceber } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtMoeda, hojeISO } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ q?: string; msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { q, msg, erro } = await searchParams;
  const filtro = q ? `%${q}%` : null;

  const abertos = db
    .select({
      clienteId: contasReceber.clienteId,
      emAberto: sql<number>`coalesce(sum(${contasReceber.valor} - ${contasReceber.valorRecebido}), 0)`.as("em_aberto"),
      vencido: sql<number>`coalesce(sum(case when ${contasReceber.vencimento} < ${hojeISO()} then ${contasReceber.valor} - ${contasReceber.valorRecebido} else 0 end), 0)`.as("vencido"),
    })
    .from(contasReceber)
    .where(and(eq(contasReceber.empresaId, s.empresa.id), inArray(contasReceber.status, ["aberto", "parcial"])))
    .groupBy(contasReceber.clienteId)
    .as("abertos");

  const lista = await db
    .select({
      c: clientes,
      emAberto: sql<number>`coalesce(${abertos.emAberto}, 0)`,
      vencido: sql<number>`coalesce(${abertos.vencido}, 0)`,
    })
    .from(clientes)
    .leftJoin(abertos, eq(abertos.clienteId, clientes.id))
    .where(and(eq(clientes.empresaId, s.empresa.id), filtro ? or(ilike(clientes.nome, filtro), ilike(clientes.documento, filtro), ilike(clientes.telefone, filtro), ilike(clientes.whatsapp, filtro), ilike(clientes.nomeFantasia, filtro)) : undefined))
    .orderBy(desc(clientes.criadoEm))
    .limit(200);

  return (
    <>
      <PageHeader
        titulo="Clientes"
        subtitulo="Pessoas físicas e jurídicas, histórico comercial e financeiro"
        acoes={temPermissao(s, "clientes.criar") && <Link href="/clientes/novo" className={btn.primary}>+ Novo cliente</Link>}
      />
      <Flash msg={msg} erro={erro} />
      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, documento ou telefone" className={`${input} max-w-md`} />
        <button className={btn.secondary}>Pesquisar</button>
      </form>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Tabela cabecalho={["Nome", "Documento", "Contato", "Cidade", "Em aberto", "Situação", ""]} vazio={lista.length === 0}>
          {lista.map(({ c, emAberto, vencido }) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className="px-4 py-2.5">
                <Link href={`/clientes/${c.id}`} className="font-medium text-slate-900 hover:text-indigo-600">{c.nome}</Link>
                {c.nomeFantasia && <p className="text-xs text-slate-500">{c.nomeFantasia}</p>}
              </td>
              <td className="px-4 py-2.5 text-slate-600">{c.documento ?? "—"} <span className="text-xs text-slate-400">({c.tipoPessoa})</span></td>
              <td className="px-4 py-2.5 text-slate-600">{c.whatsapp ?? c.telefone ?? c.email ?? "—"}</td>
              <td className="px-4 py-2.5 text-slate-600">{c.cidade ? `${c.cidade}/${c.uf ?? ""}` : "—"}</td>
              <td className="px-4 py-2.5">{fmtMoeda(Number(emAberto))}</td>
              <td className="px-4 py-2.5">
                <div className="flex flex-wrap gap-1">
                  {!c.ativo && <Badge cor="bg-slate-200 text-slate-600">Inativo</Badge>}
                  {c.bloqueado && <Badge cor="bg-red-100 text-red-700">Bloqueado</Badge>}
                  {Number(vencido) > 0 && <Badge cor="bg-red-100 text-red-700">Inadimplente</Badge>}
                  {c.ativo && !c.bloqueado && Number(vencido) === 0 && <Badge cor="bg-emerald-100 text-emerald-700">Ativo</Badge>}
                  {c.origem === "cds_sistemas" && <Badge cor="bg-indigo-100 text-indigo-700">CDS Sistemas</Badge>}
                </div>
              </td>
              <td className="px-4 py-2.5 text-right">
                <Link href={`/orcamentos/novo?clienteId=${c.id}`} className={btn.small}>Orçamento</Link>
              </td>
            </tr>
          ))}
        </Tabela>
      </div>
    </>
  );
}
