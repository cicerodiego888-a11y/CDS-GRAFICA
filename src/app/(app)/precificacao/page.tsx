import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fichaTecnica, itens, materiais } from "@/db/schema";
import { exigirSessao } from "@/lib/auth";
import { Card, Field, PageHeader, btn, input } from "@/components/ui";
import { calcularPreco, MODALIDADES } from "@/lib/pricing";
import { fmtMoeda, fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PrecificacaoPage({ searchParams }: { searchParams: Promise<{ itemId?: string; qtd?: string; largura?: string; altura?: string; manual?: string }> }) {
  const s = await exigirSessao();
  const sp = await searchParams;
  const lista = await db.select().from(itens).where(and(eq(itens.empresaId, s.empresa.id), eq(itens.ativo, true))).orderBy(asc(itens.nome));
  const item = lista.find((i) => i.id === Number(sp.itemId));
  const qtd = Number(sp.qtd ?? 1) || 1;
  const largura = sp.largura ? Number(sp.largura) : undefined;
  const altura = sp.altura ? Number(sp.altura) : undefined;
  const manual = sp.manual ? Number(sp.manual) : undefined;

  let custoComposicao = 0;
  let resultado: ReturnType<typeof calcularPreco> | null = null;
  if (item) {
    const ficha = await db.select({ f: fichaTecnica, m: materiais }).from(fichaTecnica).innerJoin(materiais, eq(fichaTecnica.materialId, materiais.id)).where(eq(fichaTecnica.itemId, item.id));
    const area = (largura ?? 0) * (altura ?? 0);
    const fator = item.regraPreco.modalidade === "medida_m2" && area > 0 ? area : 1;
    custoComposicao = ficha.reduce((a, { f, m }) => a + f.quantidade * fator * (1 + (f.perdaPercentual ?? 0) / 100) * (m.custoMedio ?? 0), 0) || (item.custoEstimado ?? 0) * fator;
    resultado = calcularPreco(item.regraPreco, item.precoVenda ?? 0, { quantidade: qtd, largura, altura, precoManual: manual, custoComposicao });
  }

  return (
    <>
      <PageHeader titulo="Motor de formação de preços" subtitulo="Simule o cálculo de qualquer item conforme sua regra configurada — sem programar fórmulas por produto" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card titulo="Simulador" className="lg:col-span-1">
          <form className="space-y-3">
            <Field rotulo="Item">
              <select name="itemId" defaultValue={sp.itemId ?? ""} className={input}>
                <option value="">Selecione...</option>
                {lista.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
              </select>
            </Field>
            <Field rotulo="Quantidade"><input name="qtd" type="number" step="1" defaultValue={qtd} className={input} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field rotulo="Largura (m)"><input name="largura" type="number" step="0.01" defaultValue={sp.largura ?? ""} className={input} /></Field>
              <Field rotulo="Altura (m)"><input name="altura" type="number" step="0.01" defaultValue={sp.altura ?? ""} className={input} /></Field>
            </div>
            <Field rotulo="Preço manual (opcional)"><input name="manual" type="number" step="0.01" defaultValue={sp.manual ?? ""} className={input} /></Field>
            <button className={`${btn.primary} w-full`}>Calcular</button>
          </form>
        </Card>
        <div className="space-y-6 lg:col-span-2">
          {item && resultado ? (
            <Card titulo={`Resultado — ${item.nome}`} acoes={<Link href={`/itens/${item.id}`} className="text-xs text-indigo-600 hover:underline">Editar regra</Link>}>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-lg bg-slate-50 p-4"><p className="text-xs uppercase text-slate-500">Preço unitário</p><p className="text-2xl font-bold">{fmtMoeda(resultado.precoUnitario)}</p></div>
                <div className="rounded-lg bg-indigo-50 p-4"><p className="text-xs uppercase text-indigo-500">Total</p><p className="text-2xl font-bold text-indigo-700">{fmtMoeda(resultado.total)}</p></div>
                <div className="rounded-lg bg-emerald-50 p-4"><p className="text-xs uppercase text-emerald-600">Margem estimada</p><p className="text-2xl font-bold text-emerald-700">{resultado.total ? fmtNum(((resultado.total - custoComposicao * qtd) / resultado.total) * 100, 1) : 0}%</p><p className="text-xs text-emerald-600">Custo previsto {fmtMoeda(custoComposicao * qtd)}</p></div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                <div><dt className="text-xs text-slate-500">Modalidade</dt><dd className="font-medium">{MODALIDADES.find((m) => m.valor === resultado!.detalhe.modalidade)?.nome}</dd></div>
                {resultado.detalhe.areaUnitaria != null && <div><dt className="text-xs text-slate-500">Área calculada</dt><dd className="font-medium">{fmtNum(resultado.detalhe.areaUnitaria, 4)} m²</dd></div>}
                {resultado.detalhe.areaFaturavel != null && <div><dt className="text-xs text-slate-500">Área faturável</dt><dd className="font-medium">{fmtNum(resultado.detalhe.areaFaturavel, 4)} m²</dd></div>}
                {resultado.detalhe.faixaAplicada && <div><dt className="text-xs text-slate-500">Faixa aplicada</dt><dd className="font-medium">até {resultado.detalhe.faixaAplicada.ateQtd} → {fmtMoeda(resultado.detalhe.faixaAplicada.preco)}</dd></div>}
                {resultado.detalhe.precoMinimoAplicado && <div><dt className="text-xs text-slate-500">Preço mínimo</dt><dd className="font-medium text-amber-600">Aplicado</dd></div>}
                {resultado.exigeJustificativa && <div><dt className="text-xs text-slate-500">Autorização</dt><dd className="font-medium text-amber-600">Exige justificativa</dd></div>}
              </dl>
              {resultado.detalhe.observacao && <p className="mt-3 text-sm text-slate-600">{resultado.detalhe.observacao}</p>}
            </Card>
          ) : (
            <Card><p className="text-sm text-slate-500">Selecione um item e informe quantidade/medidas para simular.</p></Card>
          )}
          <Card titulo="Modalidades disponíveis">
            <div className="grid gap-2 md:grid-cols-2">
              {MODALIDADES.map((m) => (
                <div key={m.valor} className="rounded-lg border border-slate-100 p-3"><p className="text-sm font-semibold">{m.nome}</p><p className="text-xs text-slate-500">{m.exemplo}</p></div>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">Parâmetros por item: preço mínimo por pedido, área mínima faturável, arredondamento de medidas, quantidade mínima, faixas, margem, perda técnica e preço manual com justificativa.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
