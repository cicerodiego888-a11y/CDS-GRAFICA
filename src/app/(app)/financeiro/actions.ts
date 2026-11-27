"use server";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { contasPagar, contasReceber, movimentosCaixa, pedidos } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { hojeISO, mensagemErro, num, str } from "@/lib/utils";

const voltar = (aba: string, msg?: string, erro?: string) => `/financeiro?aba=${aba}${msg ? `&msg=${encodeURIComponent(msg)}` : ""}${erro ? `&erro=${encodeURIComponent(erro)}` : ""}`;

export async function lancarContaPagarAction(fd: FormData) {
  try {
    const s = await exigirPermissao("financeiro.lancar");
    const descricao = str(fd.get("descricao"));
    const valor = num(fd.get("valor"));
    if (!descricao || valor <= 0) throw new Error("Descrição e valor são obrigatórios.");
    const parcelas = Math.max(1, Math.round(num(fd.get("parcelas"), 1)));
    const venc = str(fd.get("vencimento")) ?? hojeISO();
    for (let i = 0; i < parcelas; i++) {
      const d = new Date(venc + "T12:00:00");
      d.setMonth(d.getMonth() + i);
      await db.insert(contasPagar).values({ empresaId: s.empresa.id, descricao: parcelas > 1 ? `${descricao} (${i + 1}/${parcelas})` : descricao, categoria: str(fd.get("categoria")) ?? "despesa", valor: Math.round((valor / parcelas) * 100) / 100, vencimento: d.toISOString().slice(0, 10), fornecedorId: Number(fd.get("fornecedorId")) || null });
    }
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "conta_pagar", acao: "lancar", descricao, dados: { valor, parcelas } });
  } catch (e) {
    redirect(voltar("pagar", undefined, mensagemErro(e)));
  }
  redirect(voltar("pagar", "Despesa lançada."));
}

export async function lancarContaReceberAction(fd: FormData) {
  try {
    const s = await exigirPermissao("financeiro.lancar");
    const clienteId = Number(fd.get("clienteId"));
    const descricao = str(fd.get("descricao"));
    const valor = num(fd.get("valor"));
    if (!clienteId || !descricao || valor <= 0) throw new Error("Cliente, descrição e valor são obrigatórios.");
    const parcelas = Math.max(1, Math.round(num(fd.get("parcelas"), 1)));
    const venc = str(fd.get("vencimento")) ?? hojeISO();
    for (let i = 0; i < parcelas; i++) {
      const d = new Date(venc + "T12:00:00");
      d.setMonth(d.getMonth() + i);
      await db.insert(contasReceber).values({ empresaId: s.empresa.id, clienteId, descricao: parcelas > 1 ? `${descricao} (${i + 1}/${parcelas})` : descricao, parcela: i + 1, totalParcelas: parcelas, valor: Math.round((valor / parcelas) * 100) / 100, vencimento: d.toISOString().slice(0, 10) });
    }
  } catch (e) {
    redirect(voltar("receber", undefined, mensagemErro(e)));
  }
  redirect(voltar("receber", "Conta a receber lançada."));
}

export async function baixarContaAction(fd: FormData) {
  const tipo = String(fd.get("tipo")); // receber | pagar
  const id = Number(fd.get("id"));
  try {
    const s = await exigirPermissao("financeiro.receber");
    const valor = num(fd.get("valor"));
    const forma = str(fd.get("formaPagamento")) ?? "Dinheiro";
    if (valor <= 0) throw new Error("Valor inválido.");
    await db.transaction(async (tx) => {
      if (tipo === "receber") {
        const [c] = await tx.select().from(contasReceber).where(and(eq(contasReceber.id, id), eq(contasReceber.empresaId, s.empresa.id)));
        if (!c || !["aberto", "parcial"].includes(c.status)) throw new Error("Conta indisponível para baixa.");
        const falta = c.valor - c.valorRecebido;
        if (valor > falta + 0.009) throw new Error(`Valor maior que o saldo (${falta.toFixed(2)}).`);
        const novo = c.valorRecebido + valor;
        await tx.update(contasReceber).set({ valorRecebido: novo, status: novo >= c.valor - 0.009 ? "recebido" : "parcial", formaPagamento: forma, recebidoEm: new Date() }).where(eq(contasReceber.id, id));
        await tx.insert(movimentosCaixa).values({ empresaId: s.empresa.id, tipo: "entrada", valor, formaPagamento: forma, descricao: `Recebimento: ${c.descricao}`, contaReceberId: id, pedidoId: c.pedidoId, usuarioId: s.usuario.id });
        if (c.pedidoId) {
          const [p] = await tx.select().from(pedidos).where(eq(pedidos.id, c.pedidoId));
          if (p) await tx.update(pedidos).set({ totalPago: p.totalPago + valor }).where(eq(pedidos.id, p.id));
        }
      } else {
        const [c] = await tx.select().from(contasPagar).where(and(eq(contasPagar.id, id), eq(contasPagar.empresaId, s.empresa.id)));
        if (!c || !["aberto", "parcial"].includes(c.status)) throw new Error("Conta indisponível para baixa.");
        const falta = c.valor - c.valorPago;
        if (valor > falta + 0.009) throw new Error(`Valor maior que o saldo (${falta.toFixed(2)}).`);
        const novo = c.valorPago + valor;
        await tx.update(contasPagar).set({ valorPago: novo, status: novo >= c.valor - 0.009 ? "pago" : "parcial", formaPagamento: forma, pagoEm: new Date() }).where(eq(contasPagar.id, id));
        await tx.insert(movimentosCaixa).values({ empresaId: s.empresa.id, tipo: "saida", valor, formaPagamento: forma, descricao: `Pagamento: ${c.descricao}`, contaPagarId: id, usuarioId: s.usuario.id });
      }
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: tipo === "receber" ? "conta_receber" : "conta_pagar", entidadeId: id, acao: "baixa", dados: { valor, forma } }, tx);
    });
  } catch (e) {
    redirect(voltar(tipo, undefined, mensagemErro(e)));
  }
  redirect(voltar(tipo, "Baixa registrada."));
}

