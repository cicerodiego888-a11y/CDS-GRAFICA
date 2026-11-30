import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { apontamentosProducao, arquivos, clientes, materiais, ordensProducao, pedidoItens, pedidos, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Dl, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { ETAPAS_PRODUCAO_PADRAO, fmtData, fmtDataHora, fmtNum, SETORES_PADRAO, STATUS_PEDIDO } from "@/lib/utils";
import { apontarAction, atualizarOpAction, moverEtapaAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function OpDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const opId = Number(id);
  const [row] = await db.select({ op: ordensProducao, p: pedidos, cliente: clientes.nome, resp: usuarios.nome }).from(ordensProducao).innerJoin(pedidos, eq(ordensProducao.pedidoId, pedidos.id)).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).leftJoin(usuarios, eq(ordensProducao.responsavelId, usuarios.id)).where(and(eq(ordensProducao.id, opId), eq(ordensProducao.empresaId, s.empresa.id)));
  if (!row) notFound();
  const { op, p, cliente, resp } = row;
  const [its, apont, arts, equipe, mats] = await Promise.all([
    db.select().from(pedidoItens).where(eq(pedidoItens.pedidoId, p.id)).orderBy(asc(pedidoItens.id)),
    db.select({ a: apontamentosProducao, usuario: usuarios.nome }).from(apontamentosProducao).leftJoin(usuarios, eq(apontamentosProducao.usuarioId, usuarios.id)).where(eq(apontamentosProducao.ordemId, opId)).orderBy(desc(apontamentosProducao.criadoEm)),
    db.select().from(arquivos).where(and(eq(arquivos.pedidoId, p.id), eq(arquivos.aprovado, true))),
    db.select({ id: usuarios.id, nome: usuarios.nome }).from(usuarios).where(and(eq(usuarios.empresaId, s.empresa.id), eq(usuarios.ativo, true))).orderBy(asc(usuarios.nome)),
    db.select().from(materiais).where(eq(materiais.empresaId, s.empresa.id)).orderBy(asc(materiais.nome)),
  ]);
  const etapas = s.empresa.config.etapasProducao?.length ? s.empresa.config.etapasProducao : ETAPAS_PRODUCAO_PADRAO;
  const setores = s.empresa.config.setores?.length ? s.empresa.config.setores : SETORES_PADRAO;
  const pode = temPermissao(s, "producao.iniciar");
  const tempoMin = op.iniciadaEm ? Math.round(((op.concluidaEm ?? new Date()).getTime() - op.iniciadaEm.getTime()) / 60000) : 0;

  return (
    <>
      <PageHeader titulo={`Ordem de produção #${op.numero}`} subtitulo={`Pedido #${p.numero} • ${cliente} • Etapa atual: ${op.etapaAtual}`}
        acoes={<><Badge cor={op.status === "concluida" ? "bg-emerald-100 text-emerald-700" : op.status === "pausada" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}>{op.status}</Badge><Link href={`/pedidos/${p.id}`} className={btn.secondary}>Ver pedido</Link><Link href={`/pedidos/${p.id}/os`} target="_blank" className={btn.secondary}>🖨️ Imprimir OS</Link></>} />
      <Flash msg={msg} erro={erro} />
      <div className="mb-6 flex flex-wrap gap-1">
        {etapas.map((e, i) => {
          const atual = e === op.etapaAtual;
          const passada = etapas.indexOf(op.etapaAtual) > i;
          return (
            <form key={e} action={moverEtapaAction}>
              <input type="hidden" name="opId" value={op.id} /><input type="hidden" name="etapa" value={e} /><input type="hidden" name="voltar" value={`/producao/${op.id}`} />
              {op.status === "fila" && <select name="contexto" required className="mr-1 rounded border px-1 py-0.5 text-xs"><option value="">Contexto</option><option value="fiscal">Fiscal</option><option value="gerencial">Gerencial</option></select>}
              <button disabled={!pode || atual || op.status === "concluida"} className={`rounded-full px-3 py-1 text-xs font-medium ${atual ? "bg-indigo-600 text-white" : passada ? "bg-emerald-100 text-emerald-700" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"} disabled:cursor-default`}>{i + 1}. {e}</button>
            </form>
          );
        })}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Itens a produzir">
            <Tabela cabecalho={["Descrição", "Qtd", "Medidas", "Acabamentos"]} vazio={its.length === 0}>
              {its.map((i) => <tr key={i.id}><td className="px-4 py-2 text-sm">{i.descricao}</td><td className="px-4 py-2 text-sm font-semibold">{fmtNum(i.quantidade)}</td><td className="px-4 py-2 text-sm">{i.largura ? `${i.largura} × ${i.altura ?? "—"} m` : "—"}</td><td className="px-4 py-2 text-sm">{i.acabamentos ?? "—"}</td></tr>)}
            </Tabela>
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
              <p className="font-semibold">Arte aprovada para produção</p>
              {arts.length === 0 ? <p className="text-amber-600">Nenhuma arte aprovada — confirme antes de imprimir.</p> : arts.map((a) => <p key={a.id}>• {a.url ? <a href={a.url} target="_blank" className="text-indigo-600 hover:underline">{a.nome}</a> : a.nome} v{a.versao} (aprovada por {a.aprovadoPor} em {fmtDataHora(a.aprovadoEm)})</p>)}
            </div>
          </Card>
          <Card titulo="Apontamentos de produção">
            {pode && op.status !== "concluida" && (
              <form action={apontarAction} className="mb-4 grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-6">
                <input type="hidden" name="opId" value={op.id} />
                <input type="hidden" name="chaveIdempotencia" value={randomUUID()} />
                <Field rotulo="Tipo"><select name="tipo" className={input}><option value="inicio">Início</option><option value="termino">Término</option><option value="parcial">Produção parcial</option><option value="perda">Perda</option><option value="retrabalho">Retrabalho</option><option value="parada">Parada</option><option value="observacao">Observação</option></select></Field>
                <Field rotulo="Contexto da perda"><select name="contexto" className={input}><option value="">—</option><option value="fiscal">Fiscal</option><option value="gerencial">Gerencial</option></select></Field>
                <Field rotulo="Quantidade"><input name="quantidade" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Material (perda)"><select name="materialId" className={input}><option value="">—</option>{mats.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Field>
                <Field rotulo="Motivo"><input name="motivo" placeholder="Obrigatório p/ perda, retrabalho e parada" className={input} /></Field>
                <Field rotulo="Observação"><input name="observacao" className={input} /></Field>
                <div className="flex items-end"><button className={`${btn.primary} w-full`}>Apontar</button></div>
              </form>
            )}
            <ul className="space-y-1.5">
              {apont.length === 0 && <li className="text-xs text-slate-400">Nenhum apontamento.</li>}
              {apont.map(({ a, usuario }) => (
                <li key={a.id} className="flex gap-3 text-sm"><span className="w-32 shrink-0 text-xs text-slate-400">{fmtDataHora(a.criadoEm)}</span><Badge cor={a.tipo === "perda" || a.tipo === "retrabalho" ? "bg-red-100 text-red-700" : a.tipo === "parada" ? "bg-amber-100 text-amber-700" : a.tipo === "mudanca_etapa" ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-600"}>{a.tipo}</Badge><span className="text-xs text-slate-500">[{a.etapa}]</span><span>{a.quantidade ? `${fmtNum(a.quantidade)} • ` : ""}{a.motivo ? `${a.motivo} • ` : ""}{a.observacao ?? ""} <span className="text-xs text-slate-400">— {usuario ?? "sistema"}</span></span></li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-6">
          <Card titulo="Resumo">
            <Dl itens={[["Status do pedido", STATUS_PEDIDO[p.status]?.nome], ["Prazo", fmtData(op.prazo)], ["Prioridade", op.prioridade], ["Responsável", resp], ["Setor", op.setor], ["Iniciada em", fmtDataHora(op.iniciadaEm)], ["Concluída em", fmtDataHora(op.concluidaEm)], ["Tempo decorrido", op.iniciadaEm ? `${Math.floor(tempoMin / 60)}h ${tempoMin % 60}min` : "—"]]} />
          </Card>
          <Card titulo="Atribuição">
            <form action={atualizarOpAction} className="space-y-2">
              <input type="hidden" name="opId" value={op.id} />
              <Field rotulo="Responsável"><select name="responsavelId" defaultValue={op.responsavelId ?? ""} className={input}><option value="">—</option>{equipe.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></Field>
              <Field rotulo="Setor"><select name="setor" defaultValue={op.setor ?? ""} className={input}><option value="">—</option>{setores.map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field rotulo="Prioridade"><select name="prioridade" defaultValue={op.prioridade} className={input}><option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></Field>
              <Field rotulo="Observações de produção"><textarea name="observacoes" rows={3} defaultValue={op.observacoes ?? ""} className={input} /></Field>
              {pode && <button className={`${btn.secondary} w-full`}>Salvar</button>}
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
