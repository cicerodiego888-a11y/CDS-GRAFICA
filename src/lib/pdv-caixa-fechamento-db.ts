import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { movimentosCaixa, pdvCaixaSessoes } from "@/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { carregarResumoFechamentoCaixa } from "@/lib/caixa-fechamento-ui-db";
import { ErroPdvCaixa } from "@/lib/pdv-caixa";
import type {
  DadosFechamentoPersistir,
  RepositorioFechamentoCaixa,
  ResultadoFechamentoCaixa,
  SessaoCaixaFechamento,
  SnapshotFinanceiroFechamento,
} from "@/lib/pdv-caixa-fechamento";

function numeroOuNulo(valor: unknown): number | null {
  if (valor == null || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function mapSessao(row: typeof pdvCaixaSessoes.$inferSelect): SessaoCaixaFechamento {
  return {
    id: row.id,
    empresaId: row.empresaId,
    terminalId: row.terminalId,
    operadorId: row.operadorId,
    status: row.status,
    saldoAbertura: Number(row.saldoAbertura),
    saldoInformadoFechamento: numeroOuNulo(row.saldoInformadoFechamento),
    fechadoEm: row.fechadoEm,
  };
}

export function repositorioFechamentoCaixaDb(): RepositorioFechamentoCaixa {
  return {
    async buscarSessao(empresaId, caixaSessaoId) {
      const [row] = await db
        .select()
        .from(pdvCaixaSessoes)
        .where(and(eq(pdvCaixaSessoes.id, caixaSessaoId), eq(pdvCaixaSessoes.empresaId, empresaId)))
        .limit(1);
      return row ? mapSessao(row) : null;
    },

    async carregarSnapshot(empresaId, terminalId, caixaSessaoId) {
      const resumo = await carregarResumoFechamentoCaixa({ empresaId, terminalId, caixaSessaoId });
      if (!resumo) return null;
      const snapshot: SnapshotFinanceiroFechamento = {
        caixaSessaoId: resumo.caixaSessaoId,
        terminalId: resumo.terminalId,
        status: resumo.status,
        saldoInicial: resumo.saldoInicial,
        totalVendas: resumo.totalVendas,
        totalDinheiro: resumo.totalDinheiro,
        totalPix: resumo.totalPix,
        totalDebito: resumo.totalDebito,
        totalCredito: resumo.totalCredito,
        suprimentos: resumo.suprimentos,
        sangrias: resumo.sangrias,
      };
      return snapshot;
    },

    async fecharAtomicamente(dados: DadosFechamentoPersistir): Promise<ResultadoFechamentoCaixa> {
      return db.transaction(async (tx) => {
        const [atual] = await tx
          .select()
          .from(pdvCaixaSessoes)
          .where(and(eq(pdvCaixaSessoes.id, dados.caixaSessaoId), eq(pdvCaixaSessoes.empresaId, dados.empresaId)))
          .for("update");

        if (!atual) {
          throw new ErroPdvCaixa("SESSAO_AUSENTE", "Sessão de caixa não encontrada para este terminal.");
        }
        if (atual.status !== "aberta") {
          throw new ErroPdvCaixa("SESSAO_JA_FECHADA", "Esta sessão de caixa já foi encerrada.");
        }

        const fechadoEm = new Date();
        const [gravado] = await tx
          .update(pdvCaixaSessoes)
          .set({
            status: "fechada",
            fechadoEm,
            saldoInformadoFechamento: dados.saldoInformado,
            saldoCalculadoFechamento: dados.saldoCalculado,
            divergencia: dados.divergencia,
            autorizacaoDivergenciaUsuarioId: dados.autorizacaoDivergenciaUsuarioId,
            observacaoFechamento: dados.observacaoFechamento,
          })
          .where(and(eq(pdvCaixaSessoes.id, dados.caixaSessaoId), eq(pdvCaixaSessoes.empresaId, dados.empresaId)))
          .returning();

        if (!gravado || gravado.status !== "fechada") {
          throw new ErroPdvCaixa("SESSAO_JA_FECHADA", "Não foi possível encerrar a sessão de caixa.");
        }

        await tx.insert(movimentosCaixa).values({
          empresaId: dados.empresaId,
          tipo: "fechamento",
          valor: dados.retirada,
          formaPagamento: "Dinheiro",
          descricao: dados.descricaoRetirada,
          usuarioId: dados.operadorId,
          caixaSessaoId: dados.caixaSessaoId,
        });

        await registrarAuditoria(
          {
            empresaId: dados.empresaId,
            usuarioId: dados.operadorId,
            entidade: "pdv_caixa_sessao",
            entidadeId: dados.caixaSessaoId,
            acao: "fechamento",
            descricao: `Fechamento da sessão #${dados.caixaSessaoId}`,
            dados: {
              saldoInformado: dados.saldoInformado,
              saldoCalculado: dados.saldoCalculado,
              divergencia: dados.divergencia,
              retirada: dados.retirada,
            },
          },
          tx,
        );

        return {
          caixaSessaoId: gravado.id,
          status: "fechada",
          saldoInformado: dados.saldoInformado,
          saldoCalculado: dados.saldoCalculado,
          divergencia: dados.divergencia,
          retirada: dados.retirada,
          saldoSugeridoProximaAbertura: Math.round((dados.saldoInformado - dados.retirada) * 100) / 100,
          fechadoEm,
        };
      });
    },

    async buscarUltimaSessaoFechada(empresaId, terminalId) {
      const [row] = await db
        .select()
        .from(pdvCaixaSessoes)
        .where(
          and(
            eq(pdvCaixaSessoes.empresaId, empresaId),
            eq(pdvCaixaSessoes.terminalId, terminalId),
            eq(pdvCaixaSessoes.status, "fechada"),
          ),
        )
        .orderBy(desc(pdvCaixaSessoes.fechadoEm), desc(pdvCaixaSessoes.id))
        .limit(1);
      return row ? mapSessao(row) : null;
    },

    async somarRetiradaFechamento(empresaId, caixaSessaoId) {
      const rows = await db
        .select({ valor: movimentosCaixa.valor })
        .from(movimentosCaixa)
        .where(
          and(
            eq(movimentosCaixa.empresaId, empresaId),
            eq(movimentosCaixa.caixaSessaoId, caixaSessaoId),
            eq(movimentosCaixa.tipo, "fechamento"),
          ),
        );
      return Math.round(rows.reduce((acc, row) => acc + Number(row.valor ?? 0), 0) * 100) / 100;
    },
  };
}
