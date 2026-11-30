"use server";

import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { apontamentosProducao, ordensProducao, pedidoHistorico, pedidos } from "@/db/schema";
import { exigirPermissao, exigirSessao, type Sessao } from "@/lib/auth";
import { notificar, registrarAuditoria } from "@/lib/audit";
import { repositorioEstoqueTx } from "@/lib/estoque-operacao-tx";
import { agregarNecessidades, consumirReservasDaOrdem, registrarPerdaProducao, reservarMateriaisDaOrdem, type LinhaFichaProducao } from "@/lib/producao-estoque";
import { ETAPAS_PRODUCAO_PADRAO, mensagemErro, num, str } from "@/lib/utils";

async function opDaEmpresa(id: number, empresaId: number) {
  const [op] = await db.select().from(ordensProducao).where(and(eq(ordensProducao.id, id), eq(ordensProducao.empresaId, empresaId)));
  if (!op) throw new Error("Ordem de produção não encontrada.");
  return op;
}

function statusPedidoPorEtapa(etapa: string, etapas: string[], concluida: boolean) {
  if (concluida) return "pronto";
  const e = etapa.toLowerCase();
  if (e.includes("acabamento") || e.includes("encadern")) return "em_acabamento";
  if (e.includes("confer")) return "em_conferencia";
  if (e.includes("material")) return "aguardando_material";
  if (e.includes("arte")) return "aguardando_arte";
  if (etapas.indexOf(etapa) === etapas.length - 1 && e.includes("pronto")) return "pronto";
  return "em_producao";
}

function sessaoEstoque(s: Sessao) {
  return { usuarioId: s.usuario.id, empresaId: s.empresa.id, permissoes: s.usuario.permissoes };
}

async function necessidadesDaOrdem(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], op: typeof ordensProducao.$inferSelect) {
  const consulta = await tx.execute(sql`
    SELECT m.id AS material_id,
           ft.quantidade::text AS quantidade_ficha,
           COALESCE(ft.perda_percentual, 0)::text AS perda_percentual,
           pi.quantidade::text AS quantidade_item,
           pi.largura::text AS largura,
           pi.altura::text AS altura
    FROM pedido_itens pi
    JOIN ficha_tecnica ft ON ft.item_id = pi.item_id
    JOIN materiais m ON m.id = ft.material_id
    WHERE pi.pedido_id = ${op.pedidoId} AND m.empresa_id = ${op.empresaId}
  `);
  const linhas = (consulta.rows as Array<Record<string, string | number | null>>).map((linha): LinhaFichaProducao => ({
    materialId: Number(linha.material_id),
    quantidadeFicha: String(linha.quantidade_ficha),
    perdaPercentual: String(linha.perda_percentual),
    quantidadeItem: String(linha.quantidade_item),
    largura: linha.largura == null ? null : String(linha.largura),
    altura: linha.altura == null ? null : String(linha.altura),
  }));
  return agregarNecessidades(linhas);
}

