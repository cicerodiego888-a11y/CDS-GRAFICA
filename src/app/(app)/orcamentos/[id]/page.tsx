import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, itens, orcamentoAprovacoes, orcamentoItens, orcamentos, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Dl, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtData, fmtDataHora, fmtMoeda, fmtNum, STATUS_ORCAMENTO } from "@/lib/utils";
import { MODALIDADES } from "@/lib/pricing";
import { adicionarItemOrcamentoAction, atualizarOrcamentoAction, removerItemOrcamentoAction, statusOrcamentoAction } from "../actions";
import { CopiarLink } from "@/components/copiar-link";

export const dynamic = "force-dynamic";

export default async function OrcamentoDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const oid = Number(id);
  const [row] = await db.select({ o: orcamentos, c: clientes, vendedor: usuarios.nome }).from(orcamentos)
    .innerJoin(clientes, eq(orcamentos.clienteId, clientes.id)).innerJoin(usuarios, eq(orcamentos.usuarioId, usuarios.id))
    .where(and(eq(orcamentos.id, oid), eq(orcamentos.empresaId, s.empresa.id)));
  if (!row) notFound();
  const { o, c, vendedor } = row;
  const [its, catalogo, aprovacoes] = await Promise.all([
    db.select().from(orcamentoItens).where(eq(orcamentoItens.orcamentoId, oid)).orderBy(asc(orcamentoItens.id)),
    db.select().from(itens).where(and(eq(itens.empresaId, s.empresa.id), eq(itens.ativo, true), eq(itens.permiteOrcamento, true))).orderBy(asc(itens.nome)),
    db.select().from(orcamentoAprovacoes).where(eq(orcamentoAprovacoes.orcamentoId, oid)).orderBy(desc(orcamentoAprovacoes.criadoEm)),
  ]);
  const editavel = ["rascunho", "enviado", "aguardando_aprovacao"].includes(o.status) && temPermissao(s, "orcamentos.editar");
  const podeAprovar = ["rascunho", "enviado", "aguardando_aprovacao", "aprovado"].includes(o.status) && temPermissao(s, "orcamentos.aprovar");
  const nomeMod = (m?: string) => MODALIDADES.find((x) => x.valor === m)?.nome ?? m;

  return (
    <>
      <PageHeader
        titulo={`Orçamento #${o.numero}`}
        subtitulo={`${c.nome} • Vendedor: ${vendedor} • Criado em ${fmtDataHora(o.criadoEm)}`}
        acoes={
          <>
            <Badge cor={STATUS_ORCAMENTO[o.status]?.cor}>{STATUS_ORCAMENTO[o.status]?.nome}</Badge>
            <Link href={`/orcamentos/${o.id}/imprimir`} target="_blank" className={btn.secondary}>🖨️ PDF / Imprimir</Link>
            {o.pedidoId && <Link href={`/pedidos/${o.pedidoId}`} className={btn.success}>Ver pedido gerado →</Link>}
            <form action={statusOrcamentoAction}><input type="hidden" name="orcamentoId" value={o.id} /><input type="hidden" name="acao" value="duplicar" /><button className={btn.secondary}>Duplicar</button></form>
          </>
        }
      />
      <Flash msg={msg} erro={erro} />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Itens do orçamento">
            <Tabela cabecalho={["Descrição", "Qtd", "Unitário", "Desc.", "Total", "Cálculo", ""]} vazio={its.length === 0}>
              {its.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-2 text-sm">{i.descricao}{i.acabamentos && <p className="text-xs text-slate-500">Acabamentos: {i.acabamentos}</p>}{i.precoManualJustificativa && <p className="text-xs text-amber-600">Preço manual: {i.precoManualJustificativa}</p>}</td>
                  <td className="px-4 py-2 text-sm">{fmtNum(i.quantidade)}</td>
                  <td className="px-4 py-2 text-sm">{fmtMoeda(i.precoUnitario)}</td>
                  <td className="px-4 py-2 text-sm">{i.desconto ? fmtMoeda(i.desconto) : "—"}</td>
                  <td className="px-4 py-2 text-sm font-semibold">{fmtMoeda(i.total)}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{nomeMod(i.detalheCalculo?.modalidade)}{i.detalheCalculo?.observacao && <p>{i.detalheCalculo.observacao}</p>}{i.detalheCalculo?.precoMinimoAplicado && <p className="text-amber-600">Preço mínimo aplicado</p>}</td>
                  <td className="px-4 py-2 text-right">{editavel && <form action={removerItemOrcamentoAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="orcamentoId" value={o.id} /><button className="text-xs text-red-600 hover:underline">remover</button></form>}</td>
                </tr>
              ))}
            </Tabela>
            <div className="mt-4 flex justify-end">
              <div className="w-64 space-y-1 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>{fmtMoeda(o.subtotal)}</span></div>
                <div className="flex justify-between text-red-600"><span>Desconto</span><span>- {fmtMoeda(o.desconto)}</span></div>
                <div className="flex justify-between"><span>Acréscimo</span><span>+ {fmtMoeda(o.acrescimo)}</span></div>
                <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-bold"><span>Total</span><span>{fmtMoeda(o.total)}</span></div>
              </div>
            </div>
          </Card>

          {editavel && (
            <Card titulo="Adicionar item (cálculo automático pelo motor de preços)">
              <form action={adicionarItemOrcamentoAction} className="grid gap-3 md:grid-cols-6">
                <input type="hidden" name="orcamentoId" value={o.id} />
                <Field rotulo="Item" className="md:col-span-3">
                  <select name="itemId" required className={input}>
                    <option value="">Selecione...</option>
                    {catalogo.map((i) => <option key={i.id} value={i.id}>{i.nome} — {nomeMod(i.regraPreco.modalidade)} {i.precoVenda ? `(${fmtMoeda(i.precoVenda)}/${i.unidadeComercial})` : ""}</option>)}
                  </select>
                </Field>
                <Field rotulo="Quantidade"><input name="quantidade" type="number" step="1" defaultValue={1} className={input} /></Field>
                <Field rotulo="Largura (m)"><input name="largura" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Altura (m)"><input name="altura" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Acabamentos" className="md:col-span-2"><input name="acabamentos" placeholder="Ex.: ilhós, laminação fosca" className={input} /></Field>
                <Field rotulo="Desconto item (R$)"><input name="descontoItem" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Preço manual (R$)"><input name="precoManual" type="number" step="0.01" className={input} /></Field>
                <Field rotulo="Justificativa (preço manual)" className="md:col-span-2"><input name="justificativa" className={input} /></Field>
                <div className="md:col-span-6 flex justify-end"><button className={btn.primary}>Adicionar item</button></div>
              </form>
            </Card>
          )}

          <Card titulo="Condições comerciais">
            <form action={atualizarOrcamentoAction} className="grid gap-3 md:grid-cols-4">
              <input type="hidden" name="orcamentoId" value={o.id} />
              <Field rotulo="Desconto geral (R$)"><input name="desconto" type="number" step="0.01" defaultValue={o.desconto} disabled={!editavel} className={input} /></Field>
              <Field rotulo="Acréscimo (R$)"><input name="acrescimo" type="number" step="0.01" defaultValue={o.acrescimo} disabled={!editavel} className={input} /></Field>
              <Field rotulo="Validade"><input name="validade" type="date" defaultValue={o.validade ?? ""} disabled={!editavel} className={input} /></Field>
              <Field rotulo="Prazo estimado (dias)"><input name="prazoEstimadoDias" type="number" defaultValue={o.prazoEstimadoDias ?? 5} disabled={!editavel} className={input} /></Field>
              <Field rotulo="Observações" className="md:col-span-4"><textarea name="observacoes" rows={2} defaultValue={o.observacoes ?? ""} disabled={!editavel} className={input} /></Field>
              {editavel && <div className="md:col-span-4 flex justify-end"><button className={btn.secondary}>Salvar condições</button></div>}
            </form>
          </Card>
        </div>

        <div className="space-y-6">
          <Card titulo="Ações comerciais">
            <div className="space-y-2">
              {editavel && o.status === "rascunho" && (
                <form action={statusOrcamentoAction}><input type="hidden" name="orcamentoId" value={o.id} /><input type="hidden" name="acao" value="enviar" /><button className={`${btn.primary} w-full`}>Marcar como enviado</button></form>
              )}
              {["enviado", "aguardando_aprovacao", "rascunho"].includes(o.status) && (
                <form action={statusOrcamentoAction}><input type="hidden" name="orcamentoId" value={o.id} /><input type="hidden" name="acao" value="notificar_envio" /><button className={`${btn.secondary} w-full`}>Registrar envio WhatsApp / e-mail</button></form>
              )}
              {podeAprovar && !o.pedidoId && (
                <form action={statusOrcamentoAction} className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                  <input type="hidden" name="orcamentoId" value={o.id} /><input type="hidden" name="acao" value="aprovar" />
                  <input name="observacao" placeholder="Observação da aprovação (opcional)" className={input} />
                  <button className={`${btn.success} w-full`}>✓ Aprovar e gerar pedido</button>
                  <p className="text-[11px] text-emerald-700">A conversão é idempotente: nunca gera dois pedidos para o mesmo orçamento.</p>
                </form>
              )}
              {podeAprovar && !o.pedidoId && (
                <form action={statusOrcamentoAction} className="space-y-2 rounded-lg border border-red-200 p-3">
                  <input type="hidden" name="orcamentoId" value={o.id} /><input type="hidden" name="acao" value="reprovar" />
                  <input name="motivo" placeholder="Motivo da reprovação" className={input} />
                  <button className={`${btn.danger} w-full`}>Reprovar</button>
                </form>
              )}
              {editavel && (
                <form action={statusOrcamentoAction} className="space-y-2 rounded-lg border border-slate-200 p-3">
                  <input type="hidden" name="orcamentoId" value={o.id} /><input type="hidden" name="acao" value="cancelar" />
                  <input name="motivo" required placeholder="Justificativa do cancelamento" className={input} />
                  <button className={`${btn.secondary} w-full`}>Cancelar orçamento</button>
                </form>
              )}
            </div>
          </Card>
          <Card titulo="Link de aprovação do cliente">
            <p className="mb-2 text-xs text-slate-500">Link seguro para o cliente visualizar, aprovar ou recusar. A ação registra data, hora, IP e navegador.</p>
            <CopiarLink caminho={`/aprovacao/${o.tokenAprovacao}`} />
            {c.whatsapp && (
              <a className="mt-2 block text-center text-xs text-emerald-700 hover:underline" target="_blank" href={`https://wa.me/55${c.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá ${c.nome}! Segue o orçamento #${o.numero} no valor de ${fmtMoeda(o.total)}. Aprove pelo link: `)}`}>Abrir WhatsApp com mensagem pronta</a>
            )}
          </Card>
          <Card titulo="Cliente">
            <Dl itens={[["Nome", <Link key="n" href={`/clientes/${c.id}`} className="text-indigo-600 hover:underline">{c.nome}</Link>], ["Documento", c.documento], ["WhatsApp", c.whatsapp], ["E-mail", c.email], ["Validade", fmtData(o.validade)], ["Prazo", `${o.prazoEstimadoDias} dias`]]} />
          </Card>
          <Card titulo="Histórico de aprovação">
            {aprovacoes.length === 0 && <p className="text-xs text-slate-400">Nenhuma ação registrada.</p>}
            <ul className="space-y-2">
              {aprovacoes.map((a) => (
                <li key={a.id} className="rounded-lg bg-slate-50 p-2 text-xs">
                  <p className="font-semibold">{a.acao === "aprovado" ? "✓ Aprovado" : "✗ Reprovado"} via {a.canal}</p>
                  <p className="text-slate-500">{fmtDataHora(a.criadoEm)} • {a.nomeResponsavel ?? "—"} • IP {a.ip ?? "—"}</p>
                  {a.observacao && <p className="mt-1">{a.observacao}</p>}
                </li>
              ))}
            </ul>
            {o.motivoReprovacao && <p className="mt-2 text-xs text-red-600">Motivo: {o.motivoReprovacao}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
