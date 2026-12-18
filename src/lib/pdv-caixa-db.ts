import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { movimentosCaixa, pdvCaixaSessoes } from "@/db/schema";
import {
  ErroPdvCaixa,
  type DadosAberturaCaixaPersistir,
  type MovimentoAberturaCaixa,
  type PdvCaixaSessao,
  type RepositorioAberturaCaixa,
  type RepositorioConsultaCaixaSessao,
} from "@/lib/pdv-caixa";

function isUniqueSessaoAberta(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; constraint?: string; detail?: string; message?: string };
  if (e.code !== "23505") return false;
  const blob = `${e.constraint ?? ""} ${e.detail ?? ""} ${e.message ?? ""}`;
  return blob.includes("pdv_caixa_sessoes_aberta_terminal");
}

function mapSessao(row: typeof pdvCaixaSessoes.$inferSelect): PdvCaixaSessao {
  return {
    id: row.id,
    empresaId: row.empresaId,
    terminalId: row.terminalId,
    operadorId: row.operadorId,
    status: "aberta",
    saldoAbertura: Number(row.saldoAbertura),
    abertoEm: row.abertoEm,
  };
}

function mapMovimento(row: typeof movimentosCaixa.$inferSelect): MovimentoAberturaCaixa {
  return {
    id: row.id,
    empresaId: row.empresaId,
    tipo: "abertura",
    valor: Number(row.valor),
    descricao: row.descricao,
    usuarioId: row.usuarioId!,
    caixaSessaoId: row.caixaSessaoId!,
    criadoEm: row.criadoEm,
  };
}

export function repositorioAberturaCaixaDb(): RepositorioAberturaCaixa {
  return {
    async abrirAtomicamente(dados: DadosAberturaCaixaPersistir) {
      try {
        return await db.transaction(async (tx) => {
          const [sessaoRow] = await tx
            .insert(pdvCaixaSessoes)
            .values({
              empresaId: dados.empresaId,
              terminalId: dados.terminalId,
              operadorId: dados.operadorId,
              status: "aberta",
              saldoAbertura: dados.saldoAbertura,
            })
            .returning();

          const [movRow] = await tx
            .insert(movimentosCaixa)
            .values({
              empresaId: dados.empresaId,
              tipo: "abertura",
              valor: dados.saldoAbertura,
              formaPagamento: "Dinheiro",
              descricao: dados.descricaoMovimento,
              usuarioId: dados.operadorId,
              caixaSessaoId: sessaoRow.id,
            })
            .returning();

          if (!movRow?.id || movRow.caixaSessaoId !== sessaoRow.id) {
            throw new ErroPdvCaixa(
              "MOVIMENTO_ABERTURA_FALHOU",
              "Falha ao registrar movimento de abertura.",
            );
          }

          return {
            sessao: mapSessao(sessaoRow),
            movimento: mapMovimento(movRow),
          };
        });
      } catch (error) {
        if (error instanceof ErroPdvCaixa) throw error;
        if (isUniqueSessaoAberta(error)) {
          throw new ErroPdvCaixa(
            "SESSAO_JA_ABERTA",
            "Já existe uma sessão de caixa aberta neste terminal.",
          );
        }
        throw error;
      }
    },
  };
}

/** CG-PDV-06 — consulta read-only da sessão aberta por terminal. */
export function repositorioConsultaCaixaSessaoDb(): RepositorioConsultaCaixaSessao {
  return {
    async buscarAbertaPorTerminal(empresaId, terminalId) {
      const [row] = await db
        .select()
        .from(pdvCaixaSessoes)
        .where(
          and(
            eq(pdvCaixaSessoes.empresaId, empresaId),
            eq(pdvCaixaSessoes.terminalId, terminalId),
            eq(pdvCaixaSessoes.status, "aberta"),
          ),
        )
        .limit(1);
      return row ? mapSessao(row) : null;
    },
  };
}
