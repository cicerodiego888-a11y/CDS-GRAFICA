import Link from "next/link";
import { and, count, desc, eq, gte, inArray, lt, lte, ne, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { clientes, contasPagar, contasReceber, movimentosCaixa, orcamentos, ordensProducao, pedidoItens, pedidos, usuarios } from "@/db/schema";
import { exigirSessao } from "@/lib/auth";
import { Badge, Card, PageHeader, Stat, input } from "@/components/ui";
import { fmtMoeda, fmtData, hojeISO, STATUS_PEDIDO, addDiasISO } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const s = await exigirSessao();
  const sp = await searchParams;
  const eid = s.empresa.id;
  const hoje = hojeISO();
  const de = sp.de ?? addDiasISO(-30);
  const ate = sp.ate ?? hoje;
  const deD = new Date(de + "T00:00:00");
  const ateD = new Date(ate + "T23:59:59");
  const inicioMes = hoje.slice(0, 8) + "01";

  const n = (v: unknown) => Number(v ?? 0);

  const [
    [fatHoje], [fatMes], [fatPeriodo],
    statusPedidos,
    [orcAguardando], [orcAprovados],
    [atrasados],
    [aReceber], [recebidoPeriodo], [despesasPeriodo],
    topItens, topClientes, porEtapa, porUsuario, ultimosPedidos,
  ] = await Promise.all([
    db.select({ v: sum(movimentosCaixa.valor) }).from(movimentosCaixa).where(and(eq(movimentosCaixa.empresaId, eid), eq(movimentosCaixa.tipo, "entrada"), gte(movimentosCaixa.criadoEm, new Date(hoje + "T00:00:00")))),
    db.select({ v: sum(movimentosCaixa.valor) }).from(movimentosCaixa).where(and(eq(movimentosCaixa.empresaId, eid), eq(movimentosCaixa.tipo, "entrada"), gte(movimentosCaixa.criadoEm, new Date(inicioMes + "T00:00:00")))),
    db.select({ v: sum(pedidos.total), c: count() }).from(pedidos).where(and(eq(pedidos.empresaId, eid), ne(pedidos.status, "cancelado"), gte(pedidos.criadoEm, deD), lte(pedidos.criadoEm, ateD))),
    db.select({ status: pedidos.status, c: count() }).from(pedidos).where(eq(pedidos.empresaId, eid)).groupBy(pedidos.status),
    db.select({ c: count() }).from(orcamentos).where(and(eq(orcamentos.empresaId, eid), inArray(orcamentos.status, ["enviado", "aguardando_aprovacao"]))),
    db.select({ c: count() }).from(orcamentos).where(and(eq(orcamentos.empresaId, eid), inArray(orcamentos.status, ["aprovado", "convertido"]), gte(orcamentos.criadoEm, deD))),
    db.select({ c: count() }).from(pedidos).where(and(eq(pedidos.empresaId, eid), lt(pedidos.prazoEntrega, hoje), inArray(pedidos.status, ["aberto", "aguardando_pagamento", "aguardando_material", "aguardando_arte", "liberado_producao", "em_producao", "em_acabamento", "em_conferencia"]))),
    db.select({ v: sql<number>`coalesce(sum(${contasReceber.valor} - ${contasReceber.valorRecebido}),0)` }).from(contasReceber).where(and(eq(contasReceber.empresaId, eid), inArray(contasReceber.status, ["aberto", "parcial"]))),
    db.select({ v: sum(movimentosCaixa.valor) }).from(movimentosCaixa).where(and(eq(movimentosCaixa.empresaId, eid), eq(movimentosCaixa.tipo, "entrada"), gte(movimentosCaixa.criadoEm, deD), lte(movimentosCaixa.criadoEm, ateD))),
    db.select({ v: sum(contasPagar.valorPago) }).from(contasPagar).where(and(eq(contasPagar.empresaId, eid), gte(contasPagar.criadoEm, deD), lte(contasPagar.criadoEm, ateD))),
    db.select({ descricao: pedidoItens.descricao, q: sum(pedidoItens.quantidade), v: sum(pedidoItens.total) }).from(pedidoItens).innerJoin(pedidos, eq(pedidoItens.pedidoId, pedidos.id)).where(and(eq(pedidos.empresaId, eid), ne(pedidos.status, "cancelado"), gte(pedidos.criadoEm, deD))).groupBy(pedidoItens.descricao).orderBy(desc(sum(pedidoItens.total))).limit(5),
    db.select({ nome: clientes.nome, id: clientes.id, v: sum(pedidos.total), c: count() }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(and(eq(pedidos.empresaId, eid), ne(pedidos.status, "cancelado"), gte(pedidos.criadoEm, deD))).groupBy(clientes.id, clientes.nome).orderBy(desc(sum(pedidos.total))).limit(5),
    db.select({ etapa: ordensProducao.etapaAtual, c: count() }).from(ordensProducao).where(and(eq(ordensProducao.empresaId, eid), inArray(ordensProducao.status, ["fila", "em_andamento", "pausada"]))).groupBy(ordensProducao.etapaAtual),
    db.select({ nome: usuarios.nome, c: count(), v: sum(pedidos.total) }).from(pedidos).innerJoin(usuarios, eq(pedidos.usuarioId, usuarios.id)).where(and(eq(pedidos.empresaId, eid), ne(pedidos.status, "cancelado"), gte(pedidos.criadoEm, deD))).groupBy(usuarios.nome).orderBy(desc(sum(pedidos.total))),
    db.select({ p: pedidos, cliente: clientes.nome }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(eq(pedidos.empresaId, eid)).orderBy(desc(pedidos.criadoEm)).limit(8),
  ]);

  const st = Object.fromEntries(statusPedidos.map((r) => [r.status, Number(r.c)]));
  const emProducao = (st.em_producao ?? 0) + (st.em_acabamento ?? 0) + (st.em_conferencia ?? 0);
  const totalPedidosPeriodo = n(fatPeriodo?.c);
  const ticket = totalPedidosPeriodo ? n(fatPeriodo?.v) / totalPedidosPeriodo : 0;

  return (
    <>
      <PageHeader
        titulo="Painel principal"
        subtitulo={`Visão geral de ${s.empresa.nomeFantasia ?? s.empresa.razaoSocial}`}
        acoes={
          <form className="flex items-center gap-2">
            <input type="date" name="de" defaultValue={de} className={input} />
            <span className="text-slate-400">até</span>
            <input type="date" name="ate" defaultValue={ate} className={input} />
            <button className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white">Filtrar</button>
          </form>
        }
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6">
        <Stat rotulo="Recebido hoje" valor={fmtMoeda(n(fatHoje?.v))} cor="text-emerald-600" />
        <Stat rotulo="Recebido no mês" valor={fmtMoeda(n(fatMes?.v))} cor="text-emerald-600" />
        <Stat rotulo="Vendas no período" valor={fmtMoeda(n(fatPeriodo?.v))} detalhe={`${totalPedidosPeriodo} pedidos`} />
        <Stat rotulo="Ticket médio" valor={fmtMoeda(ticket)} />
        <Stat rotulo="A receber" valor={fmtMoeda(n(aReceber?.v))} cor="text-amber-600" href="/financeiro" />
        <Stat rotulo="Despesas pagas" valor={fmtMoeda(n(despesasPeriodo?.v))} cor="text-red-600" detalhe={`Recebido: ${fmtMoeda(n(recebidoPeriodo?.v))}`} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
        <Stat rotulo="Orç. aguardando" valor={n(orcAguardando?.c)} href="/orcamentos?status=aguardando_aprovacao" cor="text-amber-600" />
        <Stat rotulo="Orç. aprovados" valor={n(orcAprovados?.c)} href="/orcamentos?status=aprovado" cor="text-emerald-600" />
        <Stat rotulo="Aguard. pagamento" valor={st.aguardando_pagamento ?? 0} href="/pedidos?status=aguardando_pagamento" />
        <Stat rotulo="Aguard. produção" valor={(st.liberado_producao ?? 0) + (st.aguardando_material ?? 0) + (st.aguardando_arte ?? 0)} href="/pedidos?status=liberado_producao" />
        <Stat rotulo="Em produção" valor={emProducao} href="/producao" cor="text-blue-600" />
        <Stat rotulo="Finalizados" valor={(st.pronto ?? 0) + (st.concluido ?? 0)} href="/pedidos?status=pronto" cor="text-emerald-600" />
        <Stat rotulo="Atrasados" valor={n(atrasados?.c)} href="/pedidos?atrasados=1" cor="text-red-600" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card titulo="Últimos pedidos" className="lg:col-span-2">
          <div className="divide-y divide-slate-100">
            {ultimosPedidos.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nenhum pedido registrado.</p>}
            {ultimosPedidos.map(({ p, cliente }) => (
              <Link key={p.id} href={`/pedidos/${p.id}`} className="flex items-center justify-between py-2.5 hover:bg-slate-50">
                <div>
                  <p className="text-sm font-semibold">#{p.numero} — {cliente}</p>
                  <p className="text-xs text-slate-500">Prazo {fmtData(p.prazoEntrega)} • {fmtMoeda(p.total)}</p>
                </div>
                <Badge cor={STATUS_PEDIDO[p.status]?.cor}>{STATUS_PEDIDO[p.status]?.nome ?? p.status}</Badge>
              </Link>
            ))}
          </div>
        </Card>
        <Card titulo="Produção por etapa">
          {porEtapa.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nenhuma ordem em andamento.</p>}
          <ul className="space-y-2">
            {porEtapa.map((e) => (
              <li key={e.etapa} className="flex items-center justify-between text-sm">
                <span>{e.etapa}</span>
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">{Number(e.c)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card titulo="Itens mais vendidos">
          <ul className="space-y-2">
            {topItens.length === 0 && <li className="text-sm text-slate-400">Sem dados no período.</li>}
            {topItens.map((t) => (
              <li key={t.descricao} className="flex items-center justify-between text-sm">
                <span className="truncate pr-2">{t.descricao}</span>
                <span className="font-medium">{fmtMoeda(n(t.v))}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card titulo="Clientes que mais compram">
          <ul className="space-y-2">
            {topClientes.length === 0 && <li className="text-sm text-slate-400">Sem dados no período.</li>}
            {topClientes.map((t) => (
              <li key={t.id} className="flex items-center justify-between text-sm">
                <Link href={`/clientes/${t.id}`} className="truncate pr-2 hover:underline">{t.nome}</Link>
                <span className="font-medium">{fmtMoeda(n(t.v))} <span className="text-xs text-slate-400">({Number(t.c)})</span></span>
              </li>
            ))}
          </ul>
        </Card>
        <Card titulo="Desempenho por funcionário">
          <ul className="space-y-2">
            {porUsuario.length === 0 && <li className="text-sm text-slate-400">Sem dados no período.</li>}
            {porUsuario.map((t) => (
              <li key={t.nome} className="flex items-center justify-between text-sm">
                <span>{t.nome}</span>
                <span className="font-medium">{fmtMoeda(n(t.v))} <span className="text-xs text-slate-400">({Number(t.c)} ped.)</span></span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
