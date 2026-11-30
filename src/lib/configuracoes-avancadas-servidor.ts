import "server-only";

import { count, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { empresas, usuarios } from "@/db/schema";
import { COOKIE_SESSAO, getSessao } from "@/lib/auth";
import {
  COOKIE_ACESSO_AVANCADO,
  decidirAcessoAvancado,
  ehSuperAdmin,
  modoInstalacao,
  provaAcessoAvancadoValida,
  type DadosEmpresa,
  type DecisaoAcessoAvancado,
} from "@/lib/implantacao-empresa";

export async function quantidadeEmpresas() {
  const [{ c }] = await db.select({ c: count() }).from(empresas);
  return Number(c);
}

export async function carregarAcessoAvancado(): Promise<{
  decisao: DecisaoAcessoAvancado;
  empresa: (DadosEmpresa & { id: number }) | null;
}> {
  const modo = modoInstalacao();
  const total = await quantidadeEmpresas();
  const sessao = await getSessao();
  const jar = await cookies();
  const sessaoId = jar.get(COOKIE_SESSAO)?.value;
  const token = jar.get(COOKIE_ACESSO_AVANCADO)?.value;
  let provaValida = false;
  if (sessao && sessaoId && token && ehSuperAdmin(sessao.usuario.perfil)) {
    const [usuario] = await db.select({ senhaHash: usuarios.senhaHash }).from(usuarios).where(eq(usuarios.id, sessao.usuario.id));
    provaValida = Boolean(usuario && provaAcessoAvancadoValida(token, sessaoId, usuario.senhaHash, Date.now()));
  }
  const decisao = decidirAcessoAvancado({
    modo,
    quantidadeEmpresas: total,
    autenticado: Boolean(sessao),
    perfil: sessao?.usuario.perfil ?? null,
    provaValida,
  });
  if (decisao.tipo !== "liberado" || !sessao) return { decisao, empresa: null };
  const [empresa] = await db.select().from(empresas).where(eq(empresas.id, sessao.empresa.id));
  if (!empresa) return { decisao, empresa: null };
  return {
    decisao,
    empresa: {
      id: empresa.id,
      razaoSocial: empresa.razaoSocial,
      nomeFantasia: empresa.nomeFantasia,
      cnpj: empresa.cnpj ?? "",
      inscricaoEstadual: empresa.inscricaoEstadual,
      inscricaoMunicipal: empresa.inscricaoMunicipal,
      regimeTributario: (empresa.regimeTributario ?? "simples_nacional") as DadosEmpresa["regimeTributario"],
      telefone: empresa.telefone,
      whatsapp: empresa.whatsapp,
      email: empresa.email,
      cep: empresa.cep,
      endereco: empresa.endereco,
      numero: empresa.numero,
      bairro: empresa.bairro,
      cidade: empresa.cidade ?? "",
      uf: empresa.uf ?? "",
      codigoMunicipioIbge: empresa.codigoMunicipioIbge,
    },
  };
}
