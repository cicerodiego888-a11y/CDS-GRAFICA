/**
 * CG-PDV-04 — Cadastro e consulta de terminais PDV.
 * empresaId sempre da sessão/instalação — nunca do cliente HTTP.
 */

export type DadosPdvTerminal = {
  codigo: string;
  nome: string;
};

export type PdvTerminal = {
  id: number;
  empresaId: number;
  codigo: string;
  nome: string;
  ativo: boolean;
  /** CG-F12-POLITICA-01 — estado F/G persistido do terminal (null = não configurado). */
  f12Ativo: boolean | null;
  criadoEm: Date;
};

export type RepositorioPdvTerminais = {
  codigoEmUso(empresaId: number, codigo: string, excetoId?: number): Promise<boolean>;
  criar(empresaId: number, dados: DadosPdvTerminal): Promise<PdvTerminal>;
  listar(empresaId: number, filtro?: { apenasAtivos?: boolean }): Promise<PdvTerminal[]>;
  buscarPorId(empresaId: number, id: number): Promise<PdvTerminal | null>;
  atualizarAtivo(empresaId: number, id: number, ativo: boolean): Promise<PdvTerminal | null>;
};

export class ErroPdvTerminal extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPdvTerminal";
    this.codigo = codigo;
  }
}

export type AcaoPdvTerminal = "consultar" | "gerenciar";

/** Consulta: pdv.visualizar. Gestão: caixa.abrir (pré-requisito de caixa; operador não cadastra). */
const PERMISSOES_PDV_TERMINAL: Record<AcaoPdvTerminal, string> = {
  consultar: "pdv.visualizar",
  gerenciar: "caixa.abrir",
};

export function permissaoPdvTerminal(acao: AcaoPdvTerminal) {
  return PERMISSOES_PDV_TERMINAL[acao];
}

export function temPermissaoPdvTerminal(
  permissoes: readonly string[] | null | undefined,
  acao: AcaoPdvTerminal,
) {
  return permissoes?.includes(PERMISSOES_PDV_TERMINAL[acao]) ?? false;
}

export function normalizarCodigoTerminal(valor: unknown) {
  if (typeof valor !== "string") return null;
  const codigo = valor.trim();
  return codigo.length ? codigo : null;
}

export function validarDadosPdvTerminal(entrada: {
  codigo?: unknown;
  nome?: unknown;
}): DadosPdvTerminal {
  const codigo = normalizarCodigoTerminal(entrada.codigo);
  if (!codigo) {
    throw new ErroPdvTerminal("CODIGO_OBRIGATORIO", "Código do terminal é obrigatório.");
  }
  if (codigo.length > 40) {
    throw new ErroPdvTerminal("CODIGO_INVALIDO", "Código do terminal excede 40 caracteres.");
  }

  const nome = typeof entrada.nome === "string" ? entrada.nome.trim() : "";
  if (!nome) {
    throw new ErroPdvTerminal("NOME_OBRIGATORIO", "Nome do terminal é obrigatório.");
  }
  if (nome.length > 120) {
    throw new ErroPdvTerminal("NOME_INVALIDO", "Nome do terminal excede 120 caracteres.");
  }

  return { codigo, nome };
}

function exigirEmpresaId(empresaId: number) {
  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    throw new ErroPdvTerminal("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
}

function exigirIdTerminal(id: number) {
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvTerminal("TERMINAL_INVALIDO", "Identificador de terminal inválido.");
  }
}

/** Cadastro explícito — nunca chamado automaticamente na abertura de caixa. */
export async function cadastrarPdvTerminal(
  repositorio: RepositorioPdvTerminais,
  entrada: { empresaId: number; codigo?: unknown; nome?: unknown },
) {
  exigirEmpresaId(entrada.empresaId);
  const dados = validarDadosPdvTerminal(entrada);
  if (await repositorio.codigoEmUso(entrada.empresaId, dados.codigo)) {
    throw new ErroPdvTerminal(
      "CODIGO_DUPLICADO",
      "Já existe um terminal com este código nesta instalação.",
    );
  }
  return repositorio.criar(entrada.empresaId, dados);
}

export async function listarPdvTerminais(
  repositorio: RepositorioPdvTerminais,
  entrada: { empresaId: number; apenasAtivos?: boolean },
) {
  exigirEmpresaId(entrada.empresaId);
  return repositorio.listar(entrada.empresaId, {
    apenasAtivos: entrada.apenasAtivos === true,
  });
}

export async function obterPdvTerminal(
  repositorio: RepositorioPdvTerminais,
  entrada: { empresaId: number; id: number },
) {
  exigirEmpresaId(entrada.empresaId);
  exigirIdTerminal(entrada.id);
  const terminal = await repositorio.buscarPorId(entrada.empresaId, entrada.id);
  if (!terminal) {
    throw new ErroPdvTerminal("TERMINAL_AUSENTE", "Terminal não encontrado nesta instalação.");
  }
  return terminal;
}

export async function definirAtivoPdvTerminal(
  repositorio: RepositorioPdvTerminais,
  entrada: { empresaId: number; id: number; ativo: boolean },
) {
  exigirEmpresaId(entrada.empresaId);
  exigirIdTerminal(entrada.id);
  if (typeof entrada.ativo !== "boolean") {
    throw new ErroPdvTerminal("ATIVO_INVALIDO", "Informe ativo true ou false.");
  }
  const atualizado = await repositorio.atualizarAtivo(
    entrada.empresaId,
    entrada.id,
    entrada.ativo,
  );
  if (!atualizado) {
    throw new ErroPdvTerminal("TERMINAL_AUSENTE", "Terminal não encontrado nesta instalação.");
  }
  return atualizado;
}

/**
 * Gate para operações que exigem terminal operacional (ex.: caixa futuro).
 * Não cria terminal. Falha se inexistente ou inativo.
 */
export async function exigirPdvTerminalAtivo(
  repositorio: RepositorioPdvTerminais,
  entrada: { empresaId: number; id: number },
) {
  const terminal = await obterPdvTerminal(repositorio, entrada);
  if (!terminal.ativo) {
    throw new ErroPdvTerminal(
      "TERMINAL_INATIVO",
      "Terminal inativo. Reative-o antes de operar.",
    );
  }
  return terminal;
}

export function statusHttpErroPdvTerminal(erro: ErroPdvTerminal): number {
  switch (erro.codigo) {
    case "CODIGO_DUPLICADO":
      return 409;
    case "TERMINAL_AUSENTE":
      return 404;
    case "TERMINAL_INATIVO":
      return 409;
    case "EMPRESA_INVALIDA":
    case "TERMINAL_INVALIDO":
    case "CODIGO_OBRIGATORIO":
    case "CODIGO_INVALIDO":
    case "NOME_OBRIGATORIO":
    case "NOME_INVALIDO":
    case "ATIVO_INVALIDO":
      return 422;
    default:
      return 400;
  }
}
