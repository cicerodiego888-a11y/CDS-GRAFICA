
import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clientes, ordensProducao, pedidos, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Flash, PageHeader } from "@/components/ui";
import { ETAPAS_PRODUCAO_PADRAO, fmtData, hojeISO } from "@/lib/utils";
import { moverEtapaAction } from "./actions";

export const dynamic = "force-dynamic";

const estilosEtapa = [
  {
    faixa: "border-t-blue-500",
    titulo: "text-blue-700",
    contador: "bg-blue-100 text-blue-700",
    fundo: "bg-blue-50/70",
  },
  {
    faixa: "border-t-violet-500",
    titulo: "text-violet-700",
    contador: "bg-violet-100 text-violet-700",
    fundo: "bg-violet-50/70",
  },
  {
    faixa: "border-t-amber-500",
    titulo: "text-amber-700",
    contador: "bg-amber-100 text-amber-700",
    fundo: "bg-amber-50/70",
  },
  {
    faixa: "border-t-indigo-500",
    titulo: "text-indigo-700",
    contador: "bg-indigo-100 text-indigo-700",
    fundo: "bg-indigo-50/70",
  },
  {
    faixa: "border-t-emerald-500",
    titulo: "text-emerald-700",
    contador: "bg-emerald-100 text-emerald-700",
    fundo: "bg-emerald-50/70",
  },
];

const prioridades: Record<
  string,
  { nome: string; cor: string; borda: string }
> = {
  urgente: {
    nome: "Urgente",
    cor: "bg-red-100 text-red-700",
    borda: "border-l-red-500",
  },
  alta: {
    nome: "Alta",
    cor: "bg-amber-100 text-amber-700",
    borda: "border-l-amber-500",
  },
  normal: {
    nome: "Normal",
    cor: "bg-indigo-100 text-indigo-700",
    borda: "border-l-indigo-400",
  },
  baixa: {
    nome: "Baixa",
    cor: "bg-slate-100 text-slate-600",
    borda: "border-l-slate-300",
  },
};

