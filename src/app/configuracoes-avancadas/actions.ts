"use server";

import { count, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { empresas, usuarios, type EmpresaConfig } from "@/db/schema";
import { COOKIE_SESSAO, criarSessao, getSessao, hashSenha, verificarSenha } from "@/lib/auth";
import { sessionCookieOptions } from "@/lib/session-cookie-options";
import { registrarAuditoria } from "@/lib/audit";
import { mesclarConfiguracaoFiscal } from "@/lib/fiscal-config-merge";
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
import { validarConfiguracaoFiscalEditavel, validarProvedorNfse } from "@/lib/fiscal-config-validation";
import { PROVEDORES_NFSE } from "@/lib/fiscal";
import { persistirPrimeiraEmpresa } from "@/lib/empresa-inicial-persistence";
import {
  salvarCertificadoA1,
  validarCertificadoA1,
} from "@/lib/fiscal-certificate-server";
import { salvarCscFiscal, validarCscFiscal } from "@/lib/fiscal-csc-server";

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

function lerInteiroFiscal(fd: FormData, campo: string, padrao: number) {
  const valor = str(fd.get(campo));
  if (valor === null) return padrao;
  if (!/^\d+$/.test(valor)) throw new Error(`O campo ${campo} deve ser um número inteiro positivo.`);
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero)) throw new Error(`O campo ${campo} está fora do intervalo permitido.`);
  return numero;
}

function lerNumeroFiscal(fd: FormData, campo: string, padrao: number) {
  const valor = str(fd.get(campo));
  if (valor === null) return padrao;
  const numero = Number(valor);
  if (!Number.isFinite(numero)) throw new Error(`O campo ${campo} deve ser numérico.`);
  return numero;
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
  jar.set(
    COOKIE_ACESSO_AVANCADO,
    emitirProvaAcessoAvancado(sessaoId, senhaHash, expiraEm),
    sessionCookieOptions(new Date(expiraEm)),
  );
}

async function exigirAcessoAvancado() {
  const sessao = await getSessao();
  const jar = await cookies();
  const sessaoId = jar.get(COOKIE_SESSAO)?.value;
  let provaValida = false;
  if (sessao && sessaoId && ehSuperAdmin(sessao.usuario.perfil)) {
    const token = jar.get(COOKIE_ACESSO_AVANCADO)?.value ?? "";
    const [usuario] = await db.select({ senhaHash: usuarios.senhaHash }).from(usuarios).where(eq(usuarios.id, sessao.usuario.id));
    provaValida = Boolean(usuario && provaAcessoAvancadoValida(token, sessaoId, usuario.senhaHash, Date.now()));
  }
  const total = await quantidadeEmpresas();
  const decisao = decidirAcessoAvancado({
    modo: modoInstalacao(),
    quantidadeEmpresas: total,
    autenticado: Boolean(sessao),
    perfil: sessao?.usuario.perfil ?? null,
    provaValida,
  });
  if (decisao.tipo !== "liberado" || !sessao) {
    destino("erro", decisao.tipo === "negado" ? decisao.mensagem : "Informe a senha do Super Administrador.");
  }
  return { sessao, quantidade: total };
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

export type CadastroEmpresaInicialState = {
  erro: string | null;
};

export async function cadastrarEmpresaInicialAction(
  _estado: CadastroEmpresaInicialState,
  fd: FormData,
): Promise<CadastroEmpresaInicialState> {
  const empresa = lerEmpresa(fd);
  const credencial = validarCredencialInicial({
    nome: str(fd.get("adminNome")) ?? "",
    email: str(fd.get("adminEmail")) ?? "",
    senha: String(fd.get("adminSenha") ?? ""),
    confirmacaoSenha: String(fd.get("adminConfirmacao") ?? ""),
  });
  if (!empresa.ok || !credencial.ok) {
    const erros = [...(empresa.ok ? [] : empresa.erros), ...(credencial.ok ? [] : credencial.erros)];
    return { erro: erros[0] ?? "Dados da empresa inválidos." };
  }
  try {
    const senhaHash = hashSenha(credencial.senha);
    const { empresa: gravada, superAdmin: admin } = await cadastrarEmpresaInicial(modoInstalacao(), quantidadeEmpresas, () =>
      db.transaction((tx) => persistirPrimeiraEmpresa(tx, {
        empresa: empresa.dados,
        config: configInicial(),
        superAdmin: {
          nome: credencial.nome,
          email: credencial.email,
          senhaHash,
        },
      })),
    );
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
    return { erro: mensagemErro(e) };
  }
  destino("msg", "Empresa cadastrada.");
}

export type SalvarEmpresaAvancadaState = {
  erro: string | null;
};

export async function salvarEmpresaAvancadaAction(
  _estado: SalvarEmpresaAvancadaState,
  fd: FormData,
): Promise<SalvarEmpresaAvancadaState> {
  const { sessao, quantidade } = await exigirAcessoAvancado();
  const empresa = lerEmpresa(fd);
  if (!empresa.ok) {
    return { erro: empresa.erros[0] ?? "Dados da empresa inválidos." };
  }
  try {
    await editarEmpresaExistente(quantidade, () => db.update(empresas).set(empresa.dados).where(eq(empresas.id, sessao.empresa.id)).then(() => undefined));
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "empresa",
      entidadeId: sessao.empresa.id,
      acao: "editar_dados",
      descricao: "Cadastro da empresa atualizado no Centro de Configurações.",
    });
  } catch (e) {
    return { erro: mensagemErro(e) };
  }
  destino("msg", "Dados da empresa salvos.");
}

