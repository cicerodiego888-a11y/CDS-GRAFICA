import Link from "next/link";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtMoeda, TIPOS_ITEM } from "@/lib/utils";
import { MODALIDADES } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export default async function ItensPage({ searchParams }: { searchParams: Promise<{ q?: string; msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { q, msg, erro } = await searchParams;
  const f = q ? `%${q}%` : null;
  const lista = await db.select().from(itens)
    .where(and(eq(itens.empresaId, s.empresa.id), f ? or(ilike(itens.nome, f), ilike(itens.codigo, f), ilike(itens.codigoBarras, f), ilike(itens.categoria, f)) : undefined))
    .orderBy(asc(itens.categoria), asc(itens.nome)).limit(300);
  const nomeMod = (m: string) => MODALIDADES.find((x) => x.valor === m)?.nome ?? m;
  return (
    <>
      <PageHeader titulo="Produtos e serviços" subtitulo="Catálogo unificado de itens comerciais com regra de preço própria"
        acoes={temPermissao(s, "catalogo.criar") && <Link href="/itens/novo" className={btn.primary}>+ Novo item</Link>} />
      <Flash msg={msg} erro={erro} />
      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, código ou categoria" className={`${input} max-w-md`} />
        <button className={btn.secondary}>Pesquisar</button>
      </form>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Tabela cabecalho={["Código", "Item", "Tipo", "Revenda", "Unidade", "Modalidade de preço", "Preço base", "Custo", "Fiscal", "Situação"]} vazio={lista.length === 0}>
          {lista.map((i) => (
            <tr key={i.id} className="hover:bg-slate-50">
              <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                {i.codigo}
                {i.codigoBarras && <p className="mt-1 text-[10px] text-slate-400">{i.codigoBarras}</p>}
              </td>
              <td className="px-4 py-2.5"><Link href={`/itens/${i.id}`} className="font-medium hover:text-indigo-600">{i.nome}</Link>{i.categoria && <p className="text-xs text-slate-500">{i.categoria}</p>}</td>
              <td className="px-4 py-2.5 text-xs">{TIPOS_ITEM[i.tipo] ?? i.tipo}</td>
              <td className="px-4 py-2.5 text-xs">{i.produtoRevenda ? "Papelaria" : "—"}</td>
              <td className="px-4 py-2.5 text-xs">{i.unidadeComercial}</td>
              <td className="px-4 py-2.5 text-xs">{nomeMod(i.regraPreco.modalidade)}</td>
              <td className="px-4 py-2.5">{fmtMoeda(i.precoVenda)}</td>
              <td className="px-4 py-2.5 text-slate-500">{fmtMoeda(i.custoEstimado)}</td>
              <td className="px-4 py-2.5"><Badge cor={i.naturezaFiscal === "servico" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"}>{i.naturezaFiscal === "servico" ? "NFS-e" : "NF-e"}</Badge></td>
              <td className="px-4 py-2.5"><Badge cor={i.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>{i.ativo ? "Ativo" : "Inativo"}</Badge></td>
            </tr>
          ))}
        </Tabela>
      </div>
    </>
  );
}
