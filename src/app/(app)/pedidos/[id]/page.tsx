import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { arquivos, clientes, documentosFiscais, itens, ordensProducao, pedidoHistorico, pedidoItens, pedidos, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Dl, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtData, fmtDataHora, fmtMoeda, fmtNum, FORMAS_PAGAMENTO_PADRAO, STATUS_FISCAL, STATUS_PEDIDO, TRANSICOES_PEDIDO } from "@/lib/utils";
import { adicionarItemPedidoAction, alterarStatusPedidoAction, aprovarArteAction, atualizarPedidoAction, enviarArquivoAction, ocorrenciaPedidoAction, registrarPagamentoAction } from "../actions";
import { PagamentoChave } from "@/components/pagamento-chave";

export const dynamic = "force-dynamic";

export default async function PedidoDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const pid = Number(id);
  const [row] = await db.select({ p: pedidos, c: clientes, vendedor: usuarios.nome }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).innerJoin(usuarios, eq(pedidos.usuarioId, usuarios.id)).where(and(eq(pedidos.id, pid), eq(pedidos.empresaId, s.empresa.id)));
  if (!row) notFound();
  const { p, c, vendedor } = row;
  const [its, hist, arts, catalogo, [op], docs] = await Promise.all([
    db.select().from(pedidoItens).where(eq(pedidoItens.pedidoId, pid)).orderBy(asc(pedidoItens.id)),
    db.select({ h: pedidoHistorico, usuario: usuarios.nome }).from(pedidoHistorico).leftJoin(usuarios, eq(pedidoHistorico.usuarioId, usuarios.id)).where(eq(pedidoHistorico.pedidoId, pid)).orderBy(desc(pedidoHistorico.criadoEm)),
    db.select().from(arquivos).where(eq(arquivos.pedidoId, pid)).orderBy(desc(arquivos.criadoEm)),
    db.select().from(itens).where(and(eq(itens.empresaId, s.empresa.id), eq(itens.ativo, true), eq(itens.permiteVendaDireta, true))).orderBy(asc(itens.nome)),
    db.select().from(ordensProducao).where(eq(ordensProducao.pedidoId, pid)),
    db.select().from(documentosFiscais).where(eq(documentosFiscais.pedidoId, pid)).orderBy(desc(documentosFiscais.criadoEm)),
  ]);
  const saldo = p.total - p.totalPago;
  const custoPrevisto = its.reduce((a, i) => a + (i.custoPrevisto ?? 0), 0);
  const formas = s.empresa.config.formasPagamento?.length ? s.empresa.config.formasPagamento : FORMAS_PAGAMENTO_PADRAO;
  const transicoes = TRANSICOES_PEDIDO[p.status] ?? [];
  const podeEditarItens = ["aberto", "aguardando_pagamento", "aguardando_material", "aguardando_arte"].includes(p.status) && temPermissao(s, "pedidos.editar");

  return (
    <>
      <PageHeader
        titulo={`Pedido #${p.numero}`}
        subtitulo={`${c.nome} • Responsável: ${vendedor} • Aberto em ${fmtDataHora(p.criadoEm)} • Origem: ${p.origem}${p.orcamentoId ? ` (orçamento vinculado)` : ""}`}
        acoes={
          <>
            <Badge cor={STATUS_PEDIDO[p.status]?.cor}>{STATUS_PEDIDO[p.status]?.nome}</Badge>
            <Link href={`/pedidos/${p.id}/os`} target="_blank" className={btn.secondary}>🖨️ Ordem de serviço</Link>
            <Link href={`/pedidos/${p.id}/os?tipo=pedido`} target="_blank" className={btn.secondary}>PDF do pedido</Link>
            {p.orcamentoId && <Link href={`/orcamentos/${p.orcamentoId}`} className={btn.secondary}>Orçamento</Link>}
            {op && <Link href={`/producao/${op.id}`} className={btn.secondary}>OP #{op.numero}</Link>}
            {temPermissao(s, "fiscal.emitir") && ["pronto", "concluido", "em_conferencia"].includes(p.status) && <Link href={`/fiscal/emitir?pedidoId=${p.id}`} className={btn.primary}>Emitir nota fiscal</Link>}
          </>
        }
      />
      <Flash msg={msg} erro={erro} />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <div className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-slate-500">Total</p><p className="text-xl font-bold">{fmtMoeda(p.total)}</p></div>
        <div className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-slate-500">Pago</p><p className="text-xl font-bold text-emerald-600">{fmtMoeda(p.totalPago)}</p></div>
        <div className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-slate-500">Saldo pendente</p><p className={`text-xl font-bold ${saldo > 0 ? "text-amber-600" : "text-emerald-600"}`}>{fmtMoeda(saldo)}</p></div>
        <div className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-slate-500">Custo previsto</p><p className="text-xl font-bold text-slate-700">{fmtMoeda(custoPrevisto)}</p><p className="text-xs text-slate-500">Margem {p.total ? fmtNum(((p.total - custoPrevisto) / p.total) * 100, 1) : 0}%</p></div>
        <div className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-slate-500">Prazo</p><p className="text-xl font-bold">{fmtData(p.prazoEntrega)}</p><p className="text-xs text-slate-500">Arte: {p.arteAprovada ? "✓ aprovada" : "pendente"}</p></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Itens do pedido">
            <Tabela cabecalho={["Descrição", "Qtd", "Unitário", "Total", "Custo prev."]} vazio={its.length === 0}>
              {its.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-2 text-sm">{i.descricao}{i.acabamentos && <p className="text-xs text-slate-500">Acabamentos: {i.acabamentos}</p>}{i.detalheCalculo?.observacao && <p className="text-xs text-slate-400">{i.detalheCalculo.observacao}</p>}</td>
                  <td className="px-4 py-2 text-sm">{fmtNum(i.quantidade)}</td>
                  <td className="px-4 py-2 text-sm">{fmtMoeda(i.precoUnitario)}</td>
                  <td className="px-4 py-2 text-sm font-semibold">{fmtMoeda(i.total)}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{fmtMoeda(i.custoPrevisto)}</td>
                </tr>
              ))}
            </Tabela>
            {podeEditarItens && (
              <form action={adicionarItemPedidoAction} className="mt-4 grid gap-2 border-t border-slate-100 pt-4 md:grid-cols-6">
                <input type="hidden" name="pedidoId" value={p.id} />
                <Field rotulo="Item" className="md:col-span-3"><select name="itemId" required className={input}><option value="">Selecione...</option>{catalogo.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></Field>
                <Field rotulo="Qtd"><input name="quantidade" type="number" defaultValue={1} className={input} /></Field>
                <Field rotulo="Largura (m)"><input name="largura" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Altura (m)"><input name="altura" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Acabamentos" className="md:col-span-2"><input name="acabamentos" className={input} /></Field>
                <Field rotulo="Preço manual"><input name="precoManual" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Justificativa" className="md:col-span-2"><input name="justificativa" className={input} /></Field>
                <div className="flex items-end"><button className={`${btn.secondary} w-full`}>Adicionar</button></div>
              </form>
            )}
          </Card>

          <Card titulo="Artes e arquivos (versionados)">
            <Tabela cabecalho={["Arquivo", "Versão", "Tamanho", "Enviado", "Situação", ""]} vazio={arts.length === 0}>
              {arts.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2 text-sm">{a.url ? <a href={a.url} target="_blank" className="text-indigo-600 hover:underline">{a.nome}</a> : a.nome}{a.observacao && <p className="text-xs text-slate-500">{a.observacao}</p>}</td>
                  <td className="px-4 py-2 text-sm">v{a.versao}</td>
                  <td className="px-4 py-2 text-xs">{fmtNum((a.tamanhoBytes ?? 0) / 1024, 0)} KB</td>
                  <td className="px-4 py-2 text-xs">{fmtDataHora(a.criadoEm)}</td>
                  <td className="px-4 py-2">{a.aprovado ? <Badge cor="bg-emerald-100 text-emerald-700">Aprovada{a.usadoNaProducao ? " • em produção" : ""}</Badge> : <Badge>Pendente</Badge>}{a.aprovadoPor && <p className="text-[10px] text-slate-500">por {a.aprovadoPor} em {fmtDataHora(a.aprovadoEm)}</p>}</td>
                  <td className="px-4 py-2 text-right">{!a.aprovado && temPermissao(s, "arquivos.aprovar") && <form action={aprovarArteAction} className="flex gap-1"><input type="hidden" name="arquivoId" value={a.id} /><input type="hidden" name="pedidoId" value={p.id} /><input name="aprovadoPor" placeholder="Aprovado por" className="w-28 rounded border px-1 text-xs" /><button className={btn.smallPrimary}>Aprovar arte</button></form>}</td>
                </tr>
              ))}
            </Tabela>
            {temPermissao(s, "arquivos.enviar") && (
              <form action={enviarArquivoAction} className="mt-4 grid gap-2 border-t border-slate-100 pt-4 md:grid-cols-4">
                <input type="hidden" name="pedidoId" value={p.id} />
                <Field rotulo="Arquivo (PDF, JPG, PNG, AI, CDR, PSD...)" className="md:col-span-2"><input type="file" name="arquivo" required className={input} /></Field>
                <Field rotulo="Nome lógico (versionamento)"><input name="nome" placeholder="Ex.: Arte frente" className={input} /></Field>
                <Field rotulo="Observação"><input name="observacao" className={input} /></Field>
                <div className="md:col-span-4 flex justify-end"><button className={btn.secondary}>Enviar arquivo</button></div>
              </form>
            )}
            <p className="mt-2 text-[11px] text-slate-500">A aprovação da arte é independente da aprovação comercial. Uma arte aprovada nunca é substituída silenciosamente: novas versões são registradas.</p>
          </Card>

          <Card titulo="Histórico do pedido">
            <ul className="space-y-2">
              {hist.map(({ h, usuario }) => (
                <li key={h.id} className="flex gap-3 text-sm">
                  <span className="w-32 shrink-0 text-xs text-slate-400">{fmtDataHora(h.criadoEm)}</span>
                  <span className="shrink-0"><Badge cor={h.tipo === "pagamento" ? "bg-emerald-100 text-emerald-700" : h.tipo === "cancelamento" ? "bg-red-100 text-red-700" : h.tipo === "arte" ? "bg-purple-100 text-purple-700" : "bg-slate-100 text-slate-600"}>{h.tipo}</Badge></span>
                  <span>{h.descricao}{h.statusAnterior && <span className="text-xs text-slate-400"> ({STATUS_PEDIDO[h.statusAnterior]?.nome} → {STATUS_PEDIDO[h.statusNovo ?? ""]?.nome})</span>} <span className="text-xs text-slate-400">— {usuario ?? "sistema"}</span></span>
                </li>
              ))}
            </ul>
            <form action={ocorrenciaPedidoAction} className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
              <input type="hidden" name="pedidoId" value={p.id} />
              <input name="descricao" required placeholder="Registrar ocorrência..." className={input} />
              <button className={btn.secondary}>Registrar</button>
            </form>
          </Card>
        </div>

        <div className="space-y-6">
          <Card titulo="Fluxo do pedido">
            {transicoes.length === 0 && <p className="text-xs text-slate-400">Nenhuma transição disponível.</p>}
            <div className="space-y-2">
              {transicoes.filter((t) => t !== "cancelado" && t !== "aberto").map((t) => (
                <form key={t} action={alterarStatusPedidoAction}><input type="hidden" name="pedidoId" value={p.id} /><input type="hidden" name="status" value={t} /><button className={`${t === "liberado_producao" || t === "concluido" || t === "pronto" ? btn.success : btn.secondary} w-full`}>→ {STATUS_PEDIDO[t]?.nome}</button></form>
              ))}
              {transicoes.includes("aberto") && <form action={alterarStatusPedidoAction}><input type="hidden" name="pedidoId" value={p.id} /><input type="hidden" name="status" value="aberto" /><button className={`${btn.secondary} w-full`}>Reabrir pedido (gerente/admin)</button></form>}
              {transicoes.includes("cancelado") && temPermissao(s, "pedidos.cancelar") && (
                <form action={alterarStatusPedidoAction} className="space-y-2 rounded-lg border border-red-200 p-3"><input type="hidden" name="pedidoId" value={p.id} /><input type="hidden" name="status" value="cancelado" /><input name="motivo" required placeholder="Justificativa obrigatória" className={input} /><button className={`${btn.danger} w-full`}>Cancelar pedido</button></form>
              )}
            </div>
            {p.motivoCancelamento && <p className="mt-2 text-xs text-red-600">Motivo: {p.motivoCancelamento}</p>}
          </Card>

          {temPermissao(s, "financeiro.receber") && saldo > 0 && p.status !== "cancelado" && (
            <Card titulo="Registrar pagamento">
              <form action={registrarPagamentoAction} className="space-y-2">
                <input type="hidden" name="pedidoId" value={p.id} />
                <PagamentoChave pedidoId={p.id} />
                <Field rotulo="Valor (R$)"><input name="valor" type="number" step="0.01" defaultValue={saldo.toFixed(2)} className={input} /></Field>
                <Field rotulo="Forma de pagamento"><select name="formaPagamento" className={input}>{formas.map((f) => <option key={f}>{f}</option>)}</select></Field>
                <button className={`${btn.success} w-full`}>Receber</button>
                <p className="text-[11px] text-slate-500">Pagamentos parciais são permitidos. Cada recebimento gera movimento de caixa imutável.</p>
              </form>
            </Card>
          )}

          <Card titulo="Dados do pedido">
            <form action={atualizarPedidoAction} className="space-y-2">
              <input type="hidden" name="pedidoId" value={p.id} />
              <Field rotulo="Prazo de entrega"><input type="date" name="prazoEntrega" defaultValue={p.prazoEntrega ?? ""} className={input} /></Field>
              <Field rotulo="Prioridade"><select name="prioridade" defaultValue={p.prioridade} className={input}><option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field rotulo="Desconto"><input name="desconto" type="number" step="0.01" defaultValue={p.desconto} disabled={!podeEditarItens} className={input} /></Field>
                <Field rotulo="Acréscimo"><input name="acrescimo" type="number" step="0.01" defaultValue={p.acrescimo} disabled={!podeEditarItens} className={input} /></Field>
              </div>
              <Field rotulo="Observações"><textarea name="observacoes" rows={3} defaultValue={p.observacoes ?? ""} className={input} /></Field>
              {temPermissao(s, "pedidos.editar") && <button className={`${btn.secondary} w-full`}>Salvar</button>}
            </form>
          </Card>

          <Card titulo="Cliente">
            <Dl itens={[["Nome", <Link key="n" href={`/clientes/${c.id}`} className="text-indigo-600 hover:underline">{c.nome}</Link>], ["Documento", c.documento], ["WhatsApp", c.whatsapp], ["E-mail", c.email]]} />
          </Card>

          <Card titulo="Documentos fiscais">
            {docs.length === 0 && <p className="text-xs text-slate-400">Nenhum documento emitido.</p>}
            <ul className="space-y-1">
              {docs.map((d) => <li key={d.id} className="flex items-center justify-between text-xs"><Link href={`/fiscal/${d.id}`} className="text-indigo-600 hover:underline">{d.tipo.toUpperCase()} {d.numero ? `nº ${d.numero}` : ""}</Link><Badge cor={STATUS_FISCAL[d.status]?.cor}>{STATUS_FISCAL[d.status]?.nome}</Badge></li>)}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
