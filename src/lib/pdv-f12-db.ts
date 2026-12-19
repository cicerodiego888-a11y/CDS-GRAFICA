import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { pdvCaixaSessoes, pdvTerminais } from "@/db/schema";
import { ErroPdvF12, type RepositorioPdvF12, type SessaoCaixaF12Row } from "@/lib/pdv-f12";

function mapRow(row: {
  id: number;
  empresaId: number;
  terminalId: number;
  status: string;
  f12Ativo: boolean;
  f12AlteradoEm: Date | null;
  abertoEm: Date;
  terminalCodigo: string;
  terminalNome: string;
}): SessaoCaixaF12Row {
  return {
    id: row.id,
    empresaId: row.empresaId,
    terminalId: row.terminalId,
    status: row.status,
    f12Ativo: row.f12Ativo === true,
    f12AlteradoEm: row.f12AlteradoEm,
    abertoEm: row.abertoEm,
    terminalCodigo: row.terminalCodigo,
    terminalNome: row.terminalNome,
  };
}

const selecao = {
  id: pdvCaixaSessoes.id,
  empresaId: pdvCaixaSessoes.empresaId,
  terminalId: pdvCaixaSessoes.terminalId,
  status: pdvCaixaSessoes.status,
  f12Ativo: pdvCaixaSessoes.f12Ativo,
  f12AlteradoEm: pdvCaixaSessoes.f12AlteradoEm,
  abertoEm: pdvCaixaSessoes.abertoEm,
  terminalCodigo: pdvTerminais.codigo,
  terminalNome: pdvTerminais.nome,
};

export function repositorioPdvF12Db(): RepositorioPdvF12 {
  return {
    async listarSessoesAbertas(empresaId) {
      const rows = await db
        .select(selecao)
        .from(pdvCaixaSessoes)
        .innerJoin(pdvTerminais, eq(pdvCaixaSessoes.terminalId, pdvTerminais.id))
        .where(and(eq(pdvCaixaSessoes.empresaId, empresaId), eq(pdvCaixaSessoes.status, "aberta")));
      return rows.map(mapRow);
    },

    async buscarSessao(empresaId, caixaSessaoId) {
      const [row] = await db
        .select(selecao)
        .from(pdvCaixaSessoes)
        .innerJoin(pdvTerminais, eq(pdvCaixaSessoes.terminalId, pdvTerminais.id))
        .where(and(eq(pdvCaixaSessoes.empresaId, empresaId), eq(pdvCaixaSessoes.id, caixaSessaoId)))
        .limit(1);
      return row ? mapRow(row) : null;
    },

    async atualizarF12({ empresaId, caixaSessaoId, usuarioId, ativo }) {
      return db.transaction(async (tx) => {
        const [atual] = await tx
          .select()
          .from(pdvCaixaSessoes)
          .where(and(eq(pdvCaixaSessoes.empresaId, empresaId), eq(pdvCaixaSessoes.id, caixaSessaoId)))
          .for("update");
        if (!atual) {
          throw new ErroPdvF12("CAIXA_AUSENTE", "Sessão de caixa não encontrada.");
        }
        if (atual.status !== "aberta") {
          throw new ErroPdvF12("SESSAO_CAIXA_FECHADA", "Sessão de caixa encerrada não pode alterar o F12.");
        }
        const agora = new Date();
        const [gravado] = await tx
          .update(pdvCaixaSessoes)
          .set({
            f12Ativo: ativo,
            f12AlteradoEm: agora,
            f12AlteradoPor: usuarioId,
          })
          .where(and(eq(pdvCaixaSessoes.id, caixaSessaoId), eq(pdvCaixaSessoes.empresaId, empresaId)))
          .returning();
        const [terminal] = await tx
          .select({ codigo: pdvTerminais.codigo, nome: pdvTerminais.nome })
          .from(pdvTerminais)
          .where(eq(pdvTerminais.id, gravado.terminalId))
          .limit(1);
        return mapRow({
          id: gravado.id,
          empresaId: gravado.empresaId,
          terminalId: gravado.terminalId,
          status: gravado.status,
          f12Ativo: gravado.f12Ativo,
          f12AlteradoEm: gravado.f12AlteradoEm,
          abertoEm: gravado.abertoEm,
          terminalCodigo: terminal?.codigo ?? "",
          terminalNome: terminal?.nome ?? "",
        });
      });
    },
  };
}
