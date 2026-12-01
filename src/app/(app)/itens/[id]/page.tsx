import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fichaTecnica, itens, materiais } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Card, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtMoeda, fmtNum } from "@/lib/utils";
import { ItemForm } from "../form";
import { adicionarFichaAction, removerFichaAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ItemDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const [item] = await db.select().from(itens).where(and(eq(itens.id, Number(id)), eq(itens.empresaId, s.empresa.id)));
  if (!item) notFound();
  const [ficha, mats] = await Promise.all([
    db.select({ f: fichaTecnica, m: materiais }).from(fichaTecnica)
      .innerJoin(materiais, and(eq(fichaTecnica.materialId, materiais.id), eq(materiais.empresaId, s.empresa.id)))
      .where(eq(fichaTecnica.itemId, item.id)),
    db.select().from(materiais).where(and(eq(materiais.empresaId, s.empresa.id), eq(materiais.ativo, true))).orderBy(asc(materiais.nome)),
  ]);
  const custoFicha = ficha.reduce((a, { f, m }) => a + f.quantidade * (1 + (f.perdaPercentual ?? 0) / 100) * (m.custoMedio ?? 0), 0);
  const tempoTotal = ficha.reduce((a, { f }) => a + (f.tempoMinutos ?? 0), 0);
  const podeEditar = temPermissao(s, "catalogo.editar");

  return (
    <>
      <PageHeader titulo={item.nome} subtitulo={`Código ${item.codigo}`} />
      <Flash msg={msg} erro={erro} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <ItemForm item={item} />
        </div>
        <div className="space-y-6">
          <Card titulo="Ficha técnica / composição">
            <Tabela cabecalho={["Material", "Qtd", "Perda", "Custo", ""]} vazio={ficha.length === 0}>
              {ficha.map(({ f, m }) => (
                <tr key={f.id}>
                  <td className="px-3 py-2 text-xs">{m.nome}<p className="text-[10px] text-slate-400">{f.etapa ?? "—"} • {f.tempoMinutos ?? 0} min</p></td>
                  <td className="px-3 py-2 text-xs">{fmtNum(f.quantidade, 4)} {m.unidade}</td>
                  <td className="px-3 py-2 text-xs">{fmtNum(f.perdaPercentual)}%</td>
                  <td className="px-3 py-2 text-xs">{fmtMoeda(f.quantidade * (1 + (f.perdaPercentual ?? 0) / 100) * (m.custoMedio ?? 0))}</td>
                  <td className="px-3 py-2 text-right">
                    {podeEditar && (
                      <form action={removerFichaAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="itemId" value={item.id} /><button className="text-xs text-red-600 hover:underline">remover</button></form>
                    )}
                  </td>
                </tr>
              ))}
            </Tabela>
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
              <div className="flex justify-between"><span>Custo previsto por {item.unidadeComercial}</span><strong>{fmtMoeda(custoFicha)}</strong></div>
              <div className="flex justify-between text-xs text-slate-500"><span>Tempo estimado</span><span>{tempoTotal} min</span></div>
              <div className="flex justify-between text-xs text-slate-500"><span>Custo estimado cadastrado</span><span>{fmtMoeda(item.custoEstimado)}</span></div>
              <div className="flex justify-between text-xs"><span>Margem sobre preço base</span><span className={item.precoVenda && custoFicha ? (item.precoVenda - custoFicha) / item.precoVenda > 0.3 ? "text-emerald-600" : "text-amber-600" : ""}>{item.precoVenda ? fmtNum(((item.precoVenda - (custoFicha || item.custoEstimado || 0)) / item.precoVenda) * 100, 1) : 0}%</span></div>
            </div>
            {podeEditar && (
              <form action={adicionarFichaAction} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                <input type="hidden" name="itemId" value={item.id} />
                <Field rotulo="Material">
                  <select name="materialId" required className={input}>
                    <option value="">Selecione...</option>
                    {mats.map((m) => <option key={m.id} value={m.id}>{m.nome} ({m.unidade}) — {fmtMoeda(m.custoMedio)}</option>)}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Quantidade"><input name="quantidade" type="number" step="0.0001" defaultValue={1} className={input} /></Field>
                  <Field rotulo="Perda (%)"><input name="perdaPercentual" type="number" step="0.1" defaultValue={0} className={input} /></Field>
                  <Field rotulo="Etapa"><input name="etapa" placeholder="Impressão" className={input} /></Field>
                  <Field rotulo="Tempo (min)"><input name="tempoMinutos" type="number" defaultValue={0} className={input} /></Field>
                </div>
                <button className={`${btn.secondary} w-full`}>Adicionar material</button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
