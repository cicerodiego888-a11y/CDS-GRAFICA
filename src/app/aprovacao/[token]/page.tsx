import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, empresas, orcamentoItens, orcamentos } from "@/db/schema";
import { DocumentoImpresso } from "@/components/documento-impresso";
import { fmtData, hojeISO } from "@/lib/utils";
import { input } from "@/components/ui";
import { aprovacaoPublicaAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function AprovacaoPublicaPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { token } = await params;
  const { erro, ok } = await searchParams;
  const [row] = await db.select({ o: orcamentos, c: clientes, e: empresas }).from(orcamentos)
    .innerJoin(clientes, eq(orcamentos.clienteId, clientes.id)).innerJoin(empresas, eq(orcamentos.empresaId, empresas.id))
    .where(eq(orcamentos.tokenAprovacao, token));
  if (!row) notFound();
  const its = await db.select().from(orcamentoItens).where(eq(orcamentoItens.orcamentoId, row.o.id)).orderBy(asc(orcamentoItens.id));
  const o = row.o;
  const expirado = o.validade && o.validade < hojeISO();
  const decidido = ["convertido", "aprovado", "reprovado", "cancelado"].includes(o.status);

  return (
    <div className="min-h-screen bg-slate-100 py-8">
      <div className="mx-auto max-w-3xl space-y-4 px-4">
        <div className="rounded-xl bg-indigo-600 p-4 text-white">
          <p className="text-sm">Olá, {row.c.nome}!</p>
          <p className="text-lg font-bold">{row.e.nomeFantasia ?? row.e.razaoSocial} enviou um orçamento para sua aprovação.</p>
        </div>
        {erro && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}
        {ok && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Sua decisão foi registrada com sucesso. Obrigado!</div>}
        <div className="rounded-xl border border-slate-200 shadow-sm">
          <DocumentoImpresso semBotao titulo="Orçamento" numero={o.numero} empresa={row.e} cliente={row.c} itens={its} subtotal={o.subtotal} desconto={o.desconto} acrescimo={o.acrescimo} total={o.total} observacoes={o.observacoes} extras={[["Validade", fmtData(o.validade)], ["Prazo estimado", `${o.prazoEstimadoDias} dias úteis`]]} />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          {decidido ? (
            <p className="text-center text-sm font-medium text-slate-700">
              {o.status === "convertido" || o.status === "aprovado" ? "✓ Este orçamento já foi aprovado. Seu pedido está em andamento." : o.status === "reprovado" ? "Este orçamento foi recusado." : "Este orçamento foi cancelado."}
            </p>
          ) : expirado ? (
            <p className="text-center text-sm font-medium text-amber-700">Este orçamento expirou em {fmtData(o.validade)}. Entre em contato para uma atualização.</p>
          ) : (
            <form action={aprovacaoPublicaAction} className="space-y-3">
              <input type="hidden" name="token" value={token} />
              <p className="text-sm font-semibold">Registrar decisão</p>
              <input name="nome" required placeholder="Seu nome completo" className={input} />
              <textarea name="observacao" rows={2} placeholder="Observações (opcional)" className={input} />
              <div className="grid grid-cols-2 gap-3">
                <button name="acao" value="aprovar" className="rounded-lg bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700">✓ Aprovar orçamento</button>
                <button name="acao" value="reprovar" className="rounded-lg border border-red-300 px-4 py-3 text-sm font-bold text-red-700 hover:bg-red-50">✗ Recusar</button>
              </div>
              <p className="text-[11px] text-slate-500">Ao aprovar, registramos data, horário, IP e identificação deste orçamento como evidência da sua decisão. Cliques repetidos não geram pedidos duplicados.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
