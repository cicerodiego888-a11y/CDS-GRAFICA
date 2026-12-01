"use server";

import { count, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { empresas, usuarios, type EmpresaConfig } from "@/db/schema";
import { COOKIE_SESSAO, criarSessao, getSessao, hashSenha, verificarSenha } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { quantidadeEmpresas } from "@/lib/configuracoes-avancadas-servidor";
import {
  COOKIE_ACESSO_AVANCADO,
  DURACAO_ACESSO_AVANCADO_MS,
  cadastrarEmpresaInicial,
  decidirAcessoAvancado,
  editarEmpresaExistente,
  ehSuperAdmin,
  emitirProvaAcessoAvancado,
  modoInstalacao,
  provaAcessoAvancadoValida,
  validarCredencialInicial,
  validarDadosEmpresa,
  validarSenhaSuperAdmin,
} from "@/lib/implantacao-empresa";
import { cnpjValido } from "@/lib/nfe-xml";
import { ETAPAS_PRODUCAO_PADRAO, FORMAS_PAGAMENTO_PADRAO, SETORES_PADRAO, mensagemErro, str } from "@/lib/utils";

function destino(parametro: "msg" | "erro", texto: string): never {
  redirect(`/configuracoes-avancadas?${parametro}=${encodeURIComponent(texto)}`);
}

function lerEmpresa(fd: FormData) {
  return validarDadosEmpresa({
    razaoSocial: str(fd.get("razaoSocial")),
    nomeFantasia: str(fd.get("nomeFantasia")),
    cnpj: str(fd.get("cnpj")),
    inscricaoEstadual: str(fd.get("inscricaoEstadual")),
    inscricaoMunicipal: str(fd.get("inscricaoMunicipal")),
    regimeTributario: str(fd.get("regimeTributario")),
    telefone: str(fd.get("telefone")),
    whatsapp: str(fd.get("whatsapp")),
    email: str(fd.get("email")),
    cep: str(fd.get("cep")),
    endereco: str(fd.get("endereco")),
    numero: str(fd.get("numero")),
    bairro: str(fd.get("bairro")),
    cidade: str(fd.get("cidade")),
    uf: str(fd.get("uf")),
    codigoMunicipioIbge: str(fd.get("codigoMunicipioIbge")),
  }, cnpjValido);
}

function configInicial(): EmpresaConfig {
  return {
    etapasProducao: ETAPAS_PRODUCAO_PADRAO,
    setores: SETORES_PADRAO,
    formasPagamento: FORMAS_PAGAMENTO_PADRAO,
    validadeOrcamentoDias: 7,
    prazoPadraoDias: 5,
    descontoMaximoPercentual: 10,
    fiscal: {
      ambiente: "homologacao",
      serieNfe: "1",
      proximoNumeroNfe: 1,
      serieNfse: "NFS",
      proximoNumeroNfse: 1,
      provedorNfse: "padrao_nacional",
      certificadoConfigurado: false,
      transmissaoProducaoAutorizada: false,
      cfopPadrao: "5101",
      aliquotaIss: 5,
      codigoServicoPadrao: "13.05",
    },
  };
}

async function gravarProva(sessaoId: string, senhaHash: string) {
  const expiraEm = Date.now() + DURACAO_ACESSO_AVANCADO_MS;
  const jar = await cookies();
  jar.set(COOKIE_ACESSO_AVANCADO, emitirProvaAcessoAvancado(sessaoId, senhaHash, expiraEm), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(expiraEm),
  });
}

export async function autorizarAcessoAvancadoAction(fd: FormData) {
  const sessao = await getSessao();
  const jar = await cookies();
  const sessaoId = jar.get(COOKIE_SESSAO)?.value;
  if (!sessao || !sessaoId || !ehSuperAdmin(sessao.usuario.perfil)) {
    destino("erro", "Acesso negado. Apenas Super Administrador.");
  }
  const [usuario] = await db.select().from(usuarios).where(eq(usuarios.id, sessao.usuario.id));
  const validacao = validarSenhaSuperAdmin(String(fd.get("senha") ?? ""), usuario?.senhaHash ?? "", verificarSenha);
  if (!validacao.ok || !usuario) destino("erro", validacao.ok ? "Acesso negado. Apenas Super Administrador." : validacao.mensagem);
  await gravarProva(sessaoId, usuario.senhaHash);
  destino("msg", "Acesso avançado autorizado.");
}

