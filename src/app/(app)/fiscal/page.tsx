import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, documentosFiscais, pedidos } from "@/db/schema";
import { exigirSessao } from "@/lib/auth";
import { Badge, Card, Flash, PageHeader, Stat, Tabela, btn } from "@/components/ui";
import { fmtDataHora, fmtMoeda, STATUS_FISCAL } from "@/lib/utils";
import { configFiscal, PROVEDORES_NFSE } from "@/lib/fiscal";
import { ehDocumentoFiscalSimulado } from "@/lib/fiscal-event-status";
import { listarDocumentosFiscaisEmpresa } from "@/lib/fiscal-consultas";

export const dynamic = "force-dynamic";

export default async function FiscalPage({ searchParams }: { searchParams: Promise<{ tipo?: string; msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { tipo, msg, erro } = await searchParams;
  const cfg = configFiscal(s.empresa.config);
  const docs = await listarDocumentosFiscaisEmpresa(s.empresa.id, tipo);
  const documentosReais = docs.filter((x) => !ehDocumentoFiscalSimulado(x.d));
  const cont = (st: string, t?: string) => documentosReais.filter((x) => x.d.status === st && (!t || x.d.tipo === t)).length;
  const pendentes = await db.select({ p: pedidos, cliente: clientes.nome }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(and(eq(pedidos.empresaId, s.empresa.id), eq(pedidos.status, "concluido"))).orderBy(desc(pedidos.concluidoEm)).limit(10);
  const comDoc = new Set(documentosReais.filter((x) => ["autorizada", "transmitida"].includes(x.d.status)).map((x) => x.d.pedidoId));
  return (
    <>
      <PageHeader titulo="Fiscal — NF-e / NFS-e" subtitulo={`Ambiente: ${cfg.ambiente.toUpperCase()} • NF-e série ${cfg.serieNfe} • NFS-e provedor ${PROVEDORES_NFSE[cfg.provedorNfse] ?? cfg.provedorNfse} • Certificado: não validado nesta versão`}
        acoes={<Link href="/configuracoes-avancadas?aba=fiscal" className={btn.secondary}>Configurações fiscais</Link>} />
      <Flash msg={msg} erro={erro} />
      <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Transmissão fiscal real desabilitada nesta versão. Em homologação, os resultados são simulados; em produção, o adaptador indisponível não envia documentos.</div>
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat rotulo="NF-e autorizadas" valor={cont("autorizada", "nfe")} cor="text-emerald-600" href="/fiscal?tipo=nfe" />
        <Stat rotulo="NFS-e autorizadas" valor={cont("autorizada", "nfse")} cor="text-emerald-600" href="/fiscal?tipo=nfse" />
        <Stat rotulo="Rejeitadas / erro" valor={cont("rejeitada") + cont("erro")} cor="text-red-600" />
        <Stat rotulo="Canceladas" valor={cont("cancelada")} />
        <Stat rotulo="Total faturado (autorizadas)" valor={fmtMoeda(documentosReais.filter((x) => x.d.status === "autorizada").reduce((a, x) => a + x.d.valorTotal, 0))} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card titulo="Documentos emitidos" className="xl:col-span-2">
          <div className="mb-3 flex gap-2 text-xs"><Link href="/fiscal" className={!tipo ? "font-bold text-indigo-600" : ""}>Todos</Link><Link href="/fiscal?tipo=nfe" className={tipo === "nfe" ? "font-bold text-indigo-600" : ""}>NF-e</Link><Link href="/fiscal?tipo=nfce" className={tipo === "nfce" ? "font-bold text-indigo-600" : ""}>NFC-e simulada</Link><Link href="/fiscal?tipo=nfse" className={tipo === "nfse" ? "font-bold text-indigo-600" : ""}>NFS-e</Link></div>
          <Tabela cabecalho={["Tipo", "Nº / Série", "Cliente", "Pedido", "Valor", "Ambiente", "Status", "Data"]} vazio={docs.length === 0}>
            {docs.map(({ d, cliente, pedidoNumero }) => (
              <tr key={d.id} className="hover:bg-slate-50">
                <td className="px-4 py-2"><Badge cor={d.tipo === "nfe" ? "bg-blue-100 text-blue-700" : d.tipo === "nfce" ? "bg-amber-100 text-amber-800" : "bg-purple-100 text-purple-700"}>{d.tipo === "nfe" ? "NF-e" : d.tipo === "nfce" ? "NFC-e SIMULADA" : "NFS-e"}</Badge></td>
                <td className="px-4 py-2 text-sm"><Link href={`/fiscal/${d.id}`} className="font-semibold text-indigo-600 hover:underline">{d.numero ?? "—"}</Link> <span className="text-xs text-slate-400">/ {d.serie}</span></td>
                <td className="px-4 py-2 text-sm">{cliente ?? "—"}</td>
                <td className="px-4 py-2 text-xs">{d.pedidoId ? <Link href={`/pedidos/${d.pedidoId}`} className="text-indigo-600">#{pedidoNumero}</Link> : "—"}</td>
                <td className="px-4 py-2 text-sm font-medium">{fmtMoeda(d.valorTotal)}</td>
                <td className="px-4 py-2 text-xs">{d.ambiente}</td>
                <td className="px-4 py-2"><Badge cor={STATUS_FISCAL[ehDocumentoFiscalSimulado(d) ? "simulada" : d.status]?.cor}>{STATUS_FISCAL[ehDocumentoFiscalSimulado(d) ? "simulada" : d.status]?.nome}</Badge></td>
                <td className="px-4 py-2 text-xs">{fmtDataHora(d.criadoEm)}</td>
              </tr>
            ))}
          </Tabela>
        </Card>
        <Card titulo="Pedidos concluídos sem documento fiscal">
          <ul className="space-y-2">
            {pendentes.filter((x) => !comDoc.has(x.p.id)).length === 0 && <li className="text-xs text-slate-400">Nenhum pendente.</li>}
            {pendentes.filter((x) => !comDoc.has(x.p.id)).map(({ p, cliente }) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg bg-slate-50 p-2 text-sm"><span>#{p.numero} — {cliente}<br /><span className="text-xs text-slate-500">{fmtMoeda(p.total)}</span></span><Link href={`/fiscal/emitir?pedidoId=${p.id}`} className={btn.smallPrimary}>Emitir</Link></li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
