import { createHmac, timingSafeEqual } from "crypto";

export const PERFIL_SUPER_ADMIN = "super_admin";
export const COOKIE_ACESSO_AVANCADO = "cds_acesso_avancado";
export const DURACAO_ACESSO_AVANCADO_MS = 15 * 60 * 1000;

export const REGIMES_TRIBUTARIOS = [
  "simples_nacional",
  "lucro_presumido",
  "lucro_real",
  "mei",
] as const;

export type RegimeTributario = (typeof REGIMES_TRIBUTARIOS)[number];
export type ModoInstalacao = "real" | "demonstracao";

export type DadosEmpresa = {
  razaoSocial: string;
  nomeFantasia: string | null;
  cnpj: string;
  inscricaoEstadual: string | null;
  inscricaoMunicipal: string | null;
  regimeTributario: RegimeTributario;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
  cep: string | null;
  endereco: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string;
  uf: string;
  codigoMunicipioIbge: string | null;
};

export type CredencialSuperAdmin = {
  nome: string;
  email: string;
  senha: string;
  confirmacaoSenha: string;
};

export type DecisaoAcessoAvancado =
  | { tipo: "primeiro_acesso" }
  | { tipo: "exigir_login" }
  | { tipo: "negado"; mensagem: string }
  | { tipo: "solicitar_senha" }
  | { tipo: "liberado" };

const MENSAGEM_NEGADO = "Acesso negado. Apenas Super Administrador.";

export function modoInstalacao(valor = process.env.CDS_MODO): ModoInstalacao {
  return valor === "demonstracao" ? "demonstracao" : "real";
}

export function deveExecutarSeedDemonstracao(modo: ModoInstalacao, quantidadeEmpresas: number) {
  return modo === "demonstracao" && quantidadeEmpresas === 0;
}

export function ehSuperAdmin(perfil: string | null | undefined) {
  return perfil === PERFIL_SUPER_ADMIN;
}

export function perfilAtribuivelNoCadastroDeUsuarios(perfil: string) {
  return perfil !== PERFIL_SUPER_ADMIN;
}

export function podeAlterarUsuarioExistente(perfilAlvo: string) {
  return perfilAlvo !== PERFIL_SUPER_ADMIN;
}

export function decidirAcessoAvancado(input: {
  modo: ModoInstalacao;
  quantidadeEmpresas: number;
  autenticado: boolean;
  perfil: string | null;
  provaValida: boolean;
}): DecisaoAcessoAvancado {
  if (input.quantidadeEmpresas <= 0) {
    if (input.modo === "demonstracao") {
      return {
        tipo: "negado",
        mensagem: "A empresa de demonstração ainda não foi preparada. Abra o login do modo demonstração para carregá-la.",
      };
    }
    return { tipo: "primeiro_acesso" };
  }
  if (!input.autenticado) return { tipo: "exigir_login" };
  if (!ehSuperAdmin(input.perfil)) return { tipo: "negado", mensagem: MENSAGEM_NEGADO };
  if (!input.provaValida) return { tipo: "solicitar_senha" };
  return { tipo: "liberado" };
}

export function emitirProvaAcessoAvancado(sessaoId: string, senhaHash: string, expiraEm: number) {
  const corpo = `${sessaoId}.${expiraEm}`;
  const mac = createHmac("sha256", senhaHash).update(corpo).digest("hex");
  return `${corpo}.${mac}`;
}

export function provaAcessoAvancadoValida(token: string, sessaoId: string, senhaHash: string, agora: number) {
  const partes = token.split(".");
  if (partes.length !== 3) return false;
  const [sessao, expiraTexto, mac] = partes;
  if (sessao !== sessaoId || !senhaHash) return false;
  const expiraEm = Number(expiraTexto);
  if (!Number.isInteger(expiraEm) || expiraEm <= agora) return false;
  const esperado = createHmac("sha256", senhaHash).update(`${sessao}.${expiraTexto}`).digest("hex");
  const informado = Buffer.from(mac);
  const calculado = Buffer.from(esperado);
  return informado.length === calculado.length && timingSafeEqual(informado, calculado);
}

export function validarSenhaSuperAdmin(senha: string, senhaHash: string, verificar: (senha: string, hash: string) => boolean) {
  if (!senha) return { ok: false as const, mensagem: "Informe a senha do Super Administrador." };
  if (!senhaHash || !verificar(senha, senhaHash)) {
    return { ok: false as const, mensagem: "Senha do Super Administrador inválida." };
  }
  return { ok: true as const };
}

