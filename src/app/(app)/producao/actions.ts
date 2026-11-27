"use server";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { apontamentosProducao, fichaTecnica, materiais, movimentacoesEstoque, ordensProducao, pedidoHistorico, pedidoItens, pedidos } from "@/db/schema";
import { exigirPermissao, exigirSessao } from "@/lib/auth";
import { notificar, registrarAuditoria } from "@/lib/audit";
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

/** Consumo previsto de materiais via ficha técnica — ocorre uma única vez, ao iniciar a produção. */
async function consumirMateriais(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], op: typeof ordensProducao.$inferSelect, usuarioId: number) {
  const its = await tx.select().from(pedidoItens).where(eq(pedidoItens.pedidoId, op.pedidoId));
  const faltas: string[] = [];
  for (const it of its) {
    const ficha = await tx.select({ f: fichaTecnica, m: materiais }).from(fichaTecnica).innerJoin(materiais, eq(fichaTecnica.materialId, materiais.id)).where(eq(fichaTecnica.itemId, it.itemId));
    const area = (it.largura ?? 0) * (it.altura ?? 0);
    const fator = area > 0 ? area : 1;
    for (const { f, m } of ficha) {
      const qtd = f.quantidade * fator * (1 + (f.perdaPercentual ?? 0) / 100) * it.quantidade;
      const novoSaldo = (m.saldo ?? 0) - qtd;
      await tx.update(materiais).set({ saldo: novoSaldo }).where(eq(materiais.id, m.id));
      await tx.insert(movimentacoesEstoque).values({ empresaId: op.empresaId, materialId: m.id, tipo: "consumo_producao", quantidade: -qtd, custoUnitario: m.custoMedio ?? 0, saldoApos: novoSaldo, pedidoId: op.pedidoId, observacao: `OP #${op.numero} — ${it.descricao}`, usuarioId });
      if (novoSaldo < (m.estoqueMinimo ?? 0)) faltas.push(m.nome);
    }
  }
  if (faltas.length) await notificar({ empresaId: op.empresaId, tipo: "estoque_minimo", titulo: "Materiais abaixo do estoque mínimo", mensagem: faltas.join(", "), link: "/estoque" }, tx);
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
      if (primeiraVez) {
        await tx.insert(apontamentosProducao).values({ ordemId: opId, etapa: nova, tipo: "inicio", observacao: "Início da produção", usuarioId: s.usuario.id });
        await consumirMateriais(tx, op, s.usuario.id);
      }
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
      if (tipo === "perda" && quantidade) {
        const materialId = Number(fd.get("materialId")) || null;
        if (materialId) {
          const [m] = await tx.select().from(materiais).where(eq(materiais.id, materialId));
          if (m) {
            const novo = (m.saldo ?? 0) - quantidade;
            await tx.update(materiais).set({ saldo: novo }).where(eq(materiais.id, m.id));
            await tx.insert(movimentacoesEstoque).values({ empresaId: s.empresa.id, materialId: m.id, tipo: "perda", quantidade: -quantidade, custoUnitario: m.custoMedio ?? 0, saldoApos: novo, pedidoId: op.pedidoId, observacao: `Perda na OP #${op.numero}: ${motivo}`, usuarioId: s.usuario.id });
          }
        }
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
