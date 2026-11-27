import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  contasReceber, fichaTecnica, materiais, orcamentoAprovacoes, orcamentoItens, orcamentos, ordensProducao,
  pedidoHistorico, pedidoItens, pedidos, type EmpresaConfig,
} from "@/db/schema";
import { notificar, registrarAuditoria } from "@/lib/audit";
import { addDiasISO, ETAPAS_PRODUCAO_PADRAO } from "@/lib/utils";
import { importarPedidoParaVendaTx } from "@/lib/vendas/importacao";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function proximoNumero(tx: Tx, tabela: "orcamentos" | "pedidos" | "ordens_producao", empresaId: number) {
  const r = await tx.execute(sql`select coalesce(max(numero),0) + 1 as n from ${sql.identifier(tabela)} where empresa_id = ${empresaId}`);
  return Number((r.rows[0] as { n: string | number }).n);
}

export async function recalcularOrcamento(orcamentoId: number) {
  const its = await db.select().from(orcamentoItens).where(eq(orcamentoItens.orcamentoId, orcamentoId));
  const subtotal = its.reduce((a, i) => a + i.total, 0);
  const [o] = await db.select().from(orcamentos).where(eq(orcamentos.id, orcamentoId));
  const total = Math.max(0, subtotal - (o?.desconto ?? 0) + (o?.acrescimo ?? 0));
  await db.update(orcamentos).set({ subtotal, total, atualizadoEm: new Date() }).where(eq(orcamentos.id, orcamentoId));
}

export async function recalcularPedido(pedidoId: number, tx: Tx | typeof db = db) {
  const its = await tx.select().from(pedidoItens).where(eq(pedidoItens.pedidoId, pedidoId));
  const subtotal = its.reduce((a, i) => a + i.total, 0);
  const [p] = await tx.select().from(pedidos).where(eq(pedidos.id, pedidoId));
  const total = Math.max(0, subtotal - (p?.desconto ?? 0) + (p?.acrescimo ?? 0));
  await tx.update(pedidos).set({ subtotal, total, atualizadoEm: new Date() }).where(eq(pedidos.id, pedidoId));
}

export async function custoPrevistoItem(itemId: number, quantidade: number, largura?: number | null, altura?: number | null, custoEstimado = 0) {
  const ficha = await db.select({ f: fichaTecnica, m: materiais }).from(fichaTecnica).innerJoin(materiais, eq(fichaTecnica.materialId, materiais.id)).where(eq(fichaTecnica.itemId, itemId));
  const area = (largura ?? 0) * (altura ?? 0);
  const fator = area > 0 ? area : 1;
  const unit = ficha.reduce((a, { f, m }) => a + f.quantidade * fator * (1 + (f.perdaPercentual ?? 0) / 100) * (m.custoMedio ?? 0), 0);
  return (unit || custoEstimado * fator) * quantidade;
}

/**
 * Aprova um orçamento e converte em pedido de forma idempotente.
 * - Se já existir pedido vinculado, retorna o pedido existente (sem duplicar).
 * - Usa transação + bloqueio de linha + índice único em pedidos.orcamento_id.
 */
