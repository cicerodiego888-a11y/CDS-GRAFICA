"use server";

import { redirect } from "next/navigation";
import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { notificacoes, usuarios } from "@/db/schema";
import { criarSessao, encerrarSessao, getSessao, verificarSenha } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";

export async function entrarAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const senha = String(formData.get("senha") ?? "");
  const [u] = await db.select().from(usuarios).where(eq(usuarios.email, email)).limit(1);
  if (!u || !u.ativo || !verificarSenha(senha, u.senhaHash)) {
    redirect(`/login?erro=${encodeURIComponent("E-mail ou senha inválidos.")}`);
  }
  await criarSessao(u.id);
  await registrarAuditoria({ empresaId: u.empresaId, usuarioId: u.id, entidade: "usuario", entidadeId: u.id, acao: "login", descricao: `Acesso de ${u.nome}` });
  redirect("/");
}

export async function sairAction() {
  await encerrarSessao();
  redirect("/login");
}

export async function marcarLidasAction() {
  const s = await getSessao();
  if (!s) return;
  await db
    .update(notificacoes)
    .set({ lida: true })
    .where(and(eq(notificacoes.empresaId, s.empresa.id), or(isNull(notificacoes.usuarioId), eq(notificacoes.usuarioId, s.usuario.id))));
}