function texto(valor: string | null | undefined) {
  const limpo = valor?.trim() ?? "";
  return limpo === "" ? null : limpo;
}

function emailValido(valor: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
}

function somenteDigitos(valor: string) {
  return valor.replace(/\D/g, "");
}

export function validarDadosEmpresa(entrada: {
  razaoSocial?: string | null;
  nomeFantasia?: string | null;
  cnpj?: string | null;
  inscricaoEstadual?: string | null;
  inscricaoMunicipal?: string | null;
  regimeTributario?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  cep?: string | null;
  endereco?: string | null;
  numero?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  codigoMunicipioIbge?: string | null;
}, cnpjAceito: (cnpj: string) => boolean): { ok: true; dados: DadosEmpresa } | { ok: false; erros: string[] } {
  const erros: string[] = [];
  const razaoSocial = texto(entrada.razaoSocial);
  if (!razaoSocial) erros.push("Razão social é obrigatória.");
  const cnpj = somenteDigitos(entrada.cnpj ?? "");
  if (!cnpj) erros.push("CNPJ é obrigatório.");
  else if (!cnpjAceito(cnpj)) erros.push("CNPJ inválido.");
  const regime = texto(entrada.regimeTributario) ?? "";
  if (!REGIMES_TRIBUTARIOS.includes(regime as RegimeTributario)) erros.push("Regime tributário é obrigatório.");
  const cidade = texto(entrada.cidade);
  if (!cidade) erros.push("Cidade é obrigatória.");
  const uf = texto(entrada.uf)?.toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(uf)) erros.push("UF é obrigatória e deve ter duas letras.");
  const email = texto(entrada.email);
  if (email && !emailValido(email)) erros.push("E-mail da empresa inválido.");
  const codigoMunicipio = texto(entrada.codigoMunicipioIbge);
  if (codigoMunicipio && !/^\d{7}$/.test(codigoMunicipio)) erros.push("Código do município IBGE deve ter 7 dígitos.");
  if (erros.length > 0 || !razaoSocial || !cidade) return { ok: false, erros };
  return {
    ok: true,
    dados: {
      razaoSocial,
      nomeFantasia: texto(entrada.nomeFantasia),
      cnpj,
      inscricaoEstadual: texto(entrada.inscricaoEstadual),
      inscricaoMunicipal: texto(entrada.inscricaoMunicipal),
      regimeTributario: regime as RegimeTributario,
      telefone: texto(entrada.telefone),
      whatsapp: texto(entrada.whatsapp),
      email,
      cep: texto(entrada.cep),
      endereco: texto(entrada.endereco),
      numero: texto(entrada.numero),
      bairro: texto(entrada.bairro),
      cidade,
      uf,
      codigoMunicipioIbge: codigoMunicipio,
    },
  };
}

export function validarCredencialInicial(entrada: CredencialSuperAdmin) {
  const erros: string[] = [];
  const nome = texto(entrada.nome);
  const email = texto(entrada.email)?.toLowerCase() ?? "";
  if (!nome) erros.push("Nome do Super Administrador é obrigatório.");
  if (!email || !emailValido(email)) erros.push("E-mail do Super Administrador é obrigatório.");
  if (!entrada.senha || entrada.senha.length < 6) erros.push("A senha do Super Administrador precisa ter ao menos 6 caracteres.");
  if (entrada.senha !== entrada.confirmacaoSenha) erros.push("A confirmação da senha não confere.");
  if (erros.length > 0 || !nome) return { ok: false as const, erros };
  return { ok: true as const, nome, email, senha: entrada.senha };
}

export async function cadastrarEmpresaInicial<T>(
  modo: ModoInstalacao,
  contarEmpresas: () => Promise<number>,
  criar: () => Promise<T>,
) {
  if (modo === "demonstracao") {
    throw new Error("O modo demonstração não cadastra a empresa real por este fluxo.");
  }
  if (await contarEmpresas() > 0) {
    throw new Error("Já existe uma empresa cadastrada nesta instalação.");
  }
  return criar();
}

export async function editarEmpresaExistente(
  quantidadeEmpresas: number,
  atualizar: () => Promise<void>,
) {
  if (quantidadeEmpresas !== 1) {
    throw new Error("A instalação deve ter exatamente uma empresa oficial.");
  }
  await atualizar();
}
