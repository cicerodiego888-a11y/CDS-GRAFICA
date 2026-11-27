"use server";

import { redirect } from "next/navigation";
import { randomBytes } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, fichaTecnica, itens, materiais, orcamentoItens, orcamentos } from "@/db/schema";
import { exigirPermissao, exigirSessao, infoRequisicao, temPermissao } from "@/lib/auth";
import { registrarAuditoria, notificar } from "@/lib/audit";
import { calcularPreco } from "@/lib/pricing";
import { aprovarEConverterOrcamento, proximoNumero, recalcularOrcamento, reprovarOrcamento } from "@/lib/comercial";
import { addDiasISO, mensagemErro, num, str } from "@/lib/utils";

export async function criarOrcamentoAction(fd: FormData) {
  let destino = "/orcamentos/novo";
  try {
    const s = await exigirPermissao("orcamentos.criar");
    const clienteId = Number(fd.get("clienteId"));
    if (!clienteId) throw new Error("Selecione o cliente.");
    const [c] = await db.select().from(clientes).where(and(eq(clientes.id, clienteId), eq(clientes.empresaId, s.empresa.id)));
    if (!c) throw new Error("Cliente inválido.");
    if (c.bloqueado) throw new Error("Cliente com bloqueio comercial.");
    const validadeDias = s.empresa.config.validadeOrcamentoDias ?? 7;
    const id = await db.transaction(async (tx) => {
      const numero = await proximoNumero(tx, "orcamentos", s.empresa.id);
      const [o] = await tx.insert(orcamentos).values({
        empresaId: s.empresa.id, numero, clienteId, usuarioId: s.usuario.id,
        validade: str(fd.get("validade")) ?? addDiasISO(validadeDias),
        prazoEstimadoDias: Math.round(num(fd.get("prazoEstimadoDias"), s.empresa.config.prazoPadraoDias ?? 5)),
        observacoes: str(fd.get("observacoes")),
        tokenAprovacao: randomBytes(24).toString("hex"),
      }).returning({ id: orcamentos.id });
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "orcamento", entidadeId: o.id, acao: "criar", descricao: `Orçamento #${numero} criado para ${c.nome}` }, tx);
      return o.id;
    });
    destino = `/orcamentos/${id}?msg=${encodeURIComponent("Orçamento criado. Adicione os itens.")}`;
  } catch (e) {
    destino = `/orcamentos/novo?erro=${encodeURIComponent(mensagemErro(e))}`;
  }
  redirect(destino);
}

async function orcamentoEditavel(id: number, empresaId: number) {
  const [o] = await db.select().from(orcamentos).where(and(eq(orcamentos.id, id), eq(orcamentos.empresaId, empresaId)));
  if (!o) throw new Error("Orçamento não encontrado.");
  if (!["rascunho", "enviado", "aguardando_aprovacao"].includes(o.status)) throw new Error(`Orçamento ${o.status} não pode ser alterado.`);
  return o;
}

