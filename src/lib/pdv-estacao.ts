import { ehSuperAdmin } from "./implantacao-empresa.ts";
import {
  chaveTentativaEstacao,
  consumirDesafioEstacao,
  emitirDesafioEstacao,
  emitirTicketEstacao,
  limparFalhasEstacao,
  registrarFalhaEstacao,
  tentativasEstacaoBloqueadas,
} from "./pdv-estacao-memoria.ts";
import {
  criarProvaEstacao,
  hashSegredoEstacao,
  normalizarDesafioEstacao,
  normalizarEstacaoId,
  normalizarSegredoEstacao,
  operacaoEstacaoValida,
  provaEstacaoConfere,
  verificarHashSegredoEstacao,
  type OperacaoEstacao,
} from "./pdv-estacao-prova.ts";

export type TerminalEstacaoRegistro = {
  id: number;
  empresaId: number;
  codigo: string;
  nome: string;
  ativo: boolean;
  estacaoId: string | null;
  estacaoSegredoHash: string | null;
};

export type RepositorioPdvEstacao = {
  buscarPorId(empresaId: number, id: number): Promise<TerminalEstacaoRegistro | null>;
  buscarPorEstacaoId(empresaId: number, estacaoId: string): Promise<TerminalEstacaoRegistro | null>;
  vincular(entrada: {
    empresaId: number;
    terminalId: number;
    estacaoId: string;
    estacaoSegredoHash: string;
  }): Promise<TerminalEstacaoRegistro | null>;
  renovarHash(entrada: {
    empresaId: number;
    terminalId: number;
    estacaoId: string;
    estacaoSegredoHash: string;
  }): Promise<TerminalEstacaoRegistro | null>;
  revogar(entrada: {
    empresaId: number;
    terminalId: number;
    estacaoId: string;
  }): Promise<TerminalEstacaoRegistro | null>;
  atualizarNome(entrada: {
    empresaId: number;
    terminalId: number;
    estacaoId: string;
    nome: string;
  }): Promise<TerminalEstacaoRegistro | null>;
};

export class ErroPdvEstacao extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPdvEstacao";
    this.codigo = codigo;
  }
}

export function statusHttpErroPdvEstacao(erro: ErroPdvEstacao): number {
  switch (erro.codigo) {
    case "NAO_AUTENTICADO":
      return 401;
    case "SUPER_ADMIN_OBRIGATORIO":
    case "ESTACAO_NAO_VINCULADA":
    case "CREDENCIAL_INVALIDA":
    case "EMPRESA_DIVERGENTE":
      return 403;
    case "TERMINAL_AUSENTE":
      return 404;
    case "VINCULO_DUPLICADO":
    case "VINCULO_EXISTENTE":
    case "TERMINAL_INATIVO":
      return 409;
    case "TENTATIVAS_EXCEDIDAS":
      return 429;
    case "DESAFIO_INVALIDO":
    case "PROVA_INVALIDA":
    case "ESTACAO_INVALIDA":
    case "SEGREDO_INVALIDO":
    case "OPERACAO_INVALIDA":
    case "TERMINAL_INVALIDO":
    case "NOME_OBRIGATORIO":
    case "NOME_INVALIDO":
      return 422;
    case "SOLICITACAO_DUPLICADA":
    case "JA_VINCULADA":
    case "SOLICITACAO_INVALIDA":
    case "SOLICITACAO_JA_DECIDIDA":
    case "CODIGO_DUPLICADO":
      return 409;
    case "SOLICITACAO_NAO_ENCONTRADA":
      return 404;
    case "ACAO_INVALIDA":
      return 400;
    default:
      return 400;
  }
}

function exigirSuperAdmin(perfil: string) {
  if (!ehSuperAdmin(perfil)) {
    throw new ErroPdvEstacao("SUPER_ADMIN_OBRIGATORIO", "Apenas SUPER_ADMIN pode vincular ou alterar a estação.");
  }
}

function exigirTerminalId(valor: unknown): number {
  const id = typeof valor === "number" ? valor : typeof valor === "string" && /^\d+$/.test(valor) ? Number(valor) : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvEstacao("TERMINAL_INVALIDO", "Identificador de terminal inválido.");
  }
  return id;
}

