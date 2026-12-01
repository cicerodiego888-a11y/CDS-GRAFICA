import Link from "next/link";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import {
  estoqueGerencialMovimentos,
  estoqueGerencialSaldos,
  estoqueSaldos,
  itens,
  materiais,
} from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { LABEL_GRUPO_GERENCIAL, montarResumoGrupos, type GrupoCatalogoGerencial } from "@/lib/estoque-gerencial";
import { ehTipoServicoGrafico } from "@/lib/produtos-graficos-cadastro";
import { InventarioInsumoForm } from "./inventario-insumo-form";
import { AreaIntro, AreaRecursos, AreaResumo } from "@/components/area-modulo";
import { Badge, Card, Field, Flash, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { fmtNum } from "@/lib/utils";
import {
  confirmarInventarioInsumoGerencialAction,
  movimentarComercialGerencialAction,
  movimentarGraficoGerencialAction,
  movimentarInsumoGerencialAction,
} from "./actions";

export const dynamic = "force-dynamic";

function grupoDaQuery(valor?: string): GrupoCatalogoGerencial {
  if (valor === "produto_comercial") return "produto_comercial";
  if (valor === "produto_grafico") return "produto_grafico";
  return "insumo";
}

export default async function EstoqueGerencialPage({
  searchParams,
}: {
  searchParams: Promise<{
    grupo?: string;
    materialId?: string;
    itemId?: string;
    msg?: string;
    erro?: string;
    inventarioEncerrado?: string;
  }>;
}) {
  const sp = await searchParams;
  const s = await exigirPermissao("estoque.consultar");
  const empresaId = s.empresa.id;
  const podeMovimentar = temPermissao(s, "estoque.movimentar");
  const podeInventariar = temPermissao(s, "estoque.ajustar");
  const grupoAtivo = grupoDaQuery(sp.grupo);
  const materialSelecionado = Number(sp.materialId);
  const itemSelecionado = Number(sp.itemId);
  const materialIdOk = Number.isInteger(materialSelecionado) && materialSelecionado > 0
    ? materialSelecionado
    : null;
  const itemIdOk = Number.isInteger(itemSelecionado) && itemSelecionado > 0
    ? itemSelecionado
    : null;

  const [
    totalSaldosGerenciais,
    totalMovGerenciais,
    insumosCadastro,
    comerciaisCadastro,
    graficosCadastro,
    saldosInsumo,
    saldosComercial,
    saldosGrafico,
    ledgerGerencialMisto,
    ledgerFiscalMisto,
    listaInsumos,
    listaComerciais,
    listaGraficosTodos,
  ] = await Promise.all([
    db.select({ total: count() }).from(estoqueGerencialSaldos).where(eq(estoqueGerencialSaldos.empresaId, empresaId)),
    db.select({ total: count() }).from(estoqueGerencialMovimentos).where(eq(estoqueGerencialMovimentos.empresaId, empresaId)),
    db.select({ total: count() }).from(materiais).where(eq(materiais.empresaId, empresaId)),
    db.select({ total: count() }).from(itens).where(and(eq(itens.empresaId, empresaId), eq(itens.produtoRevenda, true))),
    db.select({ total: count() }).from(itens).where(and(eq(itens.empresaId, empresaId), eq(itens.produtoRevenda, false))),
    db.select({ total: count() }).from(estoqueGerencialSaldos).where(and(
      eq(estoqueGerencialSaldos.empresaId, empresaId),
      eq(estoqueGerencialSaldos.grupoCatalogo, "insumo"),
    )),
    db.select({ total: count() }).from(estoqueGerencialSaldos).where(and(
      eq(estoqueGerencialSaldos.empresaId, empresaId),
      eq(estoqueGerencialSaldos.grupoCatalogo, "produto_comercial"),
    )),
    db.select({ total: count() }).from(estoqueGerencialSaldos).where(and(
      eq(estoqueGerencialSaldos.empresaId, empresaId),
      eq(estoqueGerencialSaldos.grupoCatalogo, "produto_grafico"),
    )),
    db.select({ total: count() }).from(estoqueSaldos).where(and(
      eq(estoqueSaldos.empresaId, empresaId),
      eq(estoqueSaldos.contexto, "gerencial"),
    )),
    db.select({ total: count() }).from(estoqueSaldos).where(and(
      eq(estoqueSaldos.empresaId, empresaId),
      eq(estoqueSaldos.contexto, "fiscal"),
    )),
    db.select({
      id: materiais.id,
      codigo: materiais.codigo,
      nome: materiais.nome,
      unidade: materiais.unidade,
      ativo: materiais.ativo,
    }).from(materiais).where(eq(materiais.empresaId, empresaId)).orderBy(materiais.nome),
    db.select({
      id: itens.id,
      codigo: itens.codigo,
      nome: itens.nome,
      unidade: itens.unidadeComercial,
      ativo: itens.ativo,
    }).from(itens).where(and(
      eq(itens.empresaId, empresaId),
      eq(itens.produtoRevenda, true),
    )).orderBy(itens.nome),
    db.select({
      id: itens.id,
      codigo: itens.codigo,
      nome: itens.nome,
      unidade: itens.unidadeComercial,
      ativo: itens.ativo,
      tipo: itens.tipo,
    }).from(itens).where(and(
      eq(itens.empresaId, empresaId),
      eq(itens.produtoRevenda, false),
    )).orderBy(itens.nome),
  ]);

  const listaGraficosFisicos = listaGraficosTodos.filter((i) => !ehTipoServicoGrafico(i.tipo));
  const listaServicosGraficos = listaGraficosTodos.filter((i) => ehTipoServicoGrafico(i.tipo));

  const grupos = montarResumoGrupos({
    insumosCadastro: Number(insumosCadastro[0]?.total ?? 0),
    comerciaisCadastro: Number(comerciaisCadastro[0]?.total ?? 0),
    graficosCadastro: Number(graficosCadastro[0]?.total ?? 0),
    saldosInsumo: Number(saldosInsumo[0]?.total ?? 0),
    saldosComercial: Number(saldosComercial[0]?.total ?? 0),
    saldosGrafico: Number(saldosGrafico[0]?.total ?? 0),
  });

  const [saldoInsumo] = materialIdOk
    ? await db.select({
      saldo: estoqueGerencialSaldos.saldo,
      saldoReservado: estoqueGerencialSaldos.saldoReservado,
    }).from(estoqueGerencialSaldos).where(and(
      eq(estoqueGerencialSaldos.empresaId, empresaId),
      eq(estoqueGerencialSaldos.grupoCatalogo, "insumo"),
      eq(estoqueGerencialSaldos.materialId, materialIdOk),
    )).limit(1)
    : [];

  const grupoSaldoItem = grupoAtivo === "produto_grafico" ? "produto_grafico" : "produto_comercial";
  const [saldoItem] = itemIdOk && (grupoAtivo === "produto_comercial" || grupoAtivo === "produto_grafico")
    ? await db.select({
      saldo: estoqueGerencialSaldos.saldo,
      saldoReservado: estoqueGerencialSaldos.saldoReservado,
    }).from(estoqueGerencialSaldos).where(and(
      eq(estoqueGerencialSaldos.empresaId, empresaId),
      eq(estoqueGerencialSaldos.grupoCatalogo, grupoSaldoItem),
      eq(estoqueGerencialSaldos.itemId, itemIdOk),
    )).limit(1)
    : [];

  const historicoInsumo = materialIdOk
    ? await db.select({
      id: estoqueGerencialMovimentos.id,
      tipoMovimento: estoqueGerencialMovimentos.tipoMovimento,
      quantidade: estoqueGerencialMovimentos.quantidade,
      saldoAnterior: estoqueGerencialMovimentos.saldoAnterior,
      saldoApos: estoqueGerencialMovimentos.saldoApos,
      motivo: estoqueGerencialMovimentos.motivo,
      payloadCanonico: estoqueGerencialMovimentos.payloadCanonico,
      criadoEm: estoqueGerencialMovimentos.criadoEm,
    }).from(estoqueGerencialMovimentos).where(and(
      eq(estoqueGerencialMovimentos.empresaId, empresaId),
      eq(estoqueGerencialMovimentos.grupoCatalogo, "insumo"),
      eq(estoqueGerencialMovimentos.materialId, materialIdOk),
    )).orderBy(desc(estoqueGerencialMovimentos.id)).limit(40)
    : [];

  const historicoComercial = itemIdOk && grupoAtivo === "produto_comercial"
    ? await db.select({
      id: estoqueGerencialMovimentos.id,
      tipoMovimento: estoqueGerencialMovimentos.tipoMovimento,
      quantidade: estoqueGerencialMovimentos.quantidade,
      saldoAnterior: estoqueGerencialMovimentos.saldoAnterior,
      saldoApos: estoqueGerencialMovimentos.saldoApos,
      motivo: estoqueGerencialMovimentos.motivo,
      criadoEm: estoqueGerencialMovimentos.criadoEm,
    }).from(estoqueGerencialMovimentos).where(and(
      eq(estoqueGerencialMovimentos.empresaId, empresaId),
      eq(estoqueGerencialMovimentos.grupoCatalogo, "produto_comercial"),
      eq(estoqueGerencialMovimentos.itemId, itemIdOk),
    )).orderBy(desc(estoqueGerencialMovimentos.id)).limit(40)
    : [];

  const historicoGrafico = itemIdOk && grupoAtivo === "produto_grafico"
    ? await db.select({
      id: estoqueGerencialMovimentos.id,
      tipoMovimento: estoqueGerencialMovimentos.tipoMovimento,
      quantidade: estoqueGerencialMovimentos.quantidade,
      saldoAnterior: estoqueGerencialMovimentos.saldoAnterior,
      saldoApos: estoqueGerencialMovimentos.saldoApos,
      motivo: estoqueGerencialMovimentos.motivo,
      criadoEm: estoqueGerencialMovimentos.criadoEm,
    }).from(estoqueGerencialMovimentos).where(and(
      eq(estoqueGerencialMovimentos.empresaId, empresaId),
      eq(estoqueGerencialMovimentos.grupoCatalogo, "produto_grafico"),
      eq(estoqueGerencialMovimentos.itemId, itemIdOk),
    )).orderBy(desc(estoqueGerencialMovimentos.id)).limit(40)
    : [];

  const linhasSaldos = await db.select({
    id: estoqueGerencialSaldos.id,
    grupoCatalogo: estoqueGerencialSaldos.grupoCatalogo,
    materialId: estoqueGerencialSaldos.materialId,
    itemId: estoqueGerencialSaldos.itemId,
    saldo: estoqueGerencialSaldos.saldo,
    saldoReservado: estoqueGerencialSaldos.saldoReservado,
    custoMedio: estoqueGerencialSaldos.custoMedio,
    materialNome: materiais.nome,
    materialCodigo: materiais.codigo,
    itemNome: itens.nome,
    itemCodigo: itens.codigo,
  })
    .from(estoqueGerencialSaldos)
    .leftJoin(materiais, eq(estoqueGerencialSaldos.materialId, materiais.id))
    .leftJoin(itens, eq(estoqueGerencialSaldos.itemId, itens.id))
    .where(eq(estoqueGerencialSaldos.empresaId, empresaId))
    .orderBy(sql`${estoqueGerencialSaldos.id} desc`)
    .limit(30);

  const materialAtual = listaInsumos.find((m) => m.id === materialIdOk);
  const comercialAtual = listaComerciais.find((i) => i.id === itemIdOk);
  const graficoAtual = listaGraficosFisicos.find((i) => i.id === itemIdOk);
  const graficoServicoSelecionado = listaServicosGraficos.find((i) => i.id === itemIdOk);
  const nSaldos = Number(totalSaldosGerenciais[0]?.total ?? 0);
  const nMov = Number(totalMovGerenciais[0]?.total ?? 0);
  const chaveForm = randomUUID();
  const saldoComercial = grupoAtivo === "produto_comercial" ? saldoItem : undefined;
  const saldoGrafico = grupoAtivo === "produto_grafico" ? saldoItem : undefined;

  return (
    <>
      <PageHeader
        titulo="Estoque gerencial"
        subtitulo="Estrutura própria, independente do estoque fiscal e do ledger misto 2F/2J"
        acoes={
          <div className="flex flex-wrap gap-2">
            <Link href="/insumos" className={btn.secondary}>Insumos</Link>
            <Link href="/produtos-comerciais" className={btn.secondary}>Comerciais</Link>
            <Link href="/produtos-servicos-graficos" className={btn.secondary}>Gráficos</Link>
          </div>
        }
      />

      <Flash msg={sp.msg} erro={sp.erro} />

      <AreaIntro
        finalidade="Base do Estoque Gerencial: saldos e movimentos em tabelas exclusivas (estoque_gerencial_saldos / estoque_gerencial_movimentos). Não depende de documentos fiscais, naturezaFiscal, F12 nem saldo fiscal. Identidade = empresa + grupo de catálogo + entidade."
        fronteiras={[
          "Não mistura saldo gerencial com saldo fiscal.",
          "Não copia materiais.saldo, itens.saldo_estoque nem estoque_saldos.",
          "Sprint 6–8: entrada e saída gerenciais para Insumos, Comerciais e Produtos gráficos físicos; Sprint 9: inventário físico de insumos.",
          "Serviços gráficos, reservas, PDV e fiscal permanecem fora deste escopo.",
        ]}
      />

      <AreaResumo>
        <Stat rotulo="Saldos gerenciais (próprios)" valor={nSaldos} detalhe="estoque_gerencial_saldos" />
        <Stat rotulo="Movimentos gerenciais" valor={nMov} detalhe="estoque_gerencial_movimentos" />
        <Stat
          rotulo="Ledger misto (só referência)"
          valor={`${Number(ledgerGerencialMisto[0]?.total ?? 0)} / ${Number(ledgerFiscalMisto[0]?.total ?? 0)}`}
          detalhe="gerencial / fiscal em estoque_saldos — não operados aqui"
        />
        <Stat
          rotulo="Cadastros nos 3 grupos"
          valor={grupos.reduce((acc, g) => acc + g.cadastros, 0)}
          detalhe="Insumos + comerciais + gráficos"
        />
      </AreaResumo>

      <section className="mb-6 rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Grupos de catálogo suportados</h2>
        </header>
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          {grupos.map((g) => (
            <div
              key={g.grupo}
              className={`rounded-lg border p-4 ${g.grupo === grupoAtivo ? "border-indigo-300 bg-indigo-50/60" : "border-slate-100 bg-slate-50/80"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">{g.label}</p>
                <Badge cor="bg-indigo-100 text-indigo-800">{g.grupo}</Badge>
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">{g.cadastros}</p>
              <p className="text-xs text-slate-500">cadastros na empresa</p>
              <p className="mt-2 text-sm text-slate-600">
                Saldos gerenciais: <strong className="tabular-nums">{g.saldos}</strong>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={g.hrefCatalogo} className={btn.small}>Cadastro</Link>
                <Link href={`/estoque-gerencial?grupo=${g.grupo}`} className={btn.smallPrimary}>Movimentar</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {(grupoAtivo === "insumo" || !sp.grupo) && (
        <Card titulo="Movimentação gerencial de insumos" className="mb-6">
          <p className="mb-4 text-sm text-slate-600">
            Operação <strong>somente gerencial</strong>. Não altera <code className="text-xs">materiais.saldo</code>, estoque fiscal nem o ledger 2F/2J.
          </p>

          <form method="get" className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
            <input type="hidden" name="grupo" value="insumo" />
            <Field rotulo="Insumo">
              <select name="materialId" defaultValue={materialIdOk ?? ""} className={input} required>
                <option value="">Selecione um insumo…</option>
                {listaInsumos.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.ativo}>
                    {m.codigo} — {m.nome} ({m.unidade}){m.ativo ? "" : " [inativo]"}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-end">
              <button type="submit" className={btn.secondary}>Consultar saldo</button>
            </div>
          </form>

          {materialAtual && (
            <div className="mb-5 grid gap-3 rounded-lg border border-slate-100 bg-slate-50 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Insumo</p>
                <p className="text-sm font-medium text-slate-900">{materialAtual.codigo} — {materialAtual.nome}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Saldo gerencial</p>
                <p className="text-lg font-semibold tabular-nums text-slate-900">
                  {fmtNum(Number(saldoInsumo?.saldo ?? 0), 4)} {materialAtual.unidade}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reservado</p>
                <p className="text-sm tabular-nums text-slate-700">
                  {fmtNum(Number(saldoInsumo?.saldoReservado ?? 0), 4)}
                </p>
              </div>
            </div>
          )}

          {materialAtual && podeMovimentar && materialAtual.ativo && (
            <form action={movimentarInsumoGerencialAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <input type="hidden" name="materialId" value={materialAtual.id} />
              <input type="hidden" name="chaveIdempotencia" value={chaveForm} />
              <Field rotulo="Tipo">
                <select name="tipoMovimento" className={input} defaultValue="entrada" required>
                  <option value="entrada">Entrada gerencial</option>
                  <option value="saida">Saída gerencial</option>
                </select>
              </Field>
              <Field rotulo="Quantidade">
                <input name="quantidade" type="number" step="0.0001" min="0.0001" className={input} required />
              </Field>
              <Field rotulo="Motivo / descrição" className="sm:col-span-2 lg:col-span-2">
                <input name="motivo" className={input} placeholder="Ex.: reposição gerencial, consumo interno" required maxLength={500} />
              </Field>
              <div className="sm:col-span-2 lg:col-span-4">
                <button type="submit" className={btn.primary}>Registrar movimentação gerencial</button>
              </div>
            </form>
          )}

          {materialAtual && podeInventariar && materialAtual.ativo && (
            <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-amber-800">Inventário físico do insumo</h3>
              <InventarioInsumoForm
                action={confirmarInventarioInsumoGerencialAction}
                empresaId={empresaId}
                materialId={materialAtual.id}
                unidade={materialAtual.unidade}
                saldoEsperado={saldoInsumo?.saldo ?? "0.0000"}
                saldoEsperadoFormatado={fmtNum(Number(saldoInsumo?.saldo ?? 0), 4)}
                chaveEncerrada={sp.inventarioEncerrado}
              />
              <script
                dangerouslySetInnerHTML={{
                  __html: `(function(){var esperado=${JSON.stringify(Number(saldoInsumo?.saldo ?? 0))};var input=document.getElementById(${JSON.stringify(`contagem-inventario-${materialAtual.id}`)});var output=document.getElementById(${JSON.stringify(`diferenca-inventario-${materialAtual.id}`)});if(input&&output){var atualizar=function(){var bruto=String(input.value||"").replace(",",".");var contada=Number(bruto);if(!Number.isFinite(contada)||contada<0){output.textContent="Quantidade inválida";return;}var diff=contada-esperado;output.textContent=(diff>0?"+":"")+diff.toFixed(4);};input.addEventListener("input",atualizar);}})();`,
                }}
              />
            </div>
          )}

          {materialAtual && (
            <div className="mt-6">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-600">Histórico gerencial do insumo</h3>
              <p className="mb-3 text-xs text-slate-600">
                “Inventário” registra a contagem física; “ajuste” aplica a correção. Quando há divergência, as duas linhas são a mesma operação: o saldo muda uma única vez. Os saldos anterior e final se repetem para documentar a contagem e a correção, não para somar duas alterações.
              </p>
              <Tabela cabecalho={["Quando", "Movimento", "Qtd. movimento", "Saldo inicial", "Saldo final da operação", "Contagem / diferença", "Motivo"]} vazio={historicoInsumo.length === 0}>
                {historicoInsumo.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2 text-xs text-slate-600">{m.criadoEm?.toLocaleString?.("pt-BR") ?? "—"}</td>
                    <td className="px-4 py-2 text-xs font-medium uppercase">{m.tipoMovimento}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.quantidade), 4)}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.saldoAnterior), 4)}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.saldoApos), 4)}</td>
                    <td className="px-4 py-2 text-xs tabular-nums">
                      {(() => {
                        try {
                          const p = JSON.parse(m.payloadCanonico);
                          if (p.tipo === "inventario") {
                            return `Contagem física ${fmtNum(Number(p.contagem), 4)} / diferença ${p.diferenca ?? "0.0000"}`;
                          }
                          if (p.tipo === "ajuste") {
                            return `Correção aplicada ${p.diferenca ?? "0.0000"} / vinculada à contagem física`;
                          }
                          return "—";
                        } catch {
                          return "—";
                        }
                      })()}
                    </td>
                    <td className="px-4 py-2 text-sm">{m.motivo ?? "—"}</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          )}
        </Card>
      )}

      {grupoAtivo === "produto_comercial" && (
        <Card titulo="Movimentação gerencial de produtos comerciais" className="mb-6">
          <p className="mb-4 text-sm text-slate-600">
            Operação <strong>somente gerencial</strong>. Não altera <code className="text-xs">itens.saldo_estoque</code>, estoque fiscal nem o ledger 2F/2J.
            Apenas itens com <code className="text-xs">produtoRevenda=true</code>.
          </p>

          <form method="get" className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
            <input type="hidden" name="grupo" value="produto_comercial" />
            <Field rotulo="Produto comercial">
              <select name="itemId" defaultValue={itemIdOk ?? ""} className={input} required>
                <option value="">Selecione um produto comercial…</option>
                {listaComerciais.map((i) => (
                  <option key={i.id} value={i.id} disabled={!i.ativo}>
                    {i.codigo} — {i.nome} ({i.unidade}){i.ativo ? "" : " [inativo]"}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-end">
              <button type="submit" className={btn.secondary}>Consultar saldo</button>
            </div>
          </form>

          {comercialAtual && (
            <div className="mb-5 grid gap-3 rounded-lg border border-slate-100 bg-slate-50 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Produto</p>
                <p className="text-sm font-medium text-slate-900">{comercialAtual.codigo} — {comercialAtual.nome}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Saldo gerencial</p>
                <p className="text-lg font-semibold tabular-nums text-slate-900">
                  {fmtNum(Number(saldoComercial?.saldo ?? 0), 4)} {comercialAtual.unidade}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reservado</p>
                <p className="text-sm tabular-nums text-slate-700">
                  {fmtNum(Number(saldoComercial?.saldoReservado ?? 0), 4)}
                </p>
              </div>
            </div>
          )}

          {comercialAtual && podeMovimentar && comercialAtual.ativo && (
            <form action={movimentarComercialGerencialAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <input type="hidden" name="itemId" value={comercialAtual.id} />
              <input type="hidden" name="chaveIdempotencia" value={chaveForm} />
              <Field rotulo="Tipo">
                <select name="tipoMovimento" className={input} defaultValue="entrada" required>
                  <option value="entrada">Entrada gerencial</option>
                  <option value="saida">Saída gerencial</option>
                </select>
              </Field>
              <Field rotulo="Quantidade">
                <input name="quantidade" type="number" step="0.0001" min="0.0001" className={input} required />
              </Field>
              <Field rotulo="Motivo / descrição" className="sm:col-span-2 lg:col-span-2">
                <input name="motivo" className={input} placeholder="Ex.: reposição de revenda, baixa interna" required maxLength={500} />
              </Field>
              <div className="sm:col-span-2 lg:col-span-4">
                <button type="submit" className={btn.primary}>Registrar movimentação gerencial</button>
              </div>
            </form>
          )}

          {comercialAtual && !podeMovimentar && (
            <p className="text-sm text-amber-700">Sem permissão <code>estoque.movimentar</code> para registrar movimentos.</p>
          )}

          {comercialAtual && (
            <div className="mt-6">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-600">Histórico gerencial do produto</h3>
              <Tabela cabecalho={["Quando", "Tipo", "Qtd", "Saldo ant.", "Saldo após", "Motivo"]} vazio={historicoComercial.length === 0}>
                {historicoComercial.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2 text-xs text-slate-600">{m.criadoEm?.toLocaleString?.("pt-BR") ?? "—"}</td>
                    <td className="px-4 py-2 text-xs font-medium uppercase">{m.tipoMovimento}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.quantidade), 4)}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.saldoAnterior), 4)}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.saldoApos), 4)}</td>
                    <td className="px-4 py-2 text-sm">{m.motivo ?? "—"}</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          )}
        </Card>
      )}

      {grupoAtivo === "produto_grafico" && (
        <Card titulo="Movimentação gerencial de produtos gráficos físicos" className="mb-6">
          <p className="mb-4 text-sm text-slate-600">
            Operação <strong>somente gerencial</strong>. Não altera <code className="text-xs">itens.saldo_estoque</code>, estoque fiscal nem o ledger 2F/2J.
            Apenas itens com <code className="text-xs">produtoRevenda=false</code> e tipo físico (exclui <code className="text-xs">servico</code> / <code className="text-xs">servico_impressao</code>).
          </p>

          <form method="get" className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
            <input type="hidden" name="grupo" value="produto_grafico" />
            <Field rotulo="Produto gráfico físico">
              <select name="itemId" defaultValue={graficoAtual?.id ?? ""} className={input} required>
                <option value="">Selecione um produto gráfico físico…</option>
                {listaGraficosFisicos.map((i) => (
                  <option key={i.id} value={i.id} disabled={!i.ativo}>
                    {i.codigo} — {i.nome} ({i.unidade}){i.ativo ? "" : " [inativo]"}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-end">
              <button type="submit" className={btn.secondary}>Consultar saldo</button>
            </div>
          </form>

          {listaServicosGraficos.length > 0 && (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Serviços gráficos não entram nesta lista de movimentação física
              ({listaServicosGraficos.map((s) => s.codigo).join(", ")}). Cadastro em{" "}
              <Link href="/produtos-servicos-graficos" className="underline">/produtos-servicos-graficos</Link>.
            </p>
          )}

          {graficoServicoSelecionado && !graficoAtual && (
            <p className="mb-4 text-sm text-rose-700">
              O item selecionado ({graficoServicoSelecionado.codigo}) é serviço gráfico e não pode receber movimentação de estoque físico.
            </p>
          )}

          {graficoAtual && (
            <div className="mb-5 grid gap-3 rounded-lg border border-slate-100 bg-slate-50 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Produto</p>
                <p className="text-sm font-medium text-slate-900">{graficoAtual.codigo} — {graficoAtual.nome}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Saldo gerencial</p>
                <p className="text-lg font-semibold tabular-nums text-slate-900">
                  {fmtNum(Number(saldoGrafico?.saldo ?? 0), 4)} {graficoAtual.unidade}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reservado</p>
                <p className="text-sm tabular-nums text-slate-700">
                  {fmtNum(Number(saldoGrafico?.saldoReservado ?? 0), 4)}
                </p>
              </div>
            </div>
          )}

          {graficoAtual && podeMovimentar && graficoAtual.ativo && (
            <form action={movimentarGraficoGerencialAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <input type="hidden" name="itemId" value={graficoAtual.id} />
              <input type="hidden" name="chaveIdempotencia" value={chaveForm} />
              <Field rotulo="Tipo">
                <select name="tipoMovimento" className={input} defaultValue="entrada" required>
                  <option value="entrada">Entrada gerencial</option>
                  <option value="saida">Saída gerencial</option>
                </select>
              </Field>
              <Field rotulo="Quantidade">
                <input name="quantidade" type="number" step="0.0001" min="0.0001" className={input} required />
              </Field>
              <Field rotulo="Motivo / descrição" className="sm:col-span-2 lg:col-span-2">
                <input name="motivo" className={input} placeholder="Ex.: produção interna, baixa de amostra" required maxLength={500} />
              </Field>
              <div className="sm:col-span-2 lg:col-span-4">
                <button type="submit" className={btn.primary}>Registrar movimentação gerencial</button>
              </div>
            </form>
          )}

          {graficoAtual && !podeMovimentar && (
            <p className="text-sm text-amber-700">Sem permissão <code>estoque.movimentar</code> para registrar movimentos.</p>
          )}

          {graficoAtual && (
            <div className="mt-6">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-600">Histórico gerencial do produto gráfico</h3>
              <Tabela cabecalho={["Quando", "Tipo", "Qtd", "Saldo ant.", "Saldo após", "Motivo"]} vazio={historicoGrafico.length === 0}>
                {historicoGrafico.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2 text-xs text-slate-600">{m.criadoEm?.toLocaleString?.("pt-BR") ?? "—"}</td>
                    <td className="px-4 py-2 text-xs font-medium uppercase">{m.tipoMovimento}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.quantidade), 4)}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.saldoAnterior), 4)}</td>
                    <td className="px-4 py-2 text-sm tabular-nums">{fmtNum(Number(m.saldoApos), 4)}</td>
                    <td className="px-4 py-2 text-sm">{m.motivo ?? "—"}</td>
                  </tr>
                ))}
              </Tabela>
            </div>
          )}
        </Card>
      )}

      <div className="mb-6">
        <AreaRecursos
          recursos={[
            {
              titulo: "Estrutura própria de saldos e movimentos",
              descricao: "Tabelas estoque_gerencial_* criadas e isoladas por empresa.",
              status: "disponivel",
            },
            {
              titulo: "Entrada e saída gerencial de insumos",
              descricao: "Fluxo vertical Sprint 6 preservado.",
              status: "disponivel",
              href: "/estoque-gerencial?grupo=insumo",
              acao: "Abrir insumos",
            },
            {
              titulo: "Entrada e saída gerencial de produtos comerciais",
              descricao: "Sprint 7: somente itens com produtoRevenda=true em estoque_gerencial_*.",
              status: "disponivel",
              href: "/estoque-gerencial?grupo=produto_comercial",
              acao: "Abrir comerciais",
            },
            {
              titulo: "Entrada e saída gerencial de produtos gráficos físicos",
              descricao: "Sprint 8: produtoRevenda=false e tipo físico; serviços excluídos via itens.tipo.",
              status: "disponivel",
              href: "/estoque-gerencial?grupo=produto_grafico",
              acao: "Abrir gráficos",
            },
            {
              titulo: "Inventário, reservas, compras, PDV, serviços e fiscal",
              descricao: "Sprints posteriores. Ledger 2F–2K e saldos legados permanecem intactos.",
              status: "pendente",
            },
            {
              titulo: "Estoque legado",
              descricao: "UI antiga — não é a fonte desta tela.",
              status: "parcial",
              href: "/estoque",
              acao: "Abrir estoque legado",
            },
          ]}
        />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Saldos na estrutura gerencial própria</h2>
          <Badge cor="bg-emerald-100 text-emerald-800">estoque_gerencial_saldos</Badge>
        </header>
        <div className="p-5">
          <Tabela cabecalho={["Grupo", "Referência", "Saldo", "Reservado", "Custo médio"]} vazio={linhasSaldos.length === 0}>
            {linhasSaldos.map((linha) => {
              const grupo = linha.grupoCatalogo as keyof typeof LABEL_GRUPO_GERENCIAL;
              const ref = linha.materialNome
                ? `${linha.materialCodigo ?? ""} ${linha.materialNome}`.trim()
                : linha.itemNome
                  ? `${linha.itemCodigo ?? ""} ${linha.itemNome}`.trim()
                  : (linha.materialId ? `Material #${linha.materialId}` : `Item #${linha.itemId}`);
              const href = linha.materialId
                ? `/estoque-gerencial?grupo=insumo&materialId=${linha.materialId}`
                : linha.itemId
                  ? `/estoque-gerencial?grupo=${linha.grupoCatalogo}&itemId=${linha.itemId}`
                  : null;
              return (
                <tr key={linha.id}>
                  <td className="px-4 py-2 text-xs">{LABEL_GRUPO_GERENCIAL[grupo] ?? linha.grupoCatalogo}</td>
                  <td className="px-4 py-2 text-sm font-medium">
                    {href ? (
                      <Link href={href} className="text-indigo-700 hover:underline">{ref}</Link>
                    ) : ref}
                  </td>
                  <td className="px-4 py-2 text-sm">{fmtNum(Number(linha.saldo), 4)}</td>
                  <td className="px-4 py-2 text-sm">{fmtNum(Number(linha.saldoReservado), 4)}</td>
                  <td className="px-4 py-2 text-sm">{fmtNum(Number(linha.custoMedio), 4)}</td>
                </tr>
              );
            })}
          </Tabela>
          {linhasSaldos.length === 0 && (
            <p className="mt-3 text-sm text-slate-500">
              Nenhum saldo gerencial próprio para esta empresa. Esperado até haver movimentação explícita: nenhum saldo legado foi migrado nem classificado automaticamente.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
