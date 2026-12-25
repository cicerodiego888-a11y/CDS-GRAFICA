"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas, type EmpresaConfig } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErro, num } from "@/lib/utils";

const lista = (v: FormDataEntryValue | null) => String(v ?? "").split("\n").map((x) => x.trim()).filter(Boolean);

export async function salvarEmpresaAction() {
  redirect("/configuracoes-avancadas?erro=" + encodeURIComponent("O cadastro da empresa é exclusivo do Super Administrador, no Centro de Configurações."));
}

export async function salvarOperacionalAction(fd: FormData) {
  try {
    const s = await exigirPermissao("configuracoes.alterar");
    const [emp] = await db.select().from(empresas).where(eq(empresas.id, s.empresa.id));
    if (fd.get("mapaPagamentosAprovado") != null || fd.get("aprovarMapaPagamentos") != null) {
      throw new Error("A aprovação do mapa de pagamentos não pode ser alterada pela configuração comum.");
    }
    const atual: EmpresaConfig = emp.config ?? {};
    const etapas = lista(fd.get("etapasProducao"));
    if (etapas.length < 2) throw new Error("Defina ao menos duas etapas de produção.");
    const config: EmpresaConfig = {
      ...atual,
      etapasProducao: etapas,
      setores: lista(fd.get("setores")),
      formasPagamento: lista(fd.get("formasPagamento")),
      validadeOrcamentoDias: Math.round(num(fd.get("validadeOrcamentoDias"), 7)),
      prazoPadraoDias: Math.round(num(fd.get("prazoPadraoDias"), 5)),
      descontoMaximoPercentual: num(fd.get("descontoMaximoPercentual"), 10),
    };
    await db.update(empresas).set({ config }).where(eq(empresas.id, s.empresa.id));
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "empresa", entidadeId: s.empresa.id, acao: "editar_operacional", dados: config });
  } catch (e) {
    redirect(`/configuracoes?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/configuracoes?msg=${encodeURIComponent("Configurações operacionais salvas.")}`);
}