export function autenticarProva(entrada: {
  empresaId: number;
  usuarioId: number;
  estacaoId: unknown;
  segredo: unknown;
  desafio: unknown;
  prova: unknown;
  operacao: OperacaoEstacao;
}) {
  const estacaoId = normalizarEstacaoId(entrada.estacaoId);
  const segredo = normalizarSegredoEstacao(entrada.segredo);
  const desafio = normalizarDesafioEstacao(entrada.desafio);
  if (!estacaoId) throw new ErroPdvEstacao("ESTACAO_INVALIDA", "Identificador da estação inválido.");
  if (!segredo) throw new ErroPdvEstacao("SEGREDO_INVALIDO", "Credencial da estação inválida.");
  if (!desafio) throw new ErroPdvEstacao("DESAFIO_INVALIDO", "Desafio da estação inválido.");

  const chave = chaveTentativaEstacao(entrada.empresaId, estacaoId);
  if (tentativasEstacaoBloqueadas(chave)) {
    throw new ErroPdvEstacao("TENTATIVAS_EXCEDIDAS", "Muitas tentativas de autenticação da estação.");
  }

  const desafioOk = consumirDesafioEstacao({
    desafio,
    usuarioId: entrada.usuarioId,
    empresaId: entrada.empresaId,
  });
  const provaEsperada = criarProvaEstacao(segredo, estacaoId, entrada.operacao, desafio);
  const provaOk = provaEstacaoConfere(provaEsperada, entrada.prova);
  if (!desafioOk || !provaOk) {
    registrarFalhaEstacao(chave);
    throw new ErroPdvEstacao("PROVA_INVALIDA", "Prova da estação inválida ou já utilizada.");
  }
  return { estacaoId, segredo, chave };
}

export function criarDesafioEstacao(entrada: { usuarioId: number; empresaId: number }) {
  return emitirDesafioEstacao(entrada);
}

export async function vincularEstacaoTerminal(
  repositorio: RepositorioPdvEstacao,
  entrada: {
    empresaId: number;
    usuarioId: number;
    perfil: string;
    terminalId: unknown;
    estacaoId: unknown;
    segredo: unknown;
    desafio: unknown;
    prova: unknown;
    operacao?: unknown;
  },
) {
  exigirSuperAdmin(entrada.perfil);
  if (entrada.operacao != null && entrada.operacao !== "vincular") {
    throw new ErroPdvEstacao("OPERACAO_INVALIDA", "Operação da estação inválida.");
  }
  const terminalId = exigirTerminalId(entrada.terminalId);
  const prova = autenticarProva({
    empresaId: entrada.empresaId,
    usuarioId: entrada.usuarioId,
    estacaoId: entrada.estacaoId,
    segredo: entrada.segredo,
    desafio: entrada.desafio,
    prova: entrada.prova,
    operacao: "vincular",
  });

  const terminal = await repositorio.buscarPorId(entrada.empresaId, terminalId);
  if (!terminal) {
    throw new ErroPdvEstacao("TERMINAL_AUSENTE", "Terminal não encontrado nesta instalação.");
  }
  if (terminal.empresaId !== entrada.empresaId) {
    throw new ErroPdvEstacao("EMPRESA_DIVERGENTE", "O terminal não pertence à empresa da sessão.");
  }
  if (!terminal.ativo) {
    throw new ErroPdvEstacao("TERMINAL_INATIVO", "Terminal inativo. Reative-o antes de vincular a estação.");
  }
  if (terminal.estacaoId) {
    throw new ErroPdvEstacao(
      "VINCULO_EXISTENTE",
      "Este terminal já possui estação vinculada. Use o fluxo autorizado de renovação ou revogação.",
    );
  }

  const ocupada = await repositorio.buscarPorEstacaoId(entrada.empresaId, prova.estacaoId);
  if (ocupada) {
    throw new ErroPdvEstacao("VINCULO_DUPLICADO", "Esta estação já está vinculada a outro terminal.");
  }

  const gravado = await repositorio.vincular({
    empresaId: entrada.empresaId,
    terminalId,
    estacaoId: prova.estacaoId,
    estacaoSegredoHash: hashSegredoEstacao(prova.segredo),
  });
  if (!gravado) {
    throw new ErroPdvEstacao("VINCULO_DUPLICADO", "Não foi possível vincular a estação ao terminal.");
  }
  limparFalhasEstacao(prova.chave);
  return {
    terminalId: gravado.id,
    codigo: gravado.codigo,
    nome: gravado.nome,
    estacaoId: gravado.estacaoId,
  };
}

