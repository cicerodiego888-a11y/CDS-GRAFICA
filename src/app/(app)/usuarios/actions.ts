"use server";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { exigirPermissao, exigirSessao, hashSenha, MODULOS_PERMISSAO, PERFIS, verificarSenha } from "@/lib/auth";
import { perfilAtribuivelNoCadastroDeUsuarios, podeAlterarUsuarioExistente } from "@/lib/implantacao-empresa";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErro, str } from "@/lib/utils";

export async function salvarUsuarioAction(fd: FormData) {
  const id = Number(fd.get("id") || 0);
  try {
    const s = await exigirPermissao("usuarios.gerenciar");
    const nome = str(fd.get("nome"));
    const email = str(fd.get("email"))?.toLowerCase();
    const perfil = str(fd.get("perfil")) ?? "operador";
    if (!nome || !email) throw new Error("Nome e e-mail são obrigatórios.");
    if (!PERFIS[perfil] || !perfilAtribuivelNoCadastroDeUsuarios(perfil)) {
      throw new Error("O perfil Super Administrador não pode ser atribuído por esta tela.");
    }
    const extras: string[] = [];
    for (const [mod, acoes] of Object.entries(MODULOS_PERMISSAO)) for (const a of acoes) if (fd.get(`perm:${mod}.${a}`) === "on") extras.push(`${mod}.${a}`);
    const senha = str(fd.get("senha"));
    if (id) {
      const [atual] = await db.select().from(usuarios).where(and(eq(usuarios.id, id), eq(usuarios.empresaId, s.empresa.id)));
      if (!atual) throw new Error("Usuário não encontrado.");
      if (!podeAlterarUsuarioExistente(atual.perfil)) throw new Error("Acesso negado. Apenas Super Administrador.");
      await db.update(usuarios).set({ nome, email, perfil, setor: str(fd.get("setor")), permissoes: extras, ...(senha ? { senhaHash: hashSenha(senha) } : {}) }).where(and(eq(usuarios.id, id), eq(usuarios.empresaId, s.empresa.id)));
    } else {
      if (!senha || senha.length < 6) throw new Error("Senha inicial com ao menos 6 caracteres.");
      await db.insert(usuarios).values({ empresaId: s.empresa.id, nome, email, perfil, setor: str(fd.get("setor")), permissoes: extras, senhaHash: hashSenha(senha) });
    }
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "usuario", entidadeId: id || null, acao: id ? "editar" : "criar", descricao: `${nome} (${perfil})`, dados: { extras } });
  } catch (e) {
    redirect(`/usuarios?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/usuarios?msg=${encodeURIComponent("Usuário salvo.")}`);
}

export async function alternarUsuarioAction(fd: FormData) {
  const id = Number(fd.get("id"));
  try {
    const s = await exigirPermissao("usuarios.gerenciar");
    if (id === s.usuario.id) throw new Error("Você não pode bloquear o próprio acesso.");
    const [u] = await db.select().from(usuarios).where(and(eq(usuarios.id, id), eq(usuarios.empresaId, s.empresa.id)));
    if (!u) throw new Error("Usuário não encontrado.");
    if (!podeAlterarUsuarioExistente(u.perfil)) throw new Error("Acesso negado. Apenas Super Administrador.");
    if (u) {
      await db.update(usuarios).set({ ativo: !u.ativo }).where(eq(usuarios.id, id));
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "usuario", entidadeId: id, acao: u.ativo ? "bloquear" : "ativar" });
    }
  } catch (e) {
    redirect(`/usuarios?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/usuarios?msg=${encodeURIComponent("Situação atualizada.")}`);
}

export async function alterarSenhaAction(fd: FormData) {
  try {
    const s = await exigirSessao();
    const atual = String(fd.get("atual") ?? "");
    const nova = String(fd.get("nova") ?? "");
    const [u] = await db.select().from(usuarios).where(eq(usuarios.id, s.usuario.id));
    if (!u || !verificarSenha(atual, u.senhaHash)) throw new Error("Senha atual incorreta.");
    if (nova.length < 6) throw new Error("Nova senha com ao menos 6 caracteres.");
    await db.update(usuarios).set({ senhaHash: hashSenha(nova) }).where(eq(usuarios.id, u.id));
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "usuario", entidadeId: u.id, acao: "alterar_senha" });
  } catch (e) {
    redirect(`/usuarios?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/usuarios?msg=${encodeURIComponent("Senha alterada.")}`);
}