export async function aprovarEConverterOrcamento(params: {
  orcamentoId: number;
  canal: "link" | "interno";
  usuarioId?: number | null;
  nomeResponsavel?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  observacao?: string | null;
}): Promise<{ pedidoId: number; jaExistia: boolean }> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute(sql`select * from orcamentos where id = ${params.orcamentoId} for update`);
    const o = locked.rows[0] as unknown as { id: number; empresa_id: number; cliente_id: number; usuario_id: number; status: string; pedido_id: number | null; prazo_estimado_dias: number | null; subtotal: string; desconto: string; acrescimo: string; total: string; observacoes: string | null; numero: number } | undefined;
    if (!o) throw new Error("Orçamento não encontrado.");
    if (o.pedido_id) return { pedidoId: o.pedido_id, jaExistia: true };
    if (["cancelado", "reprovado", "expirado"].includes(o.status)) throw new Error(`Orçamento ${o.status} não pode ser aprovado.`);

    const its = await tx.select().from(orcamentoItens).where(eq(orcamentoItens.orcamentoId, o.id));
    if (!its.length) throw new Error("Orçamento sem itens não pode ser aprovado.");

    const empresaId = o.empresa_id;
    const numero = await proximoNumero(tx, "pedidos", empresaId);
    const prazo = addDiasISO(o.prazo_estimado_dias ?? 5);

    const [ped] = await tx.insert(pedidos).values({
      empresaId,
      numero,
      clienteId: o.cliente_id,
      usuarioId: o.usuario_id,
      orcamentoId: o.id,
      origem: "orcamento",
      status: "aberto",
      prazoEntrega: prazo,
      subtotal: Number(o.subtotal),
      desconto: Number(o.desconto),
      acrescimo: Number(o.acrescimo),
      total: Number(o.total),
      observacoes: o.observacoes,
    }).returning({ id: pedidos.id });

    for (const it of its) {
      const custo = await custoPrevistoItem(it.itemId, it.quantidade, it.largura, it.altura);
      await tx.insert(pedidoItens).values({
        pedidoId: ped.id, itemId: it.itemId, descricao: it.descricao, quantidade: it.quantidade, largura: it.largura, altura: it.altura,
        precoUnitario: it.precoUnitario, desconto: it.desconto, total: it.total, acabamentos: it.acabamentos, detalheCalculo: it.detalheCalculo, custoPrevisto: custo,
      });
    }

    await tx.insert(orcamentoAprovacoes).values({
      orcamentoId: o.id, acao: "aprovado", canal: params.canal, nomeResponsavel: params.nomeResponsavel ?? null, ip: params.ip ?? null, userAgent: params.userAgent ?? null, observacao: params.observacao ?? null,
    });
    await tx.update(orcamentos).set({ status: "convertido", pedidoId: ped.id, aprovadoEm: new Date(), atualizadoEm: new Date() }).where(eq(orcamentos.id, o.id));

    // Conta a receber do pedido (evento financeiro distinto da venda)
    await tx.insert(contasReceber).values({
      empresaId, clienteId: o.cliente_id, pedidoId: ped.id, descricao: `Pedido #${numero} (orçamento #${o.numero})`, valor: Number(o.total), vencimento: prazo,
    });

    // Ordem de produção na fila (consumo de material ocorre na etapa configurada, não aqui)
    const opNumero = await proximoNumero(tx, "ordens_producao", empresaId);
    const cfgRow = await tx.execute(sql`select config from empresas where id = ${empresaId}`);
    const cfg = (cfgRow.rows[0] as { config: EmpresaConfig }).config ?? {};
    const etapas = cfg.etapasProducao?.length ? cfg.etapasProducao : ETAPAS_PRODUCAO_PADRAO;
    await tx.insert(ordensProducao).values({ empresaId, pedidoId: ped.id, numero: opNumero, etapaAtual: etapas[0], prazo, status: "fila" });

    await tx.insert(pedidoHistorico).values({ pedidoId: ped.id, usuarioId: params.usuarioId ?? null, tipo: "criacao", statusNovo: "aberto", descricao: `Pedido criado a partir do orçamento #${o.numero} (aprovação via ${params.canal}${params.nomeResponsavel ? ` por ${params.nomeResponsavel}` : ""})` });
    await importarPedidoParaVendaTx(tx, {
      empresaId,
      pedidoId: ped.id,
      origem: "importacao_automatica",
      usuarioId: params.usuarioId ?? null,
    });
    await registrarAuditoria({ empresaId, usuarioId: params.usuarioId ?? null, entidade: "orcamento", entidadeId: o.id, acao: "aprovar_converter", descricao: `Orçamento #${o.numero} aprovado e convertido no pedido #${numero}`, dados: { canal: params.canal, ip: params.ip } }, tx);
    await notificar({ empresaId, tipo: "orcamento_aprovado", titulo: `Orçamento #${o.numero} aprovado`, mensagem: `Pedido #${numero} gerado automaticamente.`, link: `/pedidos/${ped.id}` }, tx);
    return { pedidoId: ped.id, jaExistia: false };
  });
}

export async function reprovarOrcamento(params: { orcamentoId: number; canal: "link" | "interno"; usuarioId?: number | null; motivo?: string | null; nomeResponsavel?: string | null; ip?: string | null; userAgent?: string | null }) {
  const [o] = await db.select().from(orcamentos).where(eq(orcamentos.id, params.orcamentoId));
  if (!o) throw new Error("Orçamento não encontrado.");
  if (o.pedidoId || o.status === "convertido") throw new Error("Orçamento já convertido em pedido; não pode ser reprovado.");
  await db.update(orcamentos).set({ status: "reprovado", motivoReprovacao: params.motivo ?? null, atualizadoEm: new Date() }).where(and(eq(orcamentos.id, o.id)));
  await db.insert(orcamentoAprovacoes).values({ orcamentoId: o.id, acao: "reprovado", canal: params.canal, nomeResponsavel: params.nomeResponsavel ?? null, ip: params.ip ?? null, userAgent: params.userAgent ?? null, observacao: params.motivo ?? null });
  await registrarAuditoria({ empresaId: o.empresaId, usuarioId: params.usuarioId ?? null, entidade: "orcamento", entidadeId: o.id, acao: "reprovar", descricao: params.motivo ?? undefined });
  await notificar({ empresaId: o.empresaId, tipo: "orcamento_reprovado", titulo: `Orçamento #${o.numero} reprovado`, mensagem: params.motivo ?? undefined, link: `/orcamentos/${o.id}` });
}
