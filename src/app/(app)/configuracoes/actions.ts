"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas, type EmpresaConfig } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErro, num, str } from "@/lib/utils";

const lista = (v: FormDataEntryValue | null) => String(v ?? "").split("\n").map((x) => x.trim()).filter(Boolean);

export async function salvarEmpresaAction(fd: FormData) {
  try {
    const s = await exigirPermissao("configuracoes.alterar");
    await db.update(empresas).set({
      razaoSocial: str(fd.get("razaoSocial")) ?? s.empresa.razaoSocial,
      nomeFantasia: str(fd.get("nomeFantasia")),
      cnpj: str(fd.get("cnpj"))?.replace(/\D/g, "") ?? null,
      inscricaoEstadual: str(fd.get("inscricaoEstadual")),
      inscricaoMunicipal: str(fd.get("inscricaoMunicipal")),
      regimeTributario: str(fd.get("regimeTributario")) ?? "simples_nacional",
      telefone: str(fd.get("telefone")), whatsapp: str(fd.get("whatsapp")), email: str(fd.get("email")),
      cep: str(fd.get("cep")), endereco: str(fd.get("endereco")), numero: str(fd.get("numero")), bairro: str(fd.get("bairro")), cidade: str(fd.get("cidade")), uf: str(fd.get("uf"))?.toUpperCase() ?? null, codigoMunicipioIbge: str(fd.get("codigoMunicipioIbge")),
    }).where(eq(empresas.id, s.empresa.id));
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "empresa", entidadeId: s.empresa.id, acao: "editar_dados" });
  } catch (e) {
    redirect(`/configuracoes?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/configuracoes?msg=${encodeURIComponent("Dados da empresa salvos.")}`);
}

export async function salvarOperacionalAction(fd: FormData) {
  try {
    const s = await exigirPermissao("configuracoes.alterar");
    const [emp] = await db.select().from(empresas).where(eq(empresas.id, s.empresa.id));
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

export async function salvarFiscalAction(fd: FormData) {
  try {
    const s = await exigirPermissao("configuracoes.alterar");
    const [emp] = await db.select().from(empresas).where(eq(empresas.id, s.empresa.id));
    const atual: EmpresaConfig = emp.config ?? {};
    const ambiente = (str(fd.get("ambiente")) ?? "homologacao") as "homologacao" | "producao";
    const certificadoConfigurado = fd.get("certificadoConfigurado") === "on";
    const transmissaoProducaoAutorizada = fd.get("transmissaoProducaoAutorizada") === "on";
    if (ambiente === "producao" && (!certificadoConfigurado || !transmissaoProducaoAutorizada)) throw new Error("Produção exige certificado configurado e autorização expressa de transmissão após homologação.");
    const config: EmpresaConfig = {
      ...atual,
      fiscal: {
        ...(atual.fiscal ?? {}),
        ambiente,
        serieNfe: str(fd.get("serieNfe")) ?? "1",
        serieNfse: str(fd.get("serieNfse")) ?? "NFS",
        proximoNumeroNfe: Math.max(atual.fiscal?.proximoNumeroNfe ?? 1, Math.round(num(fd.get("proximoNumeroNfe"), 1))),
        proximoNumeroNfse: Math.max(atual.fiscal?.proximoNumeroNfse ?? 1, Math.round(num(fd.get("proximoNumeroNfse"), 1))),
        provedorNfse: str(fd.get("provedorNfse")) ?? "padrao_nacional",
        certificadoConfigurado,
        certificadoValidade: str(fd.get("certificadoValidade")) ?? undefined,
        transmissaoProducaoAutorizada,
        cfopPadrao: str(fd.get("cfopPadrao")) ?? "5101",
        aliquotaIss: num(fd.get("aliquotaIss"), 5),
        codigoServicoPadrao: str(fd.get("codigoServicoPadrao")) ?? "13.05",
      },
    };
    await db.update(empresas).set({ config }).where(eq(empresas.id, s.empresa.id));
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "empresa", entidadeId: s.empresa.id, acao: "editar_fiscal", dados: config.fiscal });
  } catch (e) {
    redirect(`/configuracoes?erro=${encodeURIComponent(mensagemErro(e))}#fiscal`);
  }
  redirect(`/configuracoes?msg=${encodeURIComponent("Configurações fiscais salvas.")}#fiscal`);
}