export async function encerrarAcessoAvancadoAction() {
  const jar = await cookies();
  jar.delete(COOKIE_ACESSO_AVANCADO);
  destino("msg", "Acesso avançado encerrado.");
}

export async function cadastrarEmpresaInicialAction(fd: FormData) {
  const empresa = lerEmpresa(fd);
  const credencial = validarCredencialInicial({
    nome: str(fd.get("adminNome")) ?? "",
    email: str(fd.get("adminEmail")) ?? "",
    senha: String(fd.get("adminSenha") ?? ""),
    confirmacaoSenha: String(fd.get("adminConfirmacao") ?? ""),
  });
  if (!empresa.ok || !credencial.ok) {
    const erros = [...(empresa.ok ? [] : empresa.erros), ...(credencial.ok ? [] : credencial.erros)];
    destino("erro", erros[0] ?? "Dados da empresa inválidos.");
  }
  try {
    const admin = await cadastrarEmpresaInicial(modoInstalacao(), quantidadeEmpresas, () => db.transaction(async (tx) => {
      const [{ c }] = await tx.select({ c: count() }).from(empresas);
      if (Number(c) > 0) throw new Error("Já existe uma empresa cadastrada nesta instalação.");
      const [gravada] = await tx.insert(empresas).values({ ...empresa.dados, config: configInicial() }).returning();
      const [criado] = await tx.insert(usuarios).values({
        empresaId: gravada.id,
        nome: credencial.nome,
        email: credencial.email,
        senhaHash: hashSenha(credencial.senha),
        perfil: "super_admin",
      }).returning();
      return criado;
    }));
    await criarSessao(admin.id);
    const jar = await cookies();
    const sessaoId = jar.get(COOKIE_SESSAO)?.value;
    if (sessaoId) await gravarProva(sessaoId, admin.senhaHash);
    await registrarAuditoria({
      empresaId: admin.empresaId,
      usuarioId: admin.id,
      entidade: "empresa",
      entidadeId: admin.empresaId,
      acao: "cadastrar",
      descricao: "Empresa cadastrada no Centro de Configurações.",
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", "Empresa cadastrada.");
}

export async function salvarEmpresaAvancadaAction(fd: FormData) {
  const sessao = await getSessao();
  const jar = await cookies();
  const sessaoId = jar.get(COOKIE_SESSAO)?.value;
  let provaValida = false;
  if (sessao && sessaoId && ehSuperAdmin(sessao.usuario.perfil)) {
    const token = jar.get(COOKIE_ACESSO_AVANCADO)?.value ?? "";
    const [usuario] = await db.select({ senhaHash: usuarios.senhaHash }).from(usuarios).where(eq(usuarios.id, sessao.usuario.id));
    provaValida = Boolean(usuario && provaAcessoAvancadoValida(token, sessaoId, usuario.senhaHash, Date.now()));
  }
  const decisao = decidirAcessoAvancado({
    modo: modoInstalacao(),
    quantidadeEmpresas: await quantidadeEmpresas(),
    autenticado: Boolean(sessao),
    perfil: sessao?.usuario.perfil ?? null,
    provaValida,
  });
  if (decisao.tipo !== "liberado" || !sessao) {
    destino("erro", decisao.tipo === "negado" ? decisao.mensagem : "Informe a senha do Super Administrador.");
  }
  const empresa = lerEmpresa(fd);
  if (!empresa.ok) destino("erro", empresa.erros[0]);
  try {
    await editarEmpresaExistente(await quantidadeEmpresas(), () => db.update(empresas).set(empresa.dados).where(eq(empresas.id, sessao.empresa.id)).then(() => undefined));
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "empresa",
      entidadeId: sessao.empresa.id,
      acao: "editar_dados",
      descricao: "Cadastro da empresa atualizado no Centro de Configurações.",
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", "Dados da empresa salvos.");
}
