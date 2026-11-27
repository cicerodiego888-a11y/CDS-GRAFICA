import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, orcamentos, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtData, fmtMoeda, STATUS_ORCAMENTO } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function OrcamentosPage({ searchParams }: { searchParams: Promise<{ status?: string; msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { status, msg, erro } = await searchParams;
  const lista = await db.select({ o: orcamentos, cliente: clientes.nome, vendedor: usuarios.nome })
    .from(orcamentos).innerJoin(clientes, eq(orcamentos.clienteId, clientes.id)).innerJoin(usuarios, eq(orcamentos.usuarioId, usuarios.id))
    .where(and(eq(orcamentos.empresaId, s.empresa.id), status ? eq(orcamentos.status, status) : undefined))
    .orderBy(desc(orcamentos.numero)).limit(200);
  const hoje = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader titulo="Orçamentos" subtitulo="Porta de entrada do processo comercial"
        acoes={temPermissao(s, "orcamentos.criar") && <Link href="/orcamentos/novo" className={btn.primary}>+ Novo orçamento</Link>} />
      <Flash msg={msg} erro={erro} />
      <form className="mb-4 flex gap-2">
        <select name="status" defaultValue={status ?? ""} className={`${input} max-w-xs`}>
          <option value="">Todos os status</option>
          {Object.entries(STATUS_ORCAMENTO).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}
        </select>
        <button className={btn.secondary}>Filtrar</button>
      </form>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Tabela cabecalho={["Nº", "Cliente", "Vendedor", "Data", "Validade", "Total", "Status"]} vazio={lista.length === 0}>
          {lista.map(({ o, cliente, vendedor }) => {
            const expirado = o.validade && o.validade < hoje && ["enviado", "aguardando_aprovacao", "rascunho"].includes(o.status);
            return (
              <tr key={o.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5"><Link href={`/orcamentos/${o.id}`} className="font-semibold text-indigo-600 hover:underline">#{o.numero}</Link></td>
                <td className="px-4 py-2.5">{cliente}</td>
                <td className="px-4 py-2.5 text-slate-600">{vendedor}</td>
                <td className="px-4 py-2.5 text-slate-600">{fmtData(o.criadoEm)}</td>
                <td className={`px-4 py-2.5 ${expirado ? "text-red-600" : "text-slate-600"}`}>{fmtData(o.validade)}</td>
                <td className="px-4 py-2.5 font-medium">{fmtMoeda(o.total)}</td>
                <td className="px-4 py-2.5"><Badge cor={expirado ? STATUS_ORCAMENTO.expirado.cor : STATUS_ORCAMENTO[o.status]?.cor}>{expirado ? "Expirado" : STATUS_ORCAMENTO[o.status]?.nome}</Badge></td>
              </tr>
            );
          })}
        </Tabela>
      </div>
    </>
  );
}
