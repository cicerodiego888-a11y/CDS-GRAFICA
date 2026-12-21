import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas, pdvTerminais } from "@/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import {
  ErroF12Configuracao,
  estadoF12Configuracao,
  type EstadoF12Configuracao,
} from "@/lib/f12-configuracao";

export async function consultarF12Erp(empresaId: number): Promise<EstadoF12Configuracao> {
  const [empresa] = await db
    .select({ ativo: empresas.f12ErpAtivo })
    .from(empresas)
    .where(eq(empresas.id, empresaId))
    .limit(1);
  if (!empresa) {
    throw new ErroF12Configuracao("EMPRESA_AUSENTE", "Empresa não encontrada.");
  }
  return estadoF12Configuracao(empresa.ativo);
}

export async function alterarF12Erp(entrada: {
  empresaId: number;
  usuarioId: number;
  ativo: boolean;
}): Promise<EstadoF12Configuracao> {
  return db.transaction(async (tx) => {
    const [atual] = await tx
      .select({ ativo: empresas.f12ErpAtivo })
      .from(empresas)
      .where(eq(empresas.id, entrada.empresaId))
      .for("update");
    if (!atual) {
      throw new ErroF12Configuracao("EMPRESA_AUSENTE", "Empresa não encontrada.");
    }

    const [gravada] = await tx
      .update(empresas)
      .set({ f12ErpAtivo: entrada.ativo })
      .where(eq(empresas.id, entrada.empresaId))
      .returning({ ativo: empresas.f12ErpAtivo });
    if (atual.ativo !== entrada.ativo) {
      await registrarAuditoria(
        {
          empresaId: entrada.empresaId,
          usuarioId: entrada.usuarioId,
          entidade: "empresa",
          entidadeId: entrada.empresaId,
          acao: "alterar_f12_erp",
          dados: { anterior: atual.ativo, atual: entrada.ativo },
        },
        tx,
      );
    }
    return estadoF12Configuracao(gravada.ativo);
  });
}

export async function consultarF12Terminal(
  empresaId: number,
  terminalId: number,
): Promise<EstadoF12Configuracao> {
  const [terminal] = await db
    .select({ ativo: pdvTerminais.f12Ativo })
    .from(pdvTerminais)
    .where(and(eq(pdvTerminais.empresaId, empresaId), eq(pdvTerminais.id, terminalId)))
    .limit(1);
  if (!terminal) {
    throw new ErroF12Configuracao("TERMINAL_AUSENTE", "Terminal não encontrado nesta empresa.");
  }
  return estadoF12Configuracao(terminal.ativo);
}

export async function alterarF12Terminal(entrada: {
  empresaId: number;
  terminalId: number;
  usuarioId: number;
  ativo: boolean;
}): Promise<EstadoF12Configuracao> {
  return db.transaction(async (tx) => {
    const [atual] = await tx
      .select({ ativo: pdvTerminais.f12Ativo })
      .from(pdvTerminais)
      .where(and(eq(pdvTerminais.empresaId, entrada.empresaId), eq(pdvTerminais.id, entrada.terminalId)))
      .for("update");
    if (!atual) {
      throw new ErroF12Configuracao("TERMINAL_AUSENTE", "Terminal não encontrado nesta empresa.");
    }

    const [gravada] = await tx
      .update(pdvTerminais)
      .set({ f12Ativo: entrada.ativo })
      .where(and(eq(pdvTerminais.empresaId, entrada.empresaId), eq(pdvTerminais.id, entrada.terminalId)))
      .returning({ ativo: pdvTerminais.f12Ativo });
    if (atual.ativo !== entrada.ativo) {
      await registrarAuditoria(
        {
          empresaId: entrada.empresaId,
          usuarioId: entrada.usuarioId,
          entidade: "pdv_terminal",
          entidadeId: entrada.terminalId,
          acao: "alterar_f12_terminal",
          dados: { anterior: atual.ativo, atual: entrada.ativo },
        },
        tx,
      );
    }
    return estadoF12Configuracao(gravada.ativo);
  });
}
