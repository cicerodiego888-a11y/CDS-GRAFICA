"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orcamentos } from "@/db/schema";
import { infoRequisicao } from "@/lib/auth";
import { aprovarEConverterOrcamento, reprovarOrcamento } from "@/lib/comercial";
import { mensagemErro, str } from "@/lib/utils";

export async function aprovacaoPublicaAction(fd: FormData) {
  const token = String(fd.get("token"));
  const acao = String(fd.get("acao"));
  try {
    const [o] = await db.select().from(orcamentos).where(eq(orcamentos.tokenAprovacao, token));
    if (!o) throw new Error("Link inválido.");
    const nome = str(fd.get("nome"));
    if (!nome) throw new Error("Informe seu nome para registrar a decisão.");
    const { ip, userAgent } = await infoRequisicao();
    if (acao === "aprovar") {
      await aprovarEConverterOrcamento({ orcamentoId: o.id, canal: "link", nomeResponsavel: nome, ip, userAgent, observacao: str(fd.get("observacao")) });
    } else {
      await reprovarOrcamento({ orcamentoId: o.id, canal: "link", motivo: str(fd.get("observacao")), nomeResponsavel: nome, ip, userAgent });
    }
  } catch (e) {
    redirect(`/aprovacao/${token}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/aprovacao/${token}?ok=1`);
}
