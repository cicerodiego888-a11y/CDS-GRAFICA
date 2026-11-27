"use server";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErro, num, str } from "@/lib/utils";

function dadosDoForm(fd: FormData) {
  return {
    tipoPessoa: str(fd.get("tipoPessoa")) ?? "PF",
    nome: str(fd.get("nome")) ?? "",
    nomeFantasia: str(fd.get("nomeFantasia")),
    documento: str(fd.get("documento"))?.replace(/\D/g, "") ?? null,
    inscricaoEstadual: str(fd.get("inscricaoEstadual")),
    inscricaoMunicipal: str(fd.get("inscricaoMunicipal")),
    telefone: str(fd.get("telefone")),
    whatsapp: str(fd.get("whatsapp")),
    email: str(fd.get("email")),
    cep: str(fd.get("cep")),
    endereco: str(fd.get("endereco")),
    numero: str(fd.get("numero")),
    bairro: str(fd.get("bairro")),
    cidade: str(fd.get("cidade")),
    uf: str(fd.get("uf"))?.toUpperCase() ?? null,
    observacoes: str(fd.get("observacoes")),
    observacoesInternas: str(fd.get("observacoesInternas")),
    limiteCredito: num(fd.get("limiteCredito")),
    exigirLimiteCredito: fd.get("exigirLimiteCredito") === "on",
    bloqueado: fd.get("bloqueado") === "on",
    ativo: fd.get("ativo") !== "off",
  };
}

export async function salvarClienteAction(fd: FormData) {
  const id = Number(fd.get("id") || 0);
  let destino = "/clientes";
  try {
    const s = await exigirPermissao(id ? "clientes.editar" : "clientes.criar");
    const dados = dadosDoForm(fd);
    if (!dados.nome) throw new Error("Nome é obrigatório.");
    if (dados.exigirLimiteCredito && str(fd.get("limiteCredito")) === null) {
      throw new Error("Informe o limite de crédito para este cliente.");
    }
    if (dados.documento) {
      const [dup] = await db.select({ id: clientes.id }).from(clientes).where(and(eq(clientes.empresaId, s.empresa.id), eq(clientes.documento, dados.documento))).limit(1);
      if (dup && dup.id !== id) throw new Error("Já existe um cliente com este CPF/CNPJ (política de identidade única).");
    }
    if (id) {
      await db.update(clientes).set(dados).where(and(eq(clientes.id, id), eq(clientes.empresaId, s.empresa.id)));
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "cliente", entidadeId: id, acao: "editar", descricao: `Cliente ${dados.nome} atualizado` });
      destino = `/clientes/${id}?msg=${encodeURIComponent("Cliente atualizado.")}`;
    } else {
      const [novo] = await db.insert(clientes).values({ ...dados, empresaId: s.empresa.id }).returning({ id: clientes.id });
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "cliente", entidadeId: novo.id, acao: "criar", descricao: `Cliente ${dados.nome} cadastrado` });
      destino = `/clientes/${novo.id}?msg=${encodeURIComponent("Cliente cadastrado.")}`;
    }
  } catch (e) {
    destino = `${id ? `/clientes/${id}/editar` : "/clientes/novo"}?erro=${encodeURIComponent(mensagemErro(e))}`;
  }
  redirect(destino);
}

export async function alternarAtivoClienteAction(fd: FormData) {
  const id = Number(fd.get("id"));
  const s = await exigirPermissao("clientes.editar");
  const [c] = await db.select().from(clientes).where(and(eq(clientes.id, id), eq(clientes.empresaId, s.empresa.id)));
  if (c) {
    await db.update(clientes).set({ ativo: !c.ativo }).where(eq(clientes.id, id));
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "cliente", entidadeId: id, acao: c.ativo ? "inativar" : "reativar" });
  }
  redirect(`/clientes/${id}`);
}