export default async function ProducaoPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; erro?: string }>;
}) {
  const s = await exigirSessao();
  const { msg, erro } = await searchParams;

  const etapas = s.empresa.config.etapasProducao?.length
    ? s.empresa.config.etapasProducao
    : ETAPAS_PRODUCAO_PADRAO;

  const ops = await db
    .select({
      op: ordensProducao,
      p: pedidos,
      cliente: clientes.nome,
      resp: usuarios.nome,
    })
    .from(ordensProducao)
    .innerJoin(pedidos, eq(ordensProducao.pedidoId, pedidos.id))
    .innerJoin(clientes, eq(pedidos.clienteId, clientes.id))
    .leftJoin(usuarios, eq(ordensProducao.responsavelId, usuarios.id))
    .where(
      and(
        eq(ordensProducao.empresaId, s.empresa.id),
        inArray(ordensProducao.status, [
          "fila",
          "em_andamento",
          "pausada",
          "concluida",
        ]),
        inArray(pedidos.status, [
          "aberto",
          "aguardando_pagamento",
          "aguardando_material",
          "aguardando_arte",
          "liberado_producao",
          "em_producao",
          "em_acabamento",
          "em_conferencia",
          "pronto",
        ])
      )
    )
    .orderBy(asc(ordensProducao.prazo), asc(ordensProducao.numero));

  const hoje = hojeISO();
  const pode = temPermissao(s, "producao.iniciar");

  const ativas = ops.filter((o) => o.op.status !== "concluida");
  const atrasadas = ativas.filter(
    (o) => o.op.prazo && o.op.prazo < hoje
  );
  const urgentes = ativas.filter(
    (o) => o.op.prioridade === "urgente"
  );

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Controle de produção"
        subtitulo="Acompanhe e gerencie as ordens de produção em cada etapa."
      />

      <Flash msg={msg} erro={erro} />

      {/* Indicadores */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              OPs no quadro
            </span>
            <span className="rounded-lg bg-indigo-50 p-2 text-lg">▤</span>
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-800">
            {ops.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Total de ordens exibidas
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              Em andamento
            </span>
            <span className="rounded-lg bg-blue-50 p-2 text-lg">⚙</span>
          </div>
          <p className="mt-3 text-3xl font-bold text-blue-700">
            {ativas.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Ordens ainda não concluídas
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              Atrasadas
            </span>
            <span className="rounded-lg bg-red-50 p-2 text-lg">◷</span>
          </div>
          <p className="mt-3 text-3xl font-bold text-red-600">
            {atrasadas.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Precisam de atenção
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">
              Prioridade urgente
            </span>
            <span className="rounded-lg bg-amber-50 p-2 text-lg">⚑</span>
          </div>
          <p className="mt-3 text-3xl font-bold text-amber-600">
            {urgentes.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Ordens de prioridade máxima
          </p>
        </div>
      </section>

      {/* Cabeçalho do quadro */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-800">
              Quadro Kanban
            </h2>
            <p className="text-sm text-slate-500">
              Ordens organizadas por etapa de produção
            </p>
          </div>

          <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500">
            {etapas.length} etapas configuradas
          </span>
        </div>

        {/* Colunas */}
        <div className="flex items-start gap-4 overflow-x-auto pb-5">
          {etapas.map((etapa, idx) => {
            const cards = ops.filter(
              (o) => o.op.etapaAtual === etapa
            );

            const estilo = estilosEtapa[idx % estilosEtapa.length];

            return (
              <div
                key={etapa}
                className={`w-[310px] min-w-[310px] shrink-0 overflow-hidden rounded-xl border border-slate-200 border-t-4 bg-slate-100/80 shadow-sm ${estilo.faixa}`}
              >
                {/* Cabeçalho da coluna */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Etapa {String(idx + 1).padStart(2, "0")}
                    </p>
                    <h3 className={`mt-0.5 truncate text-sm font-bold ${estilo.titulo}`}>
                      {etapa}
                    </h3>
                  </div>

                  <span
                    className={`flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-bold ${estilo.contador}`}
                  >
                    {cards.length}
                  </span>
                </div>

                {/* Cartões */}
                <div className={`min-h-[180px] space-y-3 p-3 ${estilo.fundo}`}>
                  {cards.length === 0 && (
                    <div className="flex min-h-[150px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white/70 p-4 text-center">
                      <span className="text-2xl text-slate-300">▤</span>
                      <p className="mt-2 text-xs font-medium text-slate-400">
                        Nenhuma OP nesta etapa
                      </p>
                    </div>
                  )}

                  {cards.map(({ op, p, cliente, resp }) => {
                    const atrasada = Boolean(
                      op.prazo &&
                      op.prazo < hoje &&
                      op.status !== "concluida"
                    );

                    const bloqueado =
                      ["aberto", "aguardando_pagamento"].includes(p.status) &&
                      op.status === "fila";

                    const prioridade =
                      prioridades[op.prioridade] ?? prioridades.normal;

                    return (
                      <article
                        key={op.id}
                        className={`group rounded-xl border border-slate-200 border-l-4 bg-white p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${prioridade.borda}`}
                      >
                        {/* Número e prioridade */}
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/producao/${op.id}`}
                            className="text-sm font-extrabold text-slate-800 transition hover:text-indigo-600"
                          >
                            OP #{op.numero}
                          </Link>

                          <span
                            className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${prioridade.cor}`}
                          >
                            {prioridade.nome}
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-slate-400">
                          Pedido #{p.numero}
                        </p>

                        {/* Cliente */}
                        <div className="mt-3 border-t border-slate-100 pt-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Cliente
                          </p>
                          <p className="mt-1 truncate text-sm font-semibold text-slate-700">
                            {cliente}
                          </p>
                        </div>

                        {/* Prazo */}
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500">
                            Prazo de entrega
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              atrasada
                                ? "text-red-600"
                                : "text-slate-700"
                            }`}
                          >
                            {fmtData(op.prazo)}
                          </span>
                        </div>

                        {atrasada && (
                          <div className="mt-2 rounded-lg bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700">
                            ⚠ Esta ordem está atrasada
                          </div>
                        )}

                        {/* Responsável */}
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500">
                            Responsável
                          </span>
                          <span className="truncate text-xs font-medium text-slate-700">
                            {resp ?? "Não definido"}
                          </span>
                        </div>

                        {!p.arteAprovada && (
                          <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-700">
                            Arte pendente de aprovação
                          </div>
                        )}

                        {bloqueado && (
                          <div className="mt-2 rounded-lg bg-orange-50 px-2.5 py-2 text-xs text-orange-700">
                            Aguardando liberação comercial/pagamento
                          </div>
                        )}

                        {op.status === "pausada" && (
                          <div className="mt-2">
                            <Badge cor="bg-amber-100 text-amber-700">
                              Produção pausada
                            </Badge>
                          </div>
                        )}

                        {op.status === "concluida" && (
                          <div className="mt-2">
                            <Badge cor="bg-emerald-100 text-emerald-700">
                              Concluída
                            </Badge>
                          </div>
                        )}

                        {/* Movimentação */}
                        {pode && op.status !== "concluida" && (
                          <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                            {idx > 0 && (
                              <form
                                action={moverEtapaAction}
                                className="flex-1"
                              >
                                <input
                                  type="hidden"
                                  name="opId"
                                  value={op.id}
                                />
                                <input
                                  type="hidden"
                                  name="direcao"
                                  value="voltar"
                                />
                                <button
                                  type="submit"
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                                >
                                  ← Voltar
                                </button>
                              </form>
                            )}

                            {idx < etapas.length - 1 && (
                              <form
                                action={moverEtapaAction}
                                className="flex-1"
                              >
                                <input
                                  type="hidden"
                                  name="opId"
                                  value={op.id}
                                />
                                <input
                                  type="hidden"
                                  name="direcao"
                                  value="avancar"
                                />
                                {op.status === "fila" && idx === 0 && (
                                  <select name="contexto" required className="mb-2 w-full rounded-lg border border-slate-200 px-2 py-1 text-xs">
                                    <option value="">Contexto do estoque</option>
                                    <option value="fiscal">Fiscal</option>
                                    <option value="gerencial">Gerencial</option>
                                  </select>
                                )}
                                <button
                                  type="submit"
                                  className="w-full rounded-lg bg-indigo-600 px-2 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                                >
                                  {idx === 0 ? "Iniciar →" : "Avançar →"}
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
