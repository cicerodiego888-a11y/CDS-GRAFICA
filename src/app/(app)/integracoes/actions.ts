"use server";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { chavesApi } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { gerarChaveApi } from "@/lib/api-auth";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErro, str } from "@/lib/utils";

export async function criarChaveAction(fd: FormData) {
  let segredo = "";
  try {
    const s = await exigirPermissao("integracoes.gerenciar");
    const nome = str(fd.get("nome")) ?? "CDS Sistemas";
    const escopos = ["clientes:ler", "clientes:escrever", "pedidos:ler", "indicadores:ler"].filter((e) => fd.get(`escopo:${e}`) === "on");
    if (!escopos.length) throw new Error("Selecione ao menos um escopo.");
    const k = gerarChaveApi();
    segredo = k.segredo;
    await db.insert(chavesApi).values({ empresaId: s.empresa.id, nome, chaveHash: k.hash, prefixo: k.prefixo, escopos });
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "chave_api", acao: "criar", descricao: nome, dados: { escopos } });
  } catch (e) {
    redirect(`/integracoes?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/integracoes?nova=${encodeURIComponent(segredo)}`);
}

export async function revogarChaveAction(fd: FormData) {
  const s = await exigirPermissao("integracoes.gerenciar");
  const id = Number(fd.get("id"));
  await db.update(chavesApi).set({ ativa: false }).where(and(eq(chavesApi.id, id), eq(chavesApi.empresaId, s.empresa.id)));
  await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "chave_api", entidadeId: id, acao: "revogar" });
  redirect(`/integracoes?msg=${encodeURIComponent("Chave revogada.")}`);
}
