import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { pdvTerminais } from "@/db/schema";
import type { DadosPdvTerminal, PdvTerminal, RepositorioPdvTerminais } from "@/lib/pdv-terminais";

function mapRow(row: typeof pdvTerminais.$inferSelect): PdvTerminal {
  return {
    id: row.id,
    empresaId: row.empresaId,
    codigo: row.codigo,
    nome: row.nome,
    ativo: row.ativo,
    f12Ativo: row.f12Ativo,
    criadoEm: row.criadoEm,
  };
}

export function repositorioPdvTerminaisDb(): RepositorioPdvTerminais {
  return {
    async codigoEmUso(empresaId, codigo, excetoId) {
      const [existente] = await db
        .select({ id: pdvTerminais.id })
        .from(pdvTerminais)
        .where(
          and(
            eq(pdvTerminais.empresaId, empresaId),
            eq(pdvTerminais.codigo, codigo),
            excetoId != null ? ne(pdvTerminais.id, excetoId) : undefined,
          ),
        )
        .limit(1);
      return Boolean(existente);
    },

    async criar(empresaId, dados: DadosPdvTerminal) {
      const [row] = await db
        .insert(pdvTerminais)
        .values({
          empresaId,
          codigo: dados.codigo,
          nome: dados.nome,
          ativo: true,
        })
        .returning();
      return mapRow(row);
    },

    async listar(empresaId, filtro) {
      const condicoes = [eq(pdvTerminais.empresaId, empresaId)];
      if (filtro?.apenasAtivos) condicoes.push(eq(pdvTerminais.ativo, true));
      const rows = await db
        .select()
        .from(pdvTerminais)
        .where(and(...condicoes))
        .orderBy(asc(pdvTerminais.codigo));
      return rows.map(mapRow);
    },

    async buscarPorId(empresaId, id) {
      const [row] = await db
        .select()
        .from(pdvTerminais)
        .where(and(eq(pdvTerminais.id, id), eq(pdvTerminais.empresaId, empresaId)))
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async atualizarAtivo(empresaId, id, ativo) {
      const [row] = await db
        .update(pdvTerminais)
        .set({ ativo })
        .where(and(eq(pdvTerminais.id, id), eq(pdvTerminais.empresaId, empresaId)))
        .returning();
      return row ? mapRow(row) : null;
    },
  };
}
