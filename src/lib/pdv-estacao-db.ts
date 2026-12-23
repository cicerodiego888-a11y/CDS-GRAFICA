import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { pdvTerminais } from "@/db/schema";
import type { RepositorioPdvEstacao, TerminalEstacaoRegistro } from "@/lib/pdv-estacao";

function mapRow(row: typeof pdvTerminais.$inferSelect): TerminalEstacaoRegistro {
  return {
    id: row.id,
    empresaId: row.empresaId,
    codigo: row.codigo,
    nome: row.nome,
    ativo: row.ativo,
    estacaoId: row.estacaoId,
    estacaoSegredoHash: row.estacaoSegredoHash,
  };
}

export function repositorioPdvEstacaoDb(): RepositorioPdvEstacao {
  return {
    async buscarPorId(empresaId, id) {
      const [row] = await db
        .select()
        .from(pdvTerminais)
        .where(and(eq(pdvTerminais.id, id), eq(pdvTerminais.empresaId, empresaId)))
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async buscarPorEstacaoId(empresaId, estacaoId) {
      const [row] = await db
        .select()
        .from(pdvTerminais)
        .where(and(eq(pdvTerminais.empresaId, empresaId), eq(pdvTerminais.estacaoId, estacaoId)))
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async vincular(entrada) {
      const [row] = await db
        .update(pdvTerminais)
        .set({
          estacaoId: entrada.estacaoId,
          estacaoSegredoHash: entrada.estacaoSegredoHash,
        })
        .where(
          and(
            eq(pdvTerminais.id, entrada.terminalId),
            eq(pdvTerminais.empresaId, entrada.empresaId),
            isNull(pdvTerminais.estacaoId),
          ),
        )
        .returning();
      return row ? mapRow(row) : null;
    },

    async renovarHash(entrada) {
      const [row] = await db
        .update(pdvTerminais)
        .set({ estacaoSegredoHash: entrada.estacaoSegredoHash })
        .where(
          and(
            eq(pdvTerminais.id, entrada.terminalId),
            eq(pdvTerminais.empresaId, entrada.empresaId),
            eq(pdvTerminais.estacaoId, entrada.estacaoId),
          ),
        )
        .returning();
      return row ? mapRow(row) : null;
    },

    async revogar(entrada) {
      const [row] = await db
        .update(pdvTerminais)
        .set({ estacaoId: null, estacaoSegredoHash: null })
        .where(
          and(
            eq(pdvTerminais.id, entrada.terminalId),
            eq(pdvTerminais.empresaId, entrada.empresaId),
            eq(pdvTerminais.estacaoId, entrada.estacaoId),
          ),
        )
        .returning();
      return row ? mapRow(row) : null;
    },

    async atualizarNome(entrada) {
      const [row] = await db
        .update(pdvTerminais)
        .set({ nome: entrada.nome })
        .where(
          and(
            eq(pdvTerminais.id, entrada.terminalId),
            eq(pdvTerminais.empresaId, entrada.empresaId),
            eq(pdvTerminais.estacaoId, entrada.estacaoId),
          ),
        )
        .returning();
      return row ? mapRow(row) : null;
    },
  };
}