export async function autenticarEstacaoTerminal(
  repositorio: RepositorioPdvEstacao,
  entrada: {
    empresaId: number;
    usuarioId: number;
    estacaoId: unknown;
    segredo: unknown;
    desafio: unknown;
    prova: unknown;
    operacao?: unknown;
  },
) {
  if (entrada.operacao != null && entrada.operacao !== "autenticar") {
    throw new ErroPdvEstacao("OPERACAO_INVALIDA", "Operação da estação inválida.");
  }
  const prova = autenticarProva({
    empresaId: entrada.empresaId,
    usuarioId: entrada.usuarioId,
    estacaoId: entrada.estacaoId,
    segredo: entrada.segredo,
    desafio: entrada.desafio,
    prova: entrada.prova,
    operacao: "autenticar",
  });

  const terminal = await repositorio.buscarPorEstacaoId(entrada.empresaId, prova.estacaoId);
  if (!terminal || !terminal.estacaoSegredoHash) {
    registrarFalhaEstacao(prova.chave);
    throw new ErroPdvEstacao("ESTACAO_NAO_VINCULADA", "Estação não vinculada a um terminal desta empresa.");
  }
  if (terminal.empresaId !== entrada.empresaId) {
    throw new ErroPdvEstacao("EMPRESA_DIVERGENTE", "O terminal não pertence à empresa da sessão.");
  }
  if (!verificarHashSegredoEstacao(prova.segredo, terminal.estacaoSegredoHash)) {
    registrarFalhaEstacao(prova.chave);
    throw new ErroPdvEstacao("CREDENCIAL_INVALIDA", "Credencial da estação inválida.");
  }
  if (!terminal.ativo) {
    throw new ErroPdvEstacao("TERMINAL_INATIVO", "Terminal inativo.");
  }

  limparFalhasEstacao(prova.chave);
  const ticket = emitirTicketEstacao({
    usuarioId: entrada.usuarioId,
    empresaId: entrada.empresaId,
    terminalId: terminal.id,
    estacaoId: prova.estacaoId,
    operacao: "autenticar",
  });
  return {
    autenticada: true,
    ticket: ticket.ticket,
    expiraEm: ticket.expiraEm,
    terminal: { id: terminal.id, codigo: terminal.codigo, nome: terminal.nome },
    estacaoId: prova.estacaoId,
  };
}

export async function revogarEstacaoTerminal(
  repositorio: RepositorioPdvEstacao,
  entrada: {
    empresaId: number;
    usuarioId: number;
    perfil: string;
    estacaoId: unknown;
    segredo: unknown;
    desafio: unknown;
    prova: unknown;
  },
) {
  exigirSuperAdmin(entrada.perfil);
  const prova = autenticarProva({
    empresaId: entrada.empresaId,
    usuarioId: entrada.usuarioId,
    estacaoId: entrada.estacaoId,
    segredo: entrada.segredo,
    desafio: entrada.desafio,
    prova: entrada.prova,
    operacao: "revogar",
  });
  const terminal = await repositorio.buscarPorEstacaoId(entrada.empresaId, prova.estacaoId);
  if (!terminal || !terminal.estacaoSegredoHash) {
    throw new ErroPdvEstacao("ESTACAO_NAO_VINCULADA", "Estação não vinculada a um terminal desta empresa.");
  }
  if (!verificarHashSegredoEstacao(prova.segredo, terminal.estacaoSegredoHash)) {
    registrarFalhaEstacao(prova.chave);
    throw new ErroPdvEstacao("CREDENCIAL_INVALIDA", "Credencial da estação inválida.");
  }
  const revogado = await repositorio.revogar({
    empresaId: entrada.empresaId,
    terminalId: terminal.id,
    estacaoId: prova.estacaoId,
  });
  if (!revogado) {
    throw new ErroPdvEstacao("ESTACAO_NAO_VINCULADA", "Estação não vinculada a um terminal desta empresa.");
  }
  limparFalhasEstacao(prova.chave);
  return { revogada: true, terminalId: revogado.id };
}

