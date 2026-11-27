import "server-only";
import { db } from "@/db";
import { auditoria, notificacoes, eventosIntegracao } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

export async function registrarAuditoria(
  params: { empresaId: number; usuarioId?: number | null; entidade: string; entidadeId?: number | null; acao: string; descricao?: string; dados?: unknown },
  tx: Tx = db,
) {
  await tx.insert(auditoria).values({
    empresaId: params.empresaId,
    usuarioId: params.usuarioId ?? null,
    entidade: params.entidade,
    entidadeId: params.entidadeId ?? null,
    acao: params.acao,
    descricao: params.descricao ?? null,
    dados: params.dados ?? null,
  });
}

export async function notificar(
  params: { empresaId: number; usuarioId?: number | null; tipo: string; titulo: string; mensagem?: string; link?: string },
  tx: Tx = db,
) {
  await tx.insert(notificacoes).values({
    empresaId: params.empresaId,
    usuarioId: params.usuarioId ?? null,
    tipo: params.tipo,
    titulo: params.titulo,
    mensagem: params.mensagem ?? null,
    link: params.link ?? null,
  });
}

export async function registrarEventoIntegracao(
  params: { empresaId: number; direcao: "entrada" | "saida"; evento: string; entidade?: string; entidadeId?: number | null; idExterno?: string | null; status?: "sucesso" | "falha" | "pendente"; mensagem?: string; payload?: unknown },
  tx: Tx = db,
) {
  await tx.insert(eventosIntegracao).values({
    empresaId: params.empresaId,
    direcao: params.direcao,
    evento: params.evento,
    entidade: params.entidade ?? null,
    entidadeId: params.entidadeId ?? null,
    idExterno: params.idExterno ?? null,
    status: params.status ?? "sucesso",
    mensagem: params.mensagem ?? null,
    payload: params.payload ?? null,
  });
}