export async function moverEtapaAction(fd: FormData) {
  const opId = Number(fd.get("opId"));
  const voltar = str(fd.get("voltar")) ?? "/producao";
  try {
    const s = await exigirPermissao("producao.iniciar");
    const op = await opDaEmpresa(opId, s.empresa.id);
    if (["concluida", "cancelada"].includes(op.status)) throw new Error("Ordem encerrada.");
    const etapas = s.empresa.config.etapasProducao?.length ? s.empresa.config.etapasProducao : ETAPAS_PRODUCAO_PADRAO;
    const destino = String(fd.get("etapa") ?? "");
    const direcao = str(fd.get("direcao"));
    const idx = etapas.indexOf(op.etapaAtual);
    const nova = destino && etapas.includes(destino) ? destino : etapas[Math.min(etapas.length - 1, Math.max(0, idx + (direcao === "voltar" ? -1 : 1)))];
    if (nova === op.etapaAtual) throw new Error("Já está nesta etapa.");
    const [p] = await db.select().from(pedidos).where(eq(pedidos.id, op.pedidoId));
    const primeiraVez = op.status === "fila";
    if (primeiraVez && !["liberado_producao", "em_producao", "em_acabamento", "em_conferencia", "aguardando_material", "aguardando_arte", "aberto"].includes(p.status)) throw new Error(`Pedido ${p.status} não pode entrar em produção.`);
    const ultima = etapas.indexOf(nova) === etapas.length - 1;
    await db.transaction(async (tx) => {
      await tx.update(ordensProducao).set({ etapaAtual: nova, status: ultima ? "concluida" : "em_andamento", iniciadaEm: op.iniciadaEm ?? new Date(), concluidaEm: ultima ? new Date() : null, responsavelId: op.responsavelId ?? s.usuario.id }).where(eq(ordensProducao.id, opId));
      await tx.insert(apontamentosProducao).values({ ordemId: opId, etapa: nova, tipo: "mudanca_etapa", observacao: `${op.etapaAtual} → ${nova}`, usuarioId: s.usuario.id });
      const repositorio = repositorioEstoqueTx(tx);
      const sessao = sessaoEstoque(s);
      if (primeiraVez) {
        await tx.insert(apontamentosProducao).values({ ordemId: opId, etapa: nova, tipo: "inicio", observacao: "Início da produção", usuarioId: s.usuario.id });
        await reservarMateriaisDaOrdem(repositorio, sessao, {
          ordemId: op.id,
          contexto: fd.get("contexto"),
          necessidades: await necessidadesDaOrdem(tx, op),
        });
      }
      if (ultima) await consumirReservasDaOrdem(repositorio, sessao, op.id);
      const novoStatus = statusPedidoPorEtapa(nova, etapas, ultima);
      if (p.status !== novoStatus && !["concluido", "cancelado"].includes(p.status)) {
        await tx.update(pedidos).set({ status: novoStatus, atualizadoEm: new Date() }).where(eq(pedidos.id, p.id));
        await tx.insert(pedidoHistorico).values({ pedidoId: p.id, usuarioId: s.usuario.id, tipo: "producao", statusAnterior: p.status, statusNovo: novoStatus, descricao: `Produção: etapa ${nova}` });
        if (novoStatus === "pronto") await notificar({ empresaId: s.empresa.id, tipo: "pedido_pronto", titulo: `Pedido #${p.numero} pronto`, link: `/pedidos/${p.id}` }, tx);
      }
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "ordem_producao", entidadeId: opId, acao: "mover_etapa", descricao: `${op.etapaAtual} → ${nova}` }, tx);
    });
  } catch (e) {
    redirect(`${voltar}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(voltar);
}

export async function apontarAction(fd: FormData) {
  const opId = Number(fd.get("opId"));
  try {
    const s = await exigirSessao();
    const op = await opDaEmpresa(opId, s.empresa.id);
    const tipo = String(fd.get("tipo"));
    const quantidade = num(fd.get("quantidade")) || null;
    const motivo = str(fd.get("motivo"));
    const observacao = str(fd.get("observacao"));
    if (["perda", "retrabalho", "parada"].includes(tipo) && !motivo) throw new Error("Informe o motivo.");
    await db.transaction(async (tx) => {
      await tx.insert(apontamentosProducao).values({ ordemId: opId, etapa: op.etapaAtual, tipo, quantidade, motivo, observacao, usuarioId: s.usuario.id });
      if (tipo === "parada") await tx.update(ordensProducao).set({ status: "pausada" }).where(eq(ordensProducao.id, opId));
      if (tipo === "inicio" && op.status !== "concluida") await tx.update(ordensProducao).set({ status: "em_andamento", iniciadaEm: op.iniciadaEm ?? new Date(), responsavelId: op.responsavelId ?? s.usuario.id }).where(eq(ordensProducao.id, opId));
      if (tipo === "perda") {
        const materialId = Number(fd.get("materialId"));
        const quantidadeInformada = str(fd.get("quantidade"));
        if (!materialId || !quantidadeInformada) throw new Error("Perda exige material e quantidade.");
        await registrarPerdaProducao(repositorioEstoqueTx(tx), sessaoEstoque(s), {
          ordemId: op.id,
          materialId,
          quantidade: quantidadeInformada,
          contexto: fd.get("contexto"),
          chaveIdempotencia: str(fd.get("chaveIdempotencia")) ?? "",
        });
      }
    });
  } catch (e) {
    redirect(`/producao/${opId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/producao/${opId}?msg=${encodeURIComponent("Apontamento registrado.")}`);
}

export async function atualizarOpAction(fd: FormData) {
  const opId = Number(fd.get("opId"));
  try {
    const s = await exigirPermissao("producao.iniciar");
    await opDaEmpresa(opId, s.empresa.id);
    await db.update(ordensProducao).set({ responsavelId: Number(fd.get("responsavelId")) || null, setor: str(fd.get("setor")), prioridade: str(fd.get("prioridade")) ?? "normal", observacoes: str(fd.get("observacoes")) }).where(eq(ordensProducao.id, opId));
  } catch (e) {
    redirect(`/producao/${opId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/producao/${opId}?msg=${encodeURIComponent("Ordem atualizada.")}`);
}
