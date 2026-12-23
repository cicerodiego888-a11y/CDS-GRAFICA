import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { movimentosCaixa, pdvCaixaSessoes, usuarios } from "@/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { ErroPdvCaixa } from "@/lib/pdv-caixa";
import type {
  DadosMovimentacaoCaixa,
  MovimentoSessaoItem,
  RepositorioMovimentacaoCaixa,
  ResultadoMovimentacaoCaixa,
} from "@/lib/pdv-caixa-movimentacao";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function formaNormalizada(forma: string | null): string {
  return (forma ?? "").trim().toLowerCase();
}

function numero(valor: unknown): number {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function arred2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/**
 * Dinheiro esperado da sessão, calculado dentro da transação sob lock.
 * esperado = saldoAbertura + entradas em dinheiro + suprimentos − sangrias.
 * Somente movimentos vinculados à sessão (caixa_sessao_id) entram.
 */
async function dinheiroEsperadoNaSessao(tx: Tx, empresaId: number, sessaoId: number): Promise<number> {
  const [sessao] = await tx
    .select({ saldoAbertura: pdvCaixaSessoes.saldoAbertura })
    .from(pdvCaixaSessoes)
    .where(and(eq(pdvCaixaSessoes.id, sessaoId), eq(pdvCaixaSessoes.empresaId, empresaId)))
    .limit(1);
  if (!sessao) {
    throw new ErroPdvCaixa("SESSAO_AUSENTE", "Sessão de caixa não encontrada.");
  }

  const movs = await tx
    .select({ tipo: movimentosCaixa.tipo, valor: movimentosCaixa.valor, formaPagamento: movimentosCaixa.formaPagamento })
    .from(movimentosCaixa)
    .where(and(eq(movimentosCaixa.empresaId, empresaId), eq(movimentosCaixa.caixaSessaoId, sessaoId)));

  let dinheiro = 0;
  let suprimentos = 0;
  let sangrias = 0;
  for (const m of movs) {
    const v = numero(m.valor);
    if (m.tipo === "entrada" && formaNormalizada(m.formaPagamento) === "dinheiro") dinheiro += v;
    else if (m.tipo === "suprimento") suprimentos += v;
    else if (m.tipo === "sangria") sangrias += v;
  }
  return arred2(numero(sessao.saldoAbertura) + dinheiro + suprimentos - sangrias);
}

export function repositorioMovimentacaoCaixaDb(): RepositorioMovimentacaoCaixa {
  return {
    async registrarAtomico(dados: DadosMovimentacaoCaixa): Promise<ResultadoMovimentacaoCaixa> {
      return db.transaction(async (tx) => {
        const [sessao] = await tx
          .select({ id: pdvCaixaSessoes.id })
          .from(pdvCaixaSessoes)
          .where(
            and(
              eq(pdvCaixaSessoes.empresaId, dados.empresaId),
              eq(pdvCaixaSessoes.terminalId, dados.terminalId),
              eq(pdvCaixaSessoes.status, "aberta"),
            ),
          )
          .for("update")
          .limit(1);

        if (!sessao) {
          throw new ErroPdvCaixa("SESSAO_AUSENTE", "Nenhuma sessão de caixa aberta neste terminal.");
        }

        if (dados.tipo === "sangria") {
          const esperado = await dinheiroEsperadoNaSessao(tx, dados.empresaId, sessao.id);
          if (dados.valor > esperado + 1e-9) {
            throw new ErroPdvCaixa(
              "SANGRIA_EXCEDE_DISPONIVEL",
              `Sangria maior que o dinheiro esperado. Disponível: ${esperado.toFixed(2)}`,
            );
          }
        }

        const descricao = `${dados.tipo === "sangria" ? "Sangria" : "Suprimento"} — ${dados.motivo}`;
        const [mov] = await tx
          .insert(movimentosCaixa)
          .values({
            empresaId: dados.empresaId,
            tipo: dados.tipo,
            valor: dados.valor,
            formaPagamento: "Dinheiro",
            descricao,
            usuarioId: dados.operadorId,
            caixaSessaoId: sessao.id,
          })
          .returning({
            id: movimentosCaixa.id,
            criadoEm: movimentosCaixa.criadoEm,
          });

        await registrarAuditoria(
          {
            empresaId: dados.empresaId,
            usuarioId: dados.operadorId,
            entidade: "pdv_caixa_sessao",
            entidadeId: sessao.id,
            acao: dados.tipo === "sangria" ? "sangria_caixa" : "suprimento_caixa",
            descricao: `${dados.tipo === "sangria" ? "Sangria" : "Suprimento"} de R$ ${dados.valor.toFixed(2)} — ${dados.motivo}`,
            dados: { valor: dados.valor, motivo: dados.motivo, terminalId: dados.terminalId },
          },
          tx,
        );

        return {
          caixaSessaoId: sessao.id,
          movimento: {
            id: mov.id,
            tipo: dados.tipo,
            valor: dados.valor,
            descricao,
            criadoEm: mov.criadoEm.toISOString(),
          },
        };
      });
    },

    async listarPorSessao(empresaId: number, caixaSessaoId: number): Promise<MovimentoSessaoItem[]> {
      const rows = await db
        .select({
          id: movimentosCaixa.id,
          tipo: movimentosCaixa.tipo,
          valor: movimentosCaixa.valor,
          formaPagamento: movimentosCaixa.formaPagamento,
          descricao: movimentosCaixa.descricao,
          criadoEm: movimentosCaixa.criadoEm,
          usuarioNome: usuarios.nome,
        })
        .from(movimentosCaixa)
        .leftJoin(usuarios, eq(movimentosCaixa.usuarioId, usuarios.id))
        .where(
          and(
            eq(movimentosCaixa.empresaId, empresaId),
            eq(movimentosCaixa.caixaSessaoId, caixaSessaoId),
          ),
        )
        .orderBy(desc(movimentosCaixa.criadoEm), desc(movimentosCaixa.id))
        .limit(100);

      return rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        valor: numero(r.valor),
        formaPagamento: r.formaPagamento,
        descricao: r.descricao,
        usuarioNome: r.usuarioNome ?? null,
        criadoEm: r.criadoEm.toISOString(),
      }));
    },

    async sessaoAbertaId(empresaId: number, terminalId: number): Promise<number | null> {
      const [row] = await db
        .select({ id: pdvCaixaSessoes.id })
        .from(pdvCaixaSessoes)
        .where(
          and(
            eq(pdvCaixaSessoes.empresaId, empresaId),
            eq(pdvCaixaSessoes.terminalId, terminalId),
            eq(pdvCaixaSessoes.status, "aberta"),
          ),
        )
        .limit(1);
      return row?.id ?? null;
    },
  };
}
