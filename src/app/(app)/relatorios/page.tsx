import { and, count, desc, eq, gte, inArray, lt, lte, ne, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { apontamentosProducao, clientes, contasPagar, documentosFiscais, itens, movimentosCaixa, orcamentos, ordensProducao, pedidoItens, pedidos, usuarios } from "@/db/schema";
import { exigirSessao } from "@/lib/auth";
import { Card, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { F12CsvRelatorios, F12Secao } from "@/components/f12-contexto";
import { addDiasISO, fmtMoeda, fmtNum, hojeISO } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const s = await exigirSessao();
  const sp = await searchParams;
  const eid = s.empresa.id;
  const de = sp.de ?? addDiasISO(-30);
  const ate = sp.ate ?? hojeISO();
  const deD = new Date(de + "T00:00:00");
  const ateD = new Date(ate + "T23:59:59");
  const n = (v: unknown) => Number(v ?? 0);
  const periodoPed = and(eq(pedidos.empresaId, eid), gte(pedidos.criadoEm, deD), lte(pedidos.criadoEm, ateD));

  const [orcStatus, vendasItem, vendasUsuario, pedidosCliente, [prod], porSetor, retrabalho, [fin], fiscal, margemItem, [atrasados]] = await Promise.all([
    db.select({ status: orcamentos.status, c: count(), v: sum(orcamentos.total) }).from(orcamentos).where(and(eq(orcamentos.empresaId, eid), gte(orcamentos.criadoEm, deD), lte(orcamentos.criadoEm, ateD))).groupBy(orcamentos.status),
    db.select({ nome: itens.nome, q: sum(pedidoItens.quantidade), v: sum(pedidoItens.total), custo: sum(pedidoItens.custoPrevisto) }).from(pedidoItens).innerJoin(pedidos, eq(pedidoItens.pedidoId, pedidos.id)).innerJoin(itens, eq(pedidoItens.itemId, itens.id)).where(and(periodoPed, ne(pedidos.status, "cancelado"))).groupBy(itens.nome).orderBy(desc(sum(pedidoItens.total))).limit(15),
    db.select({ nome: usuarios.nome, c: count(), v: sum(pedidos.total) }).from(pedidos).innerJoin(usuarios, eq(pedidos.usuarioId, usuarios.id)).where(and(periodoPed, ne(pedidos.status, "cancelado"))).groupBy(usuarios.nome).orderBy(desc(sum(pedidos.total))),
    db.select({ nome: clientes.nome, c: count(), v: sum(pedidos.total), pago: sum(pedidos.totalPago) }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(and(periodoPed, ne(pedidos.status, "cancelado"))).groupBy(clientes.nome).orderBy(desc(sum(pedidos.total))).limit(15),
    db.select({ concluidas: sql<number>`count(*) filter (where ${ordensProducao.status} = 'concluida')`, emAndamento: sql<number>`count(*) filter (where ${ordensProducao.status} in ('em_andamento','pausada'))`, fila: sql<number>`count(*) filter (where ${ordensProducao.status} = 'fila')`, tempoMedioMin: sql<number>`coalesce(avg(extract(epoch from (${ordensProducao.concluidaEm} - ${ordensProducao.iniciadaEm}))/60) filter (where ${ordensProducao.status} = 'concluida'),0)` }).from(ordensProducao).where(eq(ordensProducao.empresaId, eid)),
    db.select({ setor: ordensProducao.setor, etapa: ordensProducao.etapaAtual, c: count() }).from(ordensProducao).where(and(eq(ordensProducao.empresaId, eid), inArray(ordensProducao.status, ["fila", "em_andamento", "pausada"]))).groupBy(ordensProducao.setor, ordensProducao.etapaAtual),
    db.select({ tipo: apontamentosProducao.tipo, c: count(), q: sum(apontamentosProducao.quantidade) }).from(apontamentosProducao).innerJoin(ordensProducao, eq(apontamentosProducao.ordemId, ordensProducao.id)).where(and(eq(ordensProducao.empresaId, eid), inArray(apontamentosProducao.tipo, ["perda", "retrabalho", "parada"]), gte(apontamentosProducao.criadoEm, deD))).groupBy(apontamentosProducao.tipo),
    db.select({
      receitas: sql<number>`coalesce((select sum(valor) from movimentos_caixa where empresa_id = ${eid} and tipo = 'entrada' and criado_em between ${deD} and ${ateD}),0)`,
      estornos: sql<number>`coalesce((select sum(valor) from movimentos_caixa where empresa_id = ${eid} and tipo = 'estorno' and criado_em between ${deD} and ${ateD}),0)`,
      despesas: sql<number>`coalesce((select sum(valor) from movimentos_caixa where empresa_id = ${eid} and tipo = 'saida' and criado_em between ${deD} and ${ateD}),0)`,
      aReceber: sql<number>`coalesce((select sum(valor - valor_recebido) from contas_receber where empresa_id = ${eid} and status in ('aberto','parcial')),0)`,
      inadimplencia: sql<number>`coalesce((select sum(valor - valor_recebido) from contas_receber where empresa_id = ${eid} and status in ('aberto','parcial') and vencimento < ${hojeISO()}),0)`,
      aPagar: sql<number>`coalesce((select sum(valor - valor_pago) from contas_pagar where empresa_id = ${eid} and status in ('aberto','parcial')),0)`,
    }).from(sql`(select 1) as x`),
    db.select({ tipo: documentosFiscais.tipo, status: documentosFiscais.status, c: count(), v: sum(documentosFiscais.valorTotal) }).from(documentosFiscais).where(and(eq(documentosFiscais.empresaId, eid), gte(documentosFiscais.criadoEm, deD), lte(documentosFiscais.criadoEm, ateD))).groupBy(documentosFiscais.tipo, documentosFiscais.status),
    db.select({ numero: pedidos.numero, id: pedidos.id, total: pedidos.total, custo: sql<number>`coalesce(sum(${pedidoItens.custoPrevisto}),0)` }).from(pedidos).leftJoin(pedidoItens, eq(pedidoItens.pedidoId, pedidos.id)).where(and(periodoPed, ne(pedidos.status, "cancelado"))).groupBy(pedidos.id).orderBy(desc(pedidos.total)).limit(15),
    db.select({ c: count() }).from(pedidos).where(and(eq(pedidos.empresaId, eid), lt(pedidos.prazoEntrega, hojeISO()), inArray(pedidos.status, ["aberto", "aguardando_pagamento", "aguardando_material", "aguardando_arte", "liberado_producao", "em_producao", "em_acabamento", "em_conferencia"]))),
  ]);
  const orc = Object.fromEntries(orcStatus.map((r) => [r.status, { c: n(r.c), v: n(r.v) }]));
  const emitidos = orcStatus.reduce((a, r) => a + n(r.c), 0);
  const ganhos = (orc.aprovado?.c ?? 0) + (orc.convertido?.c ?? 0);
  const perdidos = (orc.reprovado?.c ?? 0) + (orc.expirado?.c ?? 0) + (orc.cancelado?.c ?? 0);
  const resultado = n(fin.receitas) + n(fin.estornos) - n(fin.despesas);
  void contasPagar; void movimentosCaixa;

  return (
    <>
      <PageHeader titulo="Relatórios e indicadores" subtitulo="Comercial, produção, financeiro e fiscal"
        acoes={
          <>
            <form className="flex items-center gap-2">
              <input type="date" name="de" defaultValue={de} className={input} />
              <input type="date" name="ate" defaultValue={ate} className={input} />
              <button className={btn.secondary}>Aplicar</button>
            </form>
            <F12CsvRelatorios de={de} ate={ate} />
          </>
        }
      />

      <F12Secao contexto="gerencial">
      <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Comercial</h2>
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat rotulo="Orçamentos emitidos" valor={emitidos} />
        <Stat rotulo="Aprovados" valor={ganhos} cor="text-emerald-600" detalhe={fmtMoeda((orc.aprovado?.v ?? 0) + (orc.convertido?.v ?? 0))} />
        <Stat rotulo="Perdidos" valor={perdidos} cor="text-red-600" />
        <Stat rotulo="Taxa de conversão" valor={`${emitidos ? fmtNum((ganhos / emitidos) * 100, 1) : 0}%`} />
        <Stat rotulo="Pedidos atrasados" valor={n(atrasados.c)} cor="text-red-600" href="/pedidos?atrasados=1" />
      </div>
      <div className="mb-8 grid gap-6 lg:grid-cols-3">
        <Card titulo="Vendas por item (margem)"><Tabela cabecalho={["Item", "Qtd", "Venda", "Margem"]} vazio={vendasItem.length === 0}>{vendasItem.map((r) => <tr key={r.nome}><td className="px-3 py-1.5 text-xs">{r.nome}</td><td className="px-3 py-1.5 text-xs">{fmtNum(n(r.q))}</td><td className="px-3 py-1.5 text-xs font-medium">{fmtMoeda(n(r.v))}</td><td className="px-3 py-1.5 text-xs">{n(r.v) ? fmtNum(((n(r.v) - n(r.custo)) / n(r.v)) * 100, 1) : 0}%</td></tr>)}</Tabela></Card>
        <Card titulo="Vendas por funcionário"><Tabela cabecalho={["Funcionário", "Pedidos", "Total"]} vazio={vendasUsuario.length === 0}>{vendasUsuario.map((r) => <tr key={r.nome}><td className="px-3 py-1.5 text-xs">{r.nome}</td><td className="px-3 py-1.5 text-xs">{n(r.c)}</td><td className="px-3 py-1.5 text-xs font-medium">{fmtMoeda(n(r.v))}</td></tr>)}</Tabela></Card>
        <Card titulo="Pedidos por cliente"><Tabela cabecalho={["Cliente", "Ped.", "Total", "Recebido"]} vazio={pedidosCliente.length === 0}>{pedidosCliente.map((r) => <tr key={r.nome}><td className="px-3 py-1.5 text-xs">{r.nome}</td><td className="px-3 py-1.5 text-xs">{n(r.c)}</td><td className="px-3 py-1.5 text-xs font-medium">{fmtMoeda(n(r.v))}</td><td className="px-3 py-1.5 text-xs text-emerald-700">{fmtMoeda(n(r.pago))}</td></tr>)}</Tabela></Card>
      </div>
      </F12Secao>

      <F12Secao contexto="gerencial">
      <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Produção</h2>
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat rotulo="OPs na fila" valor={n(prod.fila)} />
        <Stat rotulo="OPs em andamento" valor={n(prod.emAndamento)} cor="text-blue-600" />
        <Stat rotulo="OPs concluídas" valor={n(prod.concluidas)} cor="text-emerald-600" />
        <Stat rotulo="Tempo médio de produção" valor={`${Math.floor(n(prod.tempoMedioMin) / 60)}h ${Math.round(n(prod.tempoMedioMin) % 60)}min`} />
      </div>
      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <Card titulo="Produção por setor / etapa"><Tabela cabecalho={["Setor", "Etapa", "OPs"]} vazio={porSetor.length === 0}>{porSetor.map((r, i) => <tr key={i}><td className="px-3 py-1.5 text-xs">{r.setor ?? "—"}</td><td className="px-3 py-1.5 text-xs">{r.etapa}</td><td className="px-3 py-1.5 text-xs font-medium">{n(r.c)}</td></tr>)}</Tabela></Card>
        <Card titulo="Retrabalho, perdas e paradas"><Tabela cabecalho={["Tipo", "Ocorrências", "Quantidade"]} vazio={retrabalho.length === 0}>{retrabalho.map((r) => <tr key={r.tipo}><td className="px-3 py-1.5 text-xs">{r.tipo}</td><td className="px-3 py-1.5 text-xs">{n(r.c)}</td><td className="px-3 py-1.5 text-xs">{fmtNum(n(r.q))}</td></tr>)}</Tabela></Card>
      </div>
      </F12Secao>

      <F12Secao contexto="gerencial">
      <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Financeiro</h2>
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-6">
        <Stat rotulo="Receitas (período)" valor={fmtMoeda(n(fin.receitas) + n(fin.estornos))} cor="text-emerald-600" />
        <Stat rotulo="Despesas (período)" valor={fmtMoeda(n(fin.despesas))} cor="text-red-600" />
        <Stat rotulo="Resultado" valor={fmtMoeda(resultado)} cor={resultado >= 0 ? "text-emerald-600" : "text-red-600"} />
        <Stat rotulo="A receber" valor={fmtMoeda(n(fin.aReceber))} />
        <Stat rotulo="Inadimplência" valor={fmtMoeda(n(fin.inadimplencia))} cor="text-red-600" />
        <Stat rotulo="A pagar" valor={fmtMoeda(n(fin.aPagar))} />
      </div>
      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <Card titulo="Rentabilidade por pedido"><Tabela cabecalho={["Pedido", "Venda", "Custo previsto", "Margem"]} vazio={margemItem.length === 0}>{margemItem.map((r) => <tr key={r.id}><td className="px-3 py-1.5 text-xs"><a href={`/pedidos/${r.id}`} className="text-indigo-600">#{r.numero}</a></td><td className="px-3 py-1.5 text-xs">{fmtMoeda(r.total)}</td><td className="px-3 py-1.5 text-xs">{fmtMoeda(n(r.custo))}</td><td className={`px-3 py-1.5 text-xs font-medium ${r.total - n(r.custo) < 0 ? "text-red-600" : "text-emerald-700"}`}>{r.total ? fmtNum(((r.total - n(r.custo)) / r.total) * 100, 1) : 0}%</td></tr>)}</Tabela></Card>
      </div>
      </F12Secao>
      <F12Secao contexto="fiscal">
      <div className="mb-8">
        <Card titulo="Documentos fiscais no período"><Tabela cabecalho={["Tipo", "Status", "Qtd", "Valor"]} vazio={fiscal.length === 0}>{fiscal.map((r, i) => <tr key={i}><td className="px-3 py-1.5 text-xs">{r.tipo === "nfe" ? "NF-e" : "NFS-e"}</td><td className="px-3 py-1.5 text-xs">{r.status}</td><td className="px-3 py-1.5 text-xs">{n(r.c)}</td><td className="px-3 py-1.5 text-xs font-medium">{fmtMoeda(n(r.v))}</td></tr>)}</Tabela></Card>
      </div>
      </F12Secao>
    </>
  );
}
