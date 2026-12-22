import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  empresas,
  movimentosCaixa,
  pdvCaixaSessoes,
  pdvTerminais,
  usuarios,
  vendas,
} from "@/db/schema";
import type { ResumoFechamentoCaixa, ValorCaixa } from "@/lib/caixa-fechamento-ui";

export type { ResumoFechamentoCaixa };

function numeroOuNulo(valor: unknown): ValorCaixa {
  if (valor == null || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function somar(valores: number[]): number {
  return Math.round(valores.reduce((acc, v) => acc + v, 0) * 100) / 100;
}

function formaNormalizada(forma: string | null): string {
  return (forma ?? "").trim().toLowerCase();
}

export async function carregarResumoFechamentoCaixa(entrada: {
  empresaId: number;
  terminalId: number;
  caixaSessaoId: number;
}): Promise<ResumoFechamentoCaixa | null> {
  const [sessao] = await db
    .select({
      id: pdvCaixaSessoes.id,
      empresaId: pdvCaixaSessoes.empresaId,
      terminalId: pdvCaixaSessoes.terminalId,
      operadorId: pdvCaixaSessoes.operadorId,
      status: pdvCaixaSessoes.status,
      saldoAbertura: pdvCaixaSessoes.saldoAbertura,
      abertoEm: pdvCaixaSessoes.abertoEm,
    })
    .from(pdvCaixaSessoes)
    .where(
      and(
        eq(pdvCaixaSessoes.id, entrada.caixaSessaoId),
        eq(pdvCaixaSessoes.empresaId, entrada.empresaId),
      ),
    )
    .limit(1);

  if (!sessao || sessao.terminalId !== entrada.terminalId) return null;

  const [terminal] = await db
    .select({
      id: pdvTerminais.id,
      codigo: pdvTerminais.codigo,
      nome: pdvTerminais.nome,
    })
    .from(pdvTerminais)
    .where(and(eq(pdvTerminais.id, sessao.terminalId), eq(pdvTerminais.empresaId, entrada.empresaId)))
    .limit(1);
  if (!terminal) return null;

  const [empresa] = await db
    .select({
      razaoSocial: empresas.razaoSocial,
      nomeFantasia: empresas.nomeFantasia,
    })
    .from(empresas)
    .where(eq(empresas.id, entrada.empresaId))
    .limit(1);

  const [operador] = await db
    .select({ nome: usuarios.nome })
    .from(usuarios)
    .where(and(eq(usuarios.id, sessao.operadorId), eq(usuarios.empresaId, entrada.empresaId)))
    .limit(1);

  let totalVendas: ValorCaixa = null;
  try {
    const rows = await db
      .select({ total: vendas.totalSnapshot })
      .from(vendas)
      .where(
        and(
          eq(vendas.empresaId, entrada.empresaId),
          eq(vendas.caixaSessaoId, sessao.id),
          eq(vendas.status, "confirmada"),
        ),
      );
    totalVendas = somar(rows.map((r) => numeroOuNulo(r.total) ?? 0));
  } catch {
    totalVendas = null;
  }

  let totalDinheiro: ValorCaixa = null;
  let totalPix: ValorCaixa = null;
  let totalDebito: ValorCaixa = null;
  let totalCredito: ValorCaixa = null;
  let suprimentos: ValorCaixa = null;
  let sangrias: ValorCaixa = null;

  try {
    // Somente movimentos já vinculados a esta sessão.
    // Lançamentos do Financeiro sem caixa_sessao_id ficam de fora do resumo.
    const movimentos = await db
      .select({
        tipo: movimentosCaixa.tipo,
        valor: movimentosCaixa.valor,
        formaPagamento: movimentosCaixa.formaPagamento,
      })
      .from(movimentosCaixa)
      .where(
        and(
          eq(movimentosCaixa.empresaId, entrada.empresaId),
          eq(movimentosCaixa.caixaSessaoId, sessao.id),
        ),
      );

    const entradas = movimentos.filter((m) => m.tipo === "entrada");
    const porForma = (pred: (forma: string) => boolean) =>
      somar(
        entradas
          .filter((m) => pred(formaNormalizada(m.formaPagamento)))
          .map((m) => numeroOuNulo(m.valor) ?? 0),
      );

    totalDinheiro = porForma((f) => f === "dinheiro");
    totalPix = porForma((f) => f === "pix");
    totalDebito = porForma((f) => f.includes("débito") || f.includes("debito"));
    totalCredito = porForma((f) => f.includes("crédito") || f.includes("credito"));
    suprimentos = somar(
      movimentos.filter((m) => m.tipo === "suprimento").map((m) => numeroOuNulo(m.valor) ?? 0),
    );
    sangrias = somar(
      movimentos.filter((m) => m.tipo === "sangria").map((m) => numeroOuNulo(m.valor) ?? 0),
    );
  } catch {
    totalDinheiro = null;
    totalPix = null;
    totalDebito = null;
    totalCredito = null;
    suprimentos = null;
    sangrias = null;
  }

  return {
    empresaNome: empresa?.nomeFantasia || empresa?.razaoSocial || NAO_DISPONIVEL_EMPRESA,
    terminalId: terminal.id,
    terminalCodigo: terminal.codigo,
    terminalNome: terminal.nome,
    caixaSessaoId: sessao.id,
    operadorId: sessao.operadorId,
    operadorNome: operador?.nome ?? null,
    abertoEm: sessao.abertoEm ? sessao.abertoEm.toISOString() : null,
    status: sessao.status,
    saldoInicial: numeroOuNulo(sessao.saldoAbertura),
    totalVendas,
    totalDinheiro,
    totalPix,
    totalDebito,
    totalCredito,
    suprimentos,
    sangrias,
  };
}

const NAO_DISPONIVEL_EMPRESA = "Não disponível";
