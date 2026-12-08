import { db } from "@/db";
import { auditoria, notificacoes, eventosIntegracao } from "@/db/schema";
import { redigirDadosAuditoria, redigirTextoAuditoria } from "@/lib/audit-redaction";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

export async function registrarAuditoria(
  params: { empresaId: number; usuarioId?: number | null; entidade: string; entidadeId?: number | null; acao: string; descricao?: string; dados?: unknown },
  tx: Tx = db,
) {
  await tx.insert(auditoria).values({
    empresaId: params.empresaId,
    usuarioId: params.usuarioId ?? null,
    entidade: redigirTextoAuditoria(params.entidade),
    entidadeId: params.entidadeId ?? null,
    acao: redigirTextoAuditoria(params.acao),
    descricao: params.descricao ? redigirTextoAuditoria(params.descricao) : null,
    dados: params.dados === undefined ? null : redigirDadosAuditoria(params.dados),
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
    evento: redigirTextoAuditoria(params.evento),
    entidade: params.entidade ? redigirTextoAuditoria(params.entidade) : null,
    entidadeId: params.entidadeId ?? null,
    idExterno: params.idExterno ? redigirTextoAuditoria(params.idExterno) : null,
    status: params.status ?? "sucesso",
    mensagem: params.mensagem ? redigirTextoAuditoria(params.mensagem) : null,
    payload: params.payload === undefined ? null : redigirDadosAuditoria(params.payload),
  });
}
