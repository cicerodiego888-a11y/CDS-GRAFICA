import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fichaTecnica, itens, materiais } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { Badge, Card, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { ehTipoServicoGrafico } from "@/lib/produtos-graficos-cadastro";
import { fmtMoeda, fmtNum } from "@/lib/utils";
import { consultarSaldosEstoqueInicialCatalogo } from "@/lib/estoque-inicial-db";
import { ProdutoGraficoForm } from "../form";
import { adicionarFichaGraficaAction, removerFichaGraficaAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ProdutoGraficoDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("catalogo.visualizar");
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const itemId = Number(id);
  if (!Number.isSafeInteger(itemId) || itemId <= 0) notFound();

  const [item] = await db.select().from(itens).where(and(
    eq(itens.id, itemId),
    eq(itens.empresaId, s.empresa.id),
    eq(itens.produtoRevenda, false),
  ));
  if (!item) notFound();

  const familia = ehTipoServicoGrafico(item.tipo) ? "Serviço gráfico" : "Produto gráfico";
  const podeEditar = temPermissao(s, "catalogo.editar");
  const saldosIniciais = familia === "Serviço gráfico"
    ? undefined
    : await consultarSaldosEstoqueInicialCatalogo(s.empresa.id, {
        tipo: "item",
        itemId: item.id,
        produtoRevenda: false,
      });

  const [ficha, mats] = await Promise.all([
    db.select({ f: fichaTecnica, m: materiais }).from(fichaTecnica)
      .innerJoin(materiais, and(eq(fichaTecnica.materialId, materiais.id), eq(materiais.empresaId, s.empresa.id)))
      .where(eq(fichaTecnica.itemId, item.id)),
    db.select().from(materiais).where(and(eq(materiais.empresaId, s.empresa.id), eq(materiais.ativo, true))).orderBy(asc(materiais.nome)),
  ]);

  const custoFicha = ficha.reduce((a, { f, m }) => a + f.quantidade * (1 + (f.perdaPercentual ?? 0) / 100) * (m.custoMedio ?? 0), 0);

  return (
    <>
      <PageHeader
        titulo={item.nome}
        subtitulo={`Código ${item.codigo}`}
        acoes={
          <div className="flex flex-wrap gap-2">
            <Badge cor={familia === "Serviço gráfico" ? "bg-violet-100 text-violet-800" : "bg-sky-100 text-sky-800"}>{familia}</Badge>
            <Badge cor={item.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>
              {item.ativo ? "Ativo" : "Inativo"}
            </Badge>
          </div>
        }
      />
      <Flash msg={msg} erro={erro} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card titulo="Finalidade operacional">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Família</dt><dd>{familia}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Tipo</dt><dd>{item.tipo}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Revenda</dt><dd>Não</dd></div>
          </dl>
        </Card>
        <Card titulo="Preço">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Custo</dt><dd>{fmtMoeda(Number(item.custoEstimado ?? 0))}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Preço base</dt><dd>{fmtMoeda(Number(item.precoVenda ?? 0))}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Unidade</dt><dd>{item.unidadeComercial}</dd></div>
          </dl>
        </Card>
        <Card titulo="Saldos de estoque (leitura)">
          {saldosIniciais ? (
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Fiscal</dt><dd>{fmtNum(Number(saldosIniciais.fiscal), 4)} {item.unidadeComercial}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Gerencial</dt><dd>{fmtNum(Number(saldosIniciais.gerencial), 4)} {item.unidadeComercial}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Total</dt><dd>{fmtNum(Number(saldosIniciais.fiscal) + Number(saldosIniciais.gerencial), 4)} {item.unidadeComercial}</dd></div>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">Serviço não possui estoque físico.</p>
          )}
          <p className="mt-2 text-xs text-slate-500">
            Correções de saldo geram movimentos de ajuste com histórico. Natureza fiscal: {item.naturezaFiscal === "servico" ? "NFS-e" : "NF-e"}.
          </p>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          {podeEditar ? (
            <ProdutoGraficoForm item={item} saldosIniciais={saldosIniciais} />
          ) : (
            <Card titulo="Edição">
              <p className="text-sm text-slate-600">Você pode visualizar este item, mas não tem permissão para editá-lo.</p>
            </Card>
          )}
        </div>
        <div>
          <Card titulo="Ficha técnica (insumos)">
            <p className="mb-3 text-xs text-slate-500">
              Somente materiais da empresa. Produtos comerciais não entram como componente.
            </p>
            <Tabela cabecalho={["Insumo", "Qtd", "Perda", ""]} vazio={ficha.length === 0}>
              {ficha.map(({ f, m }) => (
                <tr key={f.id}>
                  <td className="px-3 py-2 text-xs">{m.nome}<p className="text-[10px] text-slate-400">{f.etapa ?? "—"}</p></td>
                  <td className="px-3 py-2 text-xs">{fmtNum(f.quantidade, 4)} {m.unidade}</td>
                  <td className="px-3 py-2 text-xs">{fmtNum(f.perdaPercentual)}%</td>
                  <td className="px-3 py-2 text-right">
                    {podeEditar && (
                      <form action={removerFichaGraficaAction}>
                        <input type="hidden" name="id" value={f.id} />
                        <input type="hidden" name="itemId" value={item.id} />
                        <button className="text-xs text-red-600 hover:underline">remover</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </Tabela>
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
              <div className="flex justify-between"><span>Custo previsto ficha</span><strong>{fmtMoeda(custoFicha)}</strong></div>
            </div>
            {podeEditar && (
              <form action={adicionarFichaGraficaAction} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                <input type="hidden" name="itemId" value={item.id} />
                <Field rotulo="Insumo (materiais)">
                  <select name="materialId" required className={input}>
                    <option value="">Selecione...</option>
                    {mats.map((m) => (
                      <option key={m.id} value={m.id}>{m.nome} ({m.unidade}) — {fmtMoeda(m.custoMedio)}</option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Quantidade"><input name="quantidade" type="number" step="0.0001" defaultValue={1} className={input} /></Field>
                  <Field rotulo="Perda (%)"><input name="perdaPercentual" type="number" step="0.1" defaultValue={0} className={input} /></Field>
                  <Field rotulo="Etapa"><input name="etapa" placeholder="Impressão" className={input} /></Field>
                  <Field rotulo="Tempo (min)"><input name="tempoMinutos" type="number" defaultValue={0} className={input} /></Field>
                </div>
                <button className={`${btn.secondary} w-full`}>Adicionar insumo</button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
