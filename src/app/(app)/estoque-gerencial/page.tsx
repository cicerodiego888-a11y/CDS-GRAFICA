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
import { LABEL_GRUPO_GERENCIAL, montarResumoGrupos } from "@/lib/estoque-gerencial";
import { AreaIntro, AreaRecursos, AreaResumo } from "@/components/area-modulo";
import { Badge, Card, Field, Flash, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { fmtNum } from "@/lib/utils";
import { movimentarInsumoGerencialAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function EstoqueGerencialPage({
  searchParams,
}: {
  searchParams: Promise<{ grupo?: string; materialId?: string; msg?: string; erro?: string }>;
}) {
  const sp = await searchParams;
  const s = await exigirPermissao("estoque.consultar");
  const empresaId = s.empresa.id;
  const podeMovimentar = temPermissao(s, "estoque.movimentar");
  const grupoAtivo = "insumo";
  const materialSelecionado = Number(sp.materialId);
  const materialIdOk = Number.isInteger(materialSelecionado) && materialSelecionado > 0
    ? materialSelecionado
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
  ]);

  const grupos = montarResumoGrupos({
    insumosCadastro: Number(insumosCadastro[0]?.total ?? 0),
    comerciaisCadastro: Number(comerciaisCadastro[0]?.total ?? 0),
    graficosCadastro: Number(graficosCadastro[0]?.total ?? 0),
    saldosInsumo: Number(saldosInsumo[0]?.total ?? 0),
    saldosComercial: Number(saldosComercial[0]?.total ?? 0),
    saldosGrafico: Number(saldosGrafico[0]?.total ?? 0),
  });

  const [saldoSelecionado] = materialIdOk
    ? await db.select({
      saldo: estoqueGerencialSaldos.saldo,
      saldoReservado: estoqueGerencialSaldos.saldoReservado,
    }).from(estoqueGerencialSaldos).where(and(
      eq(estoqueGerencialSaldos.empresaId, empresaId),
      eq(estoqueGerencialSaldos.grupoCatalogo, "insumo"),
      eq(estoqueGerencialSaldos.materialId, materialIdOk),
    )).limit(1)
    : [];

  const historico = materialIdOk
    ? await db.select({
      id: estoqueGerencialMovimentos.id,
      tipoMovimento: estoqueGerencialMovimentos.tipoMovimento,
      quantidade: estoqueGerencialMovimentos.quantidade,
      saldoAnterior: estoqueGerencialMovimentos.saldoAnterior,
      saldoApos: estoqueGerencialMovimentos.saldoApos,
      motivo: estoqueGerencialMovimentos.motivo,
      criadoEm: estoqueGerencialMovimentos.criadoEm,
      usuarioId: estoqueGerencialMovimentos.usuarioId,
    }).from(estoqueGerencialMovimentos).where(and(
      eq(estoqueGerencialMovimentos.empresaId, empresaId),
      eq(estoqueGerencialMovimentos.grupoCatalogo, "insumo"),
      eq(estoqueGerencialMovimentos.materialId, materialIdOk),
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
  const nSaldos = Number(totalSaldosGerenciais[0]?.total ?? 0);
  const nMov = Number(totalMovGerenciais[0]?.total ?? 0);
  const chaveForm = randomUUID();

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
          "Sprint 6: entrada e saída gerenciais apenas para o grupo Insumos.",
          "Produtos comerciais/gráficos, inventário, reservas, PDV e fiscal permanecem fora desta sprint.",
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
                {g.grupo === "insumo" ? (
                  <Link href="/estoque-gerencial?grupo=insumo" className={btn.smallPrimary}>Movimentar</Link>
                ) : (
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Movimentação pendente</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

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
                {fmtNum(Number(saldoSelecionado?.saldo ?? 0), 4)} {materialAtual.unidade}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reservado</p>
              <p className="text-sm tabular-nums text-slate-700">
                {fmtNum(Number(saldoSelecionado?.saldoReservado ?? 0), 4)}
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

        {materialAtual && !podeMovimentar && (
          <p className="text-sm text-amber-700">Sem permissão <code>estoque.movimentar</code> para registrar movimentos.</p>
        )}

        {materialAtual && (
          <div className="mt-6">
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-600">Histórico gerencial do insumo</h3>
            <Tabela cabecalho={["Quando", "Tipo", "Qtd", "Saldo ant.", "Saldo após", "Motivo"]} vazio={historico.length === 0}>
              {historico.map((m) => (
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
            {historico.length === 0 && (
              <p className="mt-2 text-sm text-slate-500">Nenhum movimento gerencial para este insumo ainda.</p>
            )}
          </div>
        )}
      </Card>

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
              descricao: "Fluxo vertical Sprint 6: atualiza saldo e histórico somente em estoque_gerencial_*.",
              status: "disponivel",
            },
            {
              titulo: "Consulta de saldo e histórico por insumo",
              descricao: "Seleção do material, saldo atual e trilha de movimentos na mesma página.",
              status: "disponivel",
            },
            {
              titulo: "Movimentação de comerciais e gráficos",
              descricao: "Fora desta sprint.",
              status: "pendente",
            },
            {
              titulo: "Inventário, reservas, compras, PDV e fiscal",
              descricao: "Sprints posteriores. Ledger 2F–2K e materiais.saldo permanecem intactos.",
              status: "pendente",
            },
            {
              titulo: "Estoque legado",
              descricao: "UI antiga de materiais — não é a fonte desta tela.",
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
              return (
                <tr key={linha.id}>
                  <td className="px-4 py-2 text-xs">{LABEL_GRUPO_GERENCIAL[grupo] ?? linha.grupoCatalogo}</td>
                  <td className="px-4 py-2 text-sm font-medium">
                    {linha.materialId ? (
                      <Link href={`/estoque-gerencial?grupo=insumo&materialId=${linha.materialId}`} className="text-indigo-700 hover:underline">
                        {ref}
                      </Link>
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
              Nenhum saldo gerencial próprio ainda. Use a movimentação de insumos acima para criar o primeiro saldo.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
