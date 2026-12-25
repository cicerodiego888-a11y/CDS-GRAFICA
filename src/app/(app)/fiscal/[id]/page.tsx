import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Dl, Flash, PageHeader, btn, input } from "@/components/ui";
import { fmtDataHora, fmtMoeda, STATUS_FISCAL } from "@/lib/utils";
import { ehDocumentoFiscalSimulado } from "@/lib/fiscal-event-status";
import { listarEventosDocumentoFiscal, obterDocumentoFiscalEmpresa } from "@/lib/fiscal-consultas";
import { cancelarDocumentoAction, consultarDocumentoAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function DocumentoFiscalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const row = await obterDocumentoFiscalEmpresa(Number(id), s.empresa.id);
  if (!row) notFound();
  const { d, cliente, pedidoNumero } = row;
  const eventos = await listarEventosDocumentoFiscal(d.id);
  const documentoSimulado = ehDocumentoFiscalSimulado(d);
  const statusVisivel = documentoSimulado ? "simulada" : d.status;
  const nomeTipo = d.tipo === "nfe" ? "NF-e" : d.tipo === "nfce" ? "NFC-e SIMULADA" : "NFS-e";
  const trib = d.detalheTributos ?? {};
  return (
    <>
      <PageHeader titulo={`${nomeTipo} ${d.numero ? `nº ${d.numero}` : ""} ${d.serie ? `série ${d.serie}` : ""}`} subtitulo={`${cliente ?? "—"} • ${d.ambiente.toUpperCase()} • ${d.tipo === "nfe" ? "SEFAZ" : `Provedor ${d.provedor}`}`}
        acoes={<>
          <Badge cor={STATUS_FISCAL[statusVisivel]?.cor}>{STATUS_FISCAL[statusVisivel]?.nome}</Badge>
          {d.pedidoId && <Link href={`/pedidos/${d.pedidoId}`} className={btn.secondary}>Pedido #{pedidoNumero}</Link>}
          {d.xml && <a href={`/api/fiscal/${d.id}/xml`} className={btn.secondary} download>⬇ XML</a>}
          {!documentoSimulado && d.status === "autorizada" && <a href={`/api/fiscal/${d.id}/danfe`} target="_blank" className={btn.secondary}>🖨️ {d.tipo === "nfe" ? "DANFE" : "Representação NFS-e"}</a>}
          {["rejeitada", "erro"].includes(d.status) && d.pedidoId && <Link href={`/fiscal/emitir?pedidoId=${d.pedidoId}`} className={btn.primary}>Corrigir e reenviar</Link>}
        </>} />
      <Flash msg={msg} erro={erro} />
      {documentoSimulado && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">Resultado SIMULADO — nenhum envio externo ou autorização fiscal ocorreu. Este registro não tem validade fiscal.</div>}
      {d.motivoRejeicao && <div className={`mb-4 rounded-lg border px-4 py-3 text-sm ${d.status === "cancelada" ? "border-slate-200 bg-slate-50 text-slate-700" : documentoSimulado ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-700"}`}><strong>{d.status === "cancelada" ? "Justificativa do cancelamento:" : documentoSimulado ? "Resultado da simulação:" : "Motivo:"}</strong> {d.motivoRejeicao}</div>}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Dados do documento">
            <Dl itens={[["Tipo", nomeTipo], ["Chave de acesso", documentoSimulado ? null : d.chaveAcesso], ["Protocolo", documentoSimulado ? null : d.protocolo], ["Natureza da operação", d.naturezaOperacao], [d.tipo === "nfe" ? "CFOP" : "Código de serviço", d.tipo === "nfe" ? d.cfop : d.codigoServico], ["Valor total", fmtMoeda(d.valorTotal)], ["Tributos", fmtMoeda(d.valorTributos)], ["Autorizada em", documentoSimulado ? null : fmtDataHora(d.autorizadaEm)], ["Cancelada em", fmtDataHora(d.canceladaEm)], ["Chave de idempotência", d.idempotenciaChave]]} />
            {Object.keys(trib).length > 0 && <div className="mt-4 rounded-lg bg-slate-50 p-3"><p className="mb-1 text-xs font-semibold uppercase text-slate-500">Detalhe tributário</p><dl className="grid grid-cols-3 gap-2 text-xs">{Object.entries(trib).map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{typeof v === "number" ? (k.toLowerCase().includes("aliquota") ? `${v}%` : fmtMoeda(v)) : String(v)}</dd></div>)}</dl></div>}
          </Card>
          <Card titulo="XML">
            <pre className="max-h-80 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-emerald-200">{d.xml ?? "XML ainda não gerado."}</pre>
          </Card>
        </div>
        <div className="space-y-6">
          <Card titulo="Ações">
            <div className="space-y-2">
              {temPermissao(s, "fiscal.consultar") && <form action={consultarDocumentoAction}><input type="hidden" name="id" value={d.id} /><button className={`${btn.secondary} w-full`}>Consultar situação</button></form>}
              {!documentoSimulado && d.status === "autorizada" && temPermissao(s, "fiscal.cancelar") && <form action={cancelarDocumentoAction} className="space-y-2 rounded-lg border border-red-200 p-3"><input type="hidden" name="id" value={d.id} /><input name="motivo" required minLength={15} placeholder="Justificativa (mín. 15 caracteres)" className={input} /><button className={`${btn.danger} w-full`}>Cancelar documento</button></form>}
            </div>
          </Card>
          <Card titulo="Eventos e protocolos">
            <ul className="space-y-2">
              {eventos.map(({ e, usuario }) => (
                <li key={e.id} className="rounded-lg bg-slate-50 p-2 text-xs">
                  <div className="flex items-center justify-between"><span className="font-semibold uppercase">{e.evento}</span><span className="text-slate-400">{fmtDataHora(e.criadoEm)}</span></div>
                  <p className="text-slate-700">{e.mensagem}</p>
                  <p className="text-[10px] text-slate-400">retorno {e.statusRetorno ?? "—"} • {usuario ?? "sistema"}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