export async function salvarFiscalAvancadaAction(fd: FormData) {
  const { sessao, quantidade } = await exigirAcessoAvancado();
  try {
    const [empresa] = await db.select({ config: empresas.config }).from(empresas).where(eq(empresas.id, sessao.empresa.id));
    if (!empresa) throw new Error("Empresa da sessão não encontrada.");
    const atual: EmpresaConfig = empresa.config ?? {};
    if (fd.get("mapaPagamentosAprovado") != null || fd.get("aprovarMapaPagamentos") != null) {
      throw new Error("A aprovação do mapa de pagamentos não pode ser alterada pela configuração comum.");
    }
    const ambienteSolicitado = str(fd.get("ambiente")) ?? "homologacao";
    if (ambienteSolicitado !== "homologacao") {
      throw new Error("Produção fiscal está desabilitada nesta versão. Nenhuma transmissão real é permitida.");
    }
    const settings = {
      serieNfe: str(fd.get("serieNfe")) ?? atual.fiscal?.serieNfe ?? "1",
      proximoNumeroNfe: lerInteiroFiscal(fd, "proximoNumeroNfe", atual.fiscal?.proximoNumeroNfe ?? 1),
      serieNfce: str(fd.get("serieNfce")) ?? atual.fiscal?.serieNfce ?? "1",
      proximoNumeroNfce: lerInteiroFiscal(fd, "proximoNumeroNfce", atual.fiscal?.proximoNumeroNfce ?? 1),
      serieNfse: str(fd.get("serieNfse")) ?? atual.fiscal?.serieNfse ?? "NFS",
      proximoNumeroNfse: lerInteiroFiscal(fd, "proximoNumeroNfse", atual.fiscal?.proximoNumeroNfse ?? 1),
      provedorNfse: str(fd.get("provedorNfse")) ?? atual.fiscal?.provedorNfse ?? "padrao_nacional",
      cfopPadrao: str(fd.get("cfopPadrao")) ?? atual.fiscal?.cfopPadrao ?? "5101",
      aliquotaIss: lerNumeroFiscal(fd, "aliquotaIss", atual.fiscal?.aliquotaIss ?? 5),
      codigoServicoPadrao: str(fd.get("codigoServicoPadrao")) ?? atual.fiscal?.codigoServicoPadrao ?? "13.05",
    };
    const crtInformado = str(fd.get("crt"));
    const crt = crtInformado === "1" || crtInformado === "2" || crtInformado === "3" || crtInformado === "4"
      ? crtInformado
      : null;
    if (crtInformado && !crt) {
      throw new Error("O CRT deve ser informado explicitamente como 1, 2, 3 ou 4.");
    }
    const erroValidacao = validarConfiguracaoFiscalEditavel(settings);
    if (erroValidacao) throw new Error(erroValidacao);
    if (!validarProvedorNfse(settings.provedorNfse, Object.keys(PROVEDORES_NFSE))) {
      throw new Error("O provedor NFS-e selecionado não é suportado.");
    }
    const config = mesclarConfiguracaoFiscal(atual, {
      ...(atual.fiscal ?? {}),
      ambiente: "homologacao",
      ...settings,
      crt,
      proximoNumeroNfe: Math.max(atual.fiscal?.proximoNumeroNfe ?? 1, settings.proximoNumeroNfe),
      proximoNumeroNfce: Math.max(atual.fiscal?.proximoNumeroNfce ?? 1, settings.proximoNumeroNfce),
      proximoNumeroNfse: Math.max(atual.fiscal?.proximoNumeroNfse ?? 1, settings.proximoNumeroNfse),
    });
    await editarEmpresaExistente(quantidade, () => db.update(empresas).set({ config }).where(eq(empresas.id, sessao.empresa.id)).then(() => undefined));
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "empresa",
      entidadeId: sessao.empresa.id,
      acao: "editar_fiscal",
      dados: config.fiscal,
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", "Configurações fiscais salvas.");
}

export async function cadastrarCscAvancadoAction(fd: FormData) {
  const { sessao } = await exigirAcessoAvancado();
  const ambiente = str(fd.get("ambiente"));
  if (ambiente !== "homologacao" && ambiente !== "producao") {
    destino("erro", "Ambiente CSC inválido.");
  }
  try {
    await salvarCscFiscal({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      ambiente,
      identifier: str(fd.get("cscIdentifier")) ?? "",
      secret: String(fd.get("cscSecret") ?? ""),
      substituicao: false,
    });
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "csc",
      entidadeId: sessao.empresa.id,
      acao: "cadastrar",
      dados: { ambiente, status: "pendente_validacao" },
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", `CSC de ${ambiente === "homologacao" ? "homologação" : "produção"} cadastrado. Validação pendente.`);
}

export async function substituirCscAvancadoAction(fd: FormData) {
  const { sessao } = await exigirAcessoAvancado();
  const ambiente = str(fd.get("ambiente"));
  if (ambiente !== "homologacao" && ambiente !== "producao") {
    destino("erro", "Ambiente CSC inválido.");
  }
  try {
    await salvarCscFiscal({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      ambiente,
      identifier: str(fd.get("cscIdentifier")) ?? "",
      secret: String(fd.get("cscSecret") ?? ""),
      substituicao: true,
    });
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "csc",
      entidadeId: sessao.empresa.id,
      acao: "substituir",
      dados: { ambiente, status: "pendente_validacao" },
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", `CSC de ${ambiente === "homologacao" ? "homologação" : "produção"} substituído. Validação pendente.`);
}

export async function validarCscAvancadoAction(fd: FormData) {
  const { sessao } = await exigirAcessoAvancado();
  const ambiente = str(fd.get("ambiente"));
  if (ambiente !== "homologacao" && ambiente !== "producao") {
    destino("erro", "Ambiente CSC inválido.");
  }
  try {
    await validarCscFiscal(sessao.empresa.id, sessao.usuario.id, ambiente);
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "csc",
      entidadeId: sessao.empresa.id,
      acao: "validar",
      dados: { ambiente, status: "validado" },
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", `CSC de ${ambiente === "homologacao" ? "homologação" : "produção"} validado localmente.`);
}

async function lerArquivoCertificado(fd: FormData) {
  const arquivo = fd.get("certificadoArquivo");
  if (!(arquivo instanceof File) || arquivo.size <= 0) {
    destino("erro", "Selecione um arquivo .pfx ou .p12.");
  }
  const buffer = new Uint8Array(await arquivo.arrayBuffer());
  const senha = String(fd.get("certificadoSenha") ?? "");
  return { fileName: arquivo.name, certificate: buffer, password: senha };
}

export async function enviarCertificadoAvancadoAction(fd: FormData) {
  const { sessao } = await exigirAcessoAvancado();
  try {
    const arquivo = await lerArquivoCertificado(fd);
    await salvarCertificadoA1({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      ...arquivo,
      substituicao: false,
    });
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "certificado_a1",
      entidadeId: sessao.empresa.id,
      acao: "cadastrar",
      dados: { status: "aguardando_validacao", fileName: arquivo.fileName },
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", "Certificado A1 enviado. Validação pendente.");
}

export async function substituirCertificadoAvancadoAction(fd: FormData) {
  const { sessao } = await exigirAcessoAvancado();
  try {
    const arquivo = await lerArquivoCertificado(fd);
    await salvarCertificadoA1({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      ...arquivo,
      substituicao: true,
    });
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "certificado_a1",
      entidadeId: sessao.empresa.id,
      acao: "substituir",
      dados: { status: "aguardando_validacao", fileName: arquivo.fileName },
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", "Certificado A1 substituído. Validação pendente.");
}

export async function validarCertificadoAvancadoAction() {
  const { sessao } = await exigirAcessoAvancado();
  try {
    await validarCertificadoA1(sessao.empresa.id, sessao.usuario.id);
    await registrarAuditoria({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      entidade: "certificado_a1",
      entidadeId: sessao.empresa.id,
      acao: "validar",
      dados: { status: "validado" },
    });
  } catch (e) {
    destino("erro", mensagemErro(e));
  }
  destino("msg", "Certificado A1 validado localmente. Nenhuma transmissão fiscal foi realizada.");
}