/** Estorno: nunca apaga o movimento original; gera lançamento inverso e reabre a conta. */
export async function estornarMovimentoAction(fd: FormData) {
  const id = Number(fd.get("id"));
  try {
    const s = await exigirPermissao("financeiro.estornar");
    const motivo = str(fd.get("motivo"));
    if (!motivo) throw new Error("Estorno exige justificativa.");
    await db.transaction(async (tx) => {
      const [m] = await tx.select().from(movimentosCaixa).where(and(eq(movimentosCaixa.id, id), eq(movimentosCaixa.empresaId, s.empresa.id)));
      if (!m || !["entrada", "saida"].includes(m.tipo)) throw new Error("Movimento não estornável.");
      const [jaEstornado] = await tx.select().from(movimentosCaixa).where(eq(movimentosCaixa.movimentoEstornadoId, id));
      if (jaEstornado) throw new Error("Movimento já estornado.");
      await tx.insert(movimentosCaixa).values({ empresaId: s.empresa.id, tipo: "estorno", valor: m.tipo === "entrada" ? -m.valor : m.valor, formaPagamento: m.formaPagamento, descricao: `Estorno de #${m.id}: ${motivo}`, contaReceberId: m.contaReceberId, contaPagarId: m.contaPagarId, pedidoId: m.pedidoId, movimentoEstornadoId: m.id, usuarioId: s.usuario.id });
      if (m.contaReceberId) {
        const [c] = await tx.select().from(contasReceber).where(eq(contasReceber.id, m.contaReceberId));
        if (c) await tx.update(contasReceber).set({ valorRecebido: Math.max(0, c.valorRecebido - m.valor), status: c.valorRecebido - m.valor <= 0.009 ? "aberto" : "parcial" }).where(eq(contasReceber.id, c.id));
      }
      if (m.contaPagarId) {
        const [c] = await tx.select().from(contasPagar).where(eq(contasPagar.id, m.contaPagarId));
        if (c) await tx.update(contasPagar).set({ valorPago: Math.max(0, c.valorPago - m.valor), status: c.valorPago - m.valor <= 0.009 ? "aberto" : "parcial" }).where(eq(contasPagar.id, c.id));
      }
      if (m.pedidoId && m.tipo === "entrada") {
        const [p] = await tx.select().from(pedidos).where(eq(pedidos.id, m.pedidoId));
        if (p) await tx.update(pedidos).set({ totalPago: Math.max(0, p.totalPago - m.valor) }).where(eq(pedidos.id, p.id));
      }
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "movimento_caixa", entidadeId: id, acao: "estorno", descricao: motivo }, tx);
    });
  } catch (e) {
    redirect(voltar("caixa", undefined, mensagemErro(e)));
  }
  redirect(voltar("caixa", "Estorno registrado."));
}

export async function movimentoCaixaAction(fd: FormData) {
  try {
    const s = await exigirPermissao("financeiro.lancar");
    const tipo = String(fd.get("tipo"));
    const valor = num(fd.get("valor"));
    if (!["abertura", "fechamento", "suprimento", "sangria"].includes(tipo)) throw new Error("Tipo inválido.");
    if (valor < 0) throw new Error("Valor inválido.");
    await db.insert(movimentosCaixa).values({ empresaId: s.empresa.id, tipo, valor, formaPagamento: "Dinheiro", descricao: str(fd.get("descricao")) ?? `${tipo} de caixa por ${s.usuario.nome}`, usuarioId: s.usuario.id });
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "caixa", acao: tipo, dados: { valor } });
  } catch (e) {
    redirect(voltar("caixa", undefined, mensagemErro(e)));
  }
  redirect(voltar("caixa", "Movimento de caixa registrado."));
}
