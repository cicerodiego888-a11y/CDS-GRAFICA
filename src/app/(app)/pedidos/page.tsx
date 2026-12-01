import Link from "next/link";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { clientes, pedidos, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtData, fmtMoeda, hojeISO, STATUS_PEDIDO } from "@/lib/utils";
import { importarPedidoVendaManualAction } from "./actions";

export const dynamic = "force-dynamic";
const ABERTOS = ["aberto", "aguardando_pagamento", "aguardando_material", "aguardando_arte", "liberado_producao", "em_producao", "em_acabamento", "em_conferencia"];

export default async function PedidosPage({ searchParams }: { searchParams: Promise<{ status?: string; atrasados?: string; msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { status, atrasados, msg, erro } = await searchParams;
  const hoje = hojeISO();
  const lista = await db.select({ p: pedidos, cliente: clientes.nome, vendedor: usuarios.nome })
    .from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).innerJoin(usuarios, eq(pedidos.usuarioId, usuarios.id))
    .where(and(eq(pedidos.empresaId, s.empresa.id), status ? eq(pedidos.status, status) : undefined, atrasados ? and(lt(pedidos.prazoEntrega, hoje), inArray(pedidos.status, ABERTOS)) : undefined))
    .orderBy(desc(pedidos.numero)).limit(300);
  return (
    <>
      <PageHeader titulo="Pedidos" subtitulo="Centro da operação comercial"
        acoes={temPermissao(s, "pedidos.criar") && <Link href="/pedidos/novo" className={btn.primary}>+ Pedido direto</Link>} />
      <Flash msg={msg} erro={erro} />
      {temPermissao(s, "pedidos.criar") && (
        <form action={importarPedidoVendaManualAction} className="mb-4 flex max-w-md gap-2">
          <input name="numeroPedido" type="number" min="1" required placeholder="Número do pedido" className={input} />
          <button className={btn.secondary}>Importar venda</button>
        </form>
      )}
      <form className="mb-4 flex gap-2">
        <select name="status" defaultValue={status ?? ""} className={`${input} max-w-xs`}>
          <option value="">Todos os status</option>
          {Object.entries(STATUS_PEDIDO).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="atrasados" value="1" defaultChecked={!!atrasados} /> Somente atrasados</label>
        <button className={btn.secondary}>Filtrar</button>
      </form>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <Tabela cabecalho={["Nº", "Cliente", "Origem", "Prazo", "Total", "Pago", "Saldo", "Arte", "Status"]} vazio={lista.length === 0}>
          {lista.map(({ p, cliente }) => {
            const atrasado = p.prazoEntrega && p.prazoEntrega < hoje && ABERTOS.includes(p.status);
            return (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5"><Link href={`/pedidos/${p.id}`} className="font-semibold text-indigo-600 hover:underline">#{p.numero}</Link>{p.prioridade !== "normal" && <Badge cor={p.prioridade === "urgente" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}>{p.prioridade}</Badge>}</td>
                <td className="px-4 py-2.5">{cliente}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{p.origem}</td>
                <td className={`px-4 py-2.5 ${atrasado ? "font-semibold text-red-600" : ""}`}>{fmtData(p.prazoEntrega)}{atrasado && " ⚠"}</td>
                <td className="px-4 py-2.5 font-medium">{fmtMoeda(p.total)}</td>
                <td className="px-4 py-2.5 text-emerald-700">{fmtMoeda(p.totalPago)}</td>
                <td className="px-4 py-2.5 text-amber-700">{fmtMoeda(p.total - p.totalPago)}</td>
                <td className="px-4 py-2.5 text-xs">{p.arteAprovada ? "✓ aprovada" : "pendente"}</td>
                <td className="px-4 py-2.5"><Badge cor={STATUS_PEDIDO[p.status]?.cor}>{STATUS_PEDIDO[p.status]?.nome}</Badge></td>
              </tr>
            );
          })}
        </Tabela>
      </div>
    </>
  );
}
