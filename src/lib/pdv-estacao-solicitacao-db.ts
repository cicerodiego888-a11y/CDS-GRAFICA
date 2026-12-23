import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { pdvEstacaoSolicitacoes, pdvTerminais } from "@/db/schema";
import type {
  RepositorioSolicitacaoEstacao,
  SolicitacaoEstacao,
} from "@/lib/pdv-estacao-solicitacao";

function mapRow(row: typeof pdvEstacaoSolicitacoes.$inferSelect): SolicitacaoEstacao {
  return {
    id: row.id,
    empresaId: row.empresaId,
    estacaoId: row.estacaoId,
    nomeSolicitado: row.nomeSolicitado,
    status: row.status as SolicitacaoEstacao["status"],
    terminalId: row.terminalId,
    decididoPor: row.decididoPor,
    decididoEm: row.decididoEm,
    motivo: row.motivo,
    criadoEm: row.criadoEm,
  };
}

export function repositorioSolicitacaoEstacaoDb(): RepositorioSolicitacaoEstacao {
  return {
    async buscarPendente(empresaId, estacaoId) {
      const [row] = await db
        .select()
        .from(pdvEstacaoSolicitacoes)
        .where(
          and(
            eq(pdvEstacaoSolicitacoes.empresaId, empresaId),
            eq(pdvEstacaoSolicitacoes.estacaoId, estacaoId),
            eq(pdvEstacaoSolicitacoes.status, "pendente"),
          ),
        )
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async buscarUltima(empresaId, estacaoId) {
      const [row] = await db
        .select()
        .from(pdvEstacaoSolicitacoes)
        .where(
          and(
            eq(pdvEstacaoSolicitacoes.empresaId, empresaId),
            eq(pdvEstacaoSolicitacoes.estacaoId, estacaoId),
          ),
        )
        .orderBy(desc(pdvEstacaoSolicitacoes.id))
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async buscarPorId(empresaId, id) {
      const [row] = await db
        .select()
        .from(pdvEstacaoSolicitacoes)
        .where(
          and(
            eq(pdvEstacaoSolicitacoes.id, id),
            eq(pdvEstacaoSolicitacoes.empresaId, empresaId),
          ),
        )
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async inserir(entrada) {
      const [row] = await db
        .insert(pdvEstacaoSolicitacoes)
        .values({
          empresaId: entrada.empresaId,
          estacaoId: entrada.estacaoId,
          nomeSolicitado: entrada.nomeSolicitado,
          estacaoSegredoHash: entrada.estacaoSegredoHash,
        })
        .returning();
      return mapRow(row);
    },

    async listar(empresaId) {
      const rows = await db
        .select()
        .from(pdvEstacaoSolicitacoes)
        .where(eq(pdvEstacaoSolicitacoes.empresaId, empresaId))
        .orderBy(desc(pdvEstacaoSolicitacoes.id))
        .limit(200);
      return rows.map(mapRow);
    },

    async codigoEmUso(empresaId, codigo) {
      const [row] = await db
        .select({ id: pdvTerminais.id })
        .from(pdvTerminais)
        .where(and(eq(pdvTerminais.empresaId, empresaId), eq(pdvTerminais.codigo, codigo)))
        .limit(1);
      return Boolean(row);
    },

    async aprovar(entrada) {
      return db.transaction(async (tx) => {
        const [solicitacao] = await tx
          .select()
          .from(pdvEstacaoSolicitacoes)
          .where(
            and(
              eq(pdvEstacaoSolicitacoes.id, entrada.solicitacaoId),
              eq(pdvEstacaoSolicitacoes.empresaId, entrada.empresaId),
              eq(pdvEstacaoSolicitacoes.status, "pendente"),
            ),
          )
          .limit(1);
        if (!solicitacao) return null;

        const [terminal] = await tx
          .insert(pdvTerminais)
          .values({
            empresaId: entrada.empresaId,
            codigo: entrada.codigo,
            nome: entrada.nome,
            ativo: true,
            estacaoId: solicitacao.estacaoId,
            estacaoSegredoHash: solicitacao.estacaoSegredoHash,
          })
          .returning({ id: pdvTerminais.id });

        const [atualizada] = await tx
          .update(pdvEstacaoSolicitacoes)
          .set({
            status: "aprovada",
            terminalId: terminal.id,
            decididoPor: entrada.usuarioId,
            decididoEm: new Date(),
          })
          .where(
            and(
              eq(pdvEstacaoSolicitacoes.id, solicitacao.id),
              eq(pdvEstacaoSolicitacoes.status, "pendente"),
            ),
          )
          .returning();
        if (!atualizada) throw new Error("concorrencia_na_aprovacao");
        return { solicitacao: mapRow(atualizada), terminalId: terminal.id };
      });
    },

    async rejeitar(entrada) {
      const [row] = await db
        .update(pdvEstacaoSolicitacoes)
        .set({
          status: "rejeitada",
          decididoPor: entrada.usuarioId,
          decididoEm: new Date(),
          motivo: entrada.motivo,
        })
        .where(
          and(
            eq(pdvEstacaoSolicitacoes.id, entrada.solicitacaoId),
            eq(pdvEstacaoSolicitacoes.empresaId, entrada.empresaId),
            eq(pdvEstacaoSolicitacoes.status, "pendente"),
          ),
        )
        .returning();
      return row ? mapRow(row) : null;
    },
  };
}