export async function renovarEstacaoTerminal(
  repositorio: RepositorioPdvEstacao,
  entrada: {
    empresaId: number;
    usuarioId: number;
    perfil: string;
    estacaoId: unknown;
    segredo: unknown;
    novoSegredo: unknown;
    desafio: unknown;
    prova: unknown;
  },
) {
  exigirSuperAdmin(entrada.perfil);
  const novoSegredo = normalizarSegredoEstacao(entrada.novoSegredo);
  if (!novoSegredo) {
    throw new ErroPdvEstacao("SEGREDO_INVALIDO", "Nova credencial da estação inválida.");
  }
  const prova = autenticarProva({
    empresaId: entrada.empresaId,
    usuarioId: entrada.usuarioId,
    estacaoId: entrada.estacaoId,
    segredo: entrada.segredo,
    desafio: entrada.desafio,
    prova: entrada.prova,
    operacao: "renovar",
  });
  const terminal = await repositorio.buscarPorEstacaoId(entrada.empresaId, prova.estacaoId);
  if (!terminal || !terminal.estacaoSegredoHash) {
    throw new ErroPdvEstacao("ESTACAO_NAO_VINCULADA", "Estação não vinculada a um terminal desta empresa.");
  }
  if (!verificarHashSegredoEstacao(prova.segredo, terminal.estacaoSegredoHash)) {
    registrarFalhaEstacao(prova.chave);
    throw new ErroPdvEstacao("CREDENCIAL_INVALIDA", "Credencial da estação inválida.");
  }
  const renovado = await repositorio.renovarHash({
    empresaId: entrada.empresaId,
    terminalId: terminal.id,
    estacaoId: prova.estacaoId,
    estacaoSegredoHash: hashSegredoEstacao(novoSegredo),
  });
  if (!renovado) {
    throw new ErroPdvEstacao("ESTACAO_NAO_VINCULADA", "Estação não vinculada a um terminal desta empresa.");
  }
  limparFalhasEstacao(prova.chave);
  return { renovada: true, terminalId: renovado.id, estacaoId: prova.estacaoId };
}

function normalizarNomeTerminal(valor: unknown): string {
  const nome = typeof valor === "string" ? valor.trim() : "";
  if (!nome) {
    throw new ErroPdvEstacao("NOME_OBRIGATORIO", "Informe um nome para identificar este PDV.");
  }
  if (nome.length > 120) {
    throw new ErroPdvEstacao("NOME_INVALIDO", "Nome do terminal excede 120 caracteres.");
  }
  return nome;
}

export async function nomearTerminalEstacao(
  repositorio: RepositorioPdvEstacao,
  entrada: {
    empresaId: number;
    usuarioId: number;
    perfil: string;
    estacaoId: unknown;
    segredo: unknown;
    desafio: unknown;
    prova: unknown;
    nome: unknown;
    terminalId?: unknown;
    operacao?: unknown;
  },
) {
  exigirSuperAdmin(entrada.perfil);
  if (entrada.operacao != null && entrada.operacao !== "nomear") {
    throw new ErroPdvEstacao("OPERACAO_INVALIDA", "Operação da estação inválida.");
  }
  const nome = normalizarNomeTerminal(entrada.nome);
  const prova = autenticarProva({
    empresaId: entrada.empresaId,
    usuarioId: entrada.usuarioId,
    estacaoId: entrada.estacaoId,
    segredo: entrada.segredo,
    desafio: entrada.desafio,
    prova: entrada.prova,
    operacao: "nomear",
  });

  const terminal = await repositorio.buscarPorEstacaoId(entrada.empresaId, prova.estacaoId);
  if (!terminal || !terminal.estacaoSegredoHash) {
    throw new ErroPdvEstacao("ESTACAO_NAO_VINCULADA", "Estação não vinculada a um terminal desta empresa.");
  }
  if (terminal.empresaId !== entrada.empresaId) {
    throw new ErroPdvEstacao("EMPRESA_DIVERGENTE", "O terminal não pertence à empresa da sessão.");
  }
  if (!verificarHashSegredoEstacao(prova.segredo, terminal.estacaoSegredoHash)) {
    registrarFalhaEstacao(prova.chave);
    throw new ErroPdvEstacao("CREDENCIAL_INVALIDA", "Credencial da estação inválida.");
  }
  if (!terminal.ativo) {
    throw new ErroPdvEstacao("TERMINAL_INATIVO", "Terminal inativo.");
  }

  const atualizado = await repositorio.atualizarNome({
    empresaId: entrada.empresaId,
    terminalId: terminal.id,
    estacaoId: prova.estacaoId,
    nome,
  });
  if (!atualizado) {
    throw new ErroPdvEstacao("ESTACAO_NAO_VINCULADA", "Estação não vinculada a um terminal desta empresa.");
  }
  limparFalhasEstacao(prova.chave);
  return {
    terminalId: atualizado.id,
    codigo: atualizado.codigo,
    nome: atualizado.nome,
    ativo: atualizado.ativo,
    vinculado: true,
  };
}

export function operacaoInformadaValida(valor: unknown) {
  return valor == null || operacaoEstacaoValida(valor);
}