export async function adicionarItemOrcamentoAction(fd: FormData) {
  const orcamentoId = Number(fd.get("orcamentoId"));
  try {
    const s = await exigirPermissao("orcamentos.editar");
    await orcamentoEditavel(orcamentoId, s.empresa.id);
    const itemId = Number(fd.get("itemId"));
    const [item] = await db.select().from(itens).where(and(eq(itens.id, itemId), eq(itens.empresaId, s.empresa.id)));
    if (!item) throw new Error("Item inválido.");
    if (!item.permiteOrcamento) throw new Error("Item não permitido em orçamento.");
    const quantidade = num(fd.get("quantidade"), 1);
    const largura = num(fd.get("largura")) || null;
    const altura = num(fd.get("altura")) || null;
    const precoManual = num(fd.get("precoManual")) || null;
    const justificativa = str(fd.get("justificativa"));
    const descontoItem = num(fd.get("descontoItem"));

    // custo via ficha técnica para modalidade composição
    const ficha = await db.select({ f: fichaTecnica, m: materiais }).from(fichaTecnica).innerJoin(materiais, eq(fichaTecnica.materialId, materiais.id)).where(eq(fichaTecnica.itemId, item.id));
    const area = (largura ?? 0) * (altura ?? 0);
    const fator = area > 0 ? area : 1;
    const custoComposicao = ficha.reduce((a, { f, m }) => a + f.quantidade * fator * (1 + (f.perdaPercentual ?? 0) / 100) * (m.custoMedio ?? 0), 0) || (item.custoEstimado ?? 0) * fator;

    const r = calcularPreco(item.regraPreco, item.precoVenda ?? 0, { quantidade, largura, altura, precoManual, custoComposicao });
    if (precoManual && !temPermissao(s, "orcamentos.desconto")) throw new Error("Sem permissão para alterar preço manualmente.");
    if (descontoItem > 0 && !temPermissao(s, "orcamentos.desconto")) throw new Error("Sem permissão para aplicar desconto.");
    const total = Math.max(0, r.total - descontoItem);
    const medidas = largura && altura ? ` ${largura}m × ${altura}m` : largura ? ` ${largura}m` : "";
    await db.insert(orcamentoItens).values({
      orcamentoId, itemId, descricao: `${item.nome}${medidas}`, quantidade, largura, altura,
      precoUnitario: r.precoUnitario, desconto: descontoItem, total, acabamentos: str(fd.get("acabamentos")), detalheCalculo: r.detalhe, precoManualJustificativa: justificativa,
    });
    await recalcularOrcamento(orcamentoId);
  } catch (e) {
    redirect(`/orcamentos/${orcamentoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/orcamentos/${orcamentoId}`);
}

export async function removerItemOrcamentoAction(fd: FormData) {
  const orcamentoId = Number(fd.get("orcamentoId"));
  try {
    const s = await exigirPermissao("orcamentos.editar");
    await orcamentoEditavel(orcamentoId, s.empresa.id);
    await db.delete(orcamentoItens).where(and(eq(orcamentoItens.id, Number(fd.get("id"))), eq(orcamentoItens.orcamentoId, orcamentoId)));
    await recalcularOrcamento(orcamentoId);
  } catch (e) {
    redirect(`/orcamentos/${orcamentoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/orcamentos/${orcamentoId}`);
}

export async function atualizarOrcamentoAction(fd: FormData) {
  const orcamentoId = Number(fd.get("orcamentoId"));
  try {
    const s = await exigirPermissao("orcamentos.editar");
    const o = await orcamentoEditavel(orcamentoId, s.empresa.id);
    const desconto = num(fd.get("desconto"));
    const acrescimo = num(fd.get("acrescimo"));
    const maxPct = s.empresa.config.descontoMaximoPercentual ?? 10;
    if (desconto !== o.desconto) {
      if (!temPermissao(s, "orcamentos.desconto")) throw new Error("Sem permissão para aplicar desconto.");
      if (o.subtotal > 0 && (desconto / o.subtotal) * 100 > maxPct && s.usuario.perfil !== "admin") throw new Error(`Desconto acima do limite autorizado (${maxPct}%).`);
    }
    await db.update(orcamentos).set({
      desconto, acrescimo, observacoes: str(fd.get("observacoes")), validade: str(fd.get("validade")) ?? o.validade,
      prazoEstimadoDias: Math.round(num(fd.get("prazoEstimadoDias"), o.prazoEstimadoDias ?? 5)), atualizadoEm: new Date(),
    }).where(eq(orcamentos.id, orcamentoId));
    await recalcularOrcamento(orcamentoId);
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "orcamento", entidadeId: orcamentoId, acao: "editar", dados: { desconto, acrescimo } });
  } catch (e) {
    redirect(`/orcamentos/${orcamentoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/orcamentos/${orcamentoId}?msg=${encodeURIComponent("Orçamento atualizado.")}`);
}

export async function statusOrcamentoAction(fd: FormData) {
  const orcamentoId = Number(fd.get("orcamentoId"));
  const acao = String(fd.get("acao"));
  let msg = "";
  try {
    const s = await exigirSessao();
    const [o] = await db.select().from(orcamentos).where(and(eq(orcamentos.id, orcamentoId), eq(orcamentos.empresaId, s.empresa.id)));
    if (!o) throw new Error("Orçamento não encontrado.");
    const { ip, userAgent } = await infoRequisicao();
    if (acao === "enviar") {
      if (!temPermissao(s, "orcamentos.editar")) throw new Error("Sem permissão.");
      if (o.subtotal <= 0) throw new Error("Adicione itens antes de enviar.");
      await db.update(orcamentos).set({ status: "aguardando_aprovacao", atualizadoEm: new Date() }).where(eq(orcamentos.id, orcamentoId));
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "orcamento", entidadeId: orcamentoId, acao: "enviar", descricao: "Orçamento marcado como enviado ao cliente" });
      msg = "Orçamento enviado. Compartilhe o link de aprovação com o cliente.";
    } else if (acao === "aprovar") {
      if (!temPermissao(s, "orcamentos.aprovar")) throw new Error("Sem permissão para aprovar.");
      const r = await aprovarEConverterOrcamento({ orcamentoId, canal: "interno", usuarioId: s.usuario.id, nomeResponsavel: s.usuario.nome, ip, userAgent, observacao: str(fd.get("observacao")) });
      redirect(`/pedidos/${r.pedidoId}?msg=${encodeURIComponent(r.jaExistia ? "Este orçamento já havia sido convertido; exibindo o pedido existente." : "Orçamento aprovado e pedido gerado.")}`);
    } else if (acao === "reprovar") {
      if (!temPermissao(s, "orcamentos.aprovar")) throw new Error("Sem permissão.");
      await reprovarOrcamento({ orcamentoId, canal: "interno", usuarioId: s.usuario.id, motivo: str(fd.get("motivo")), nomeResponsavel: s.usuario.nome, ip, userAgent });
      msg = "Orçamento reprovado.";
    } else if (acao === "cancelar") {
      if (!temPermissao(s, "orcamentos.editar")) throw new Error("Sem permissão.");
      if (o.pedidoId) throw new Error("Orçamento já convertido; cancele o pedido.");
      const motivo = str(fd.get("motivo"));
      if (!motivo) throw new Error("Informe a justificativa do cancelamento.");
      await db.update(orcamentos).set({ status: "cancelado", motivoReprovacao: motivo, atualizadoEm: new Date() }).where(eq(orcamentos.id, orcamentoId));
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "orcamento", entidadeId: orcamentoId, acao: "cancelar", descricao: motivo });
      msg = "Orçamento cancelado.";
    } else if (acao === "duplicar") {
      if (!temPermissao(s, "orcamentos.criar")) throw new Error("Sem permissão.");
      const its = await db.select().from(orcamentoItens).where(eq(orcamentoItens.orcamentoId, orcamentoId));
      const novoId = await db.transaction(async (tx) => {
        const numero = await proximoNumero(tx, "orcamentos", s.empresa.id);
        const [n] = await tx.insert(orcamentos).values({
          empresaId: s.empresa.id, numero, clienteId: o.clienteId, usuarioId: s.usuario.id, validade: addDiasISO(s.empresa.config.validadeOrcamentoDias ?? 7),
          prazoEstimadoDias: o.prazoEstimadoDias, observacoes: o.observacoes, desconto: o.desconto, acrescimo: o.acrescimo, subtotal: o.subtotal, total: o.total, tokenAprovacao: randomBytes(24).toString("hex"),
        }).returning({ id: orcamentos.id });
        for (const it of its) {
          await tx.insert(orcamentoItens).values({ ...it, id: undefined, orcamentoId: n.id });
        }
        return n.id;
      });
      redirect(`/orcamentos/${novoId}?msg=${encodeURIComponent(`Orçamento duplicado a partir do #${o.numero}.`)}`);
    } else if (acao === "notificar_envio") {
      await notificar({ empresaId: s.empresa.id, tipo: "orcamento_enviado", titulo: `Orçamento #${o.numero} enviado`, mensagem: "Registro de envio por WhatsApp/e-mail (provedor não configurado).", link: `/orcamentos/${o.id}` });
      msg = "Envio registrado. Configure um provedor de WhatsApp/e-mail em Integrações para envio automático.";
    }
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect interno
    redirect(`/orcamentos/${orcamentoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/orcamentos/${orcamentoId}?msg=${encodeURIComponent(msg)}`);
}
