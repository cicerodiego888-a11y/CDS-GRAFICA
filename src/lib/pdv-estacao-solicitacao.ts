import { ehSuperAdmin } from "./implantacao-empresa.ts";
import {
  autenticarProva,
  ErroPdvEstacao,
  type RepositorioPdvEstacao,
} from "./pdv-estacao.ts";
import { limparFalhasEstacao } from "./pdv-estacao-memoria.ts";
import { hashSegredoEstacao } from "./pdv-estacao-prova.ts";
import { ErroPdvTerminal, validarDadosPdvTerminal } from "./pdv-terminais.ts";

export type SolicitacaoEstacao = {
  id: number;
  empresaId: number;
  estacaoId: string;
  nomeSolicitado: string;
  status: "pendente" | "aprovada" | "rejeitada";
  terminalId: number | null;
  decididoPor: number | null;
  decididoEm: Date | string | null;
  motivo: string | null;
  criadoEm: Date | string;
};

export type RepositorioSolicitacaoEstacao = {
  buscarPendente(empresaId: number, estacaoId: string): Promise<SolicitacaoEstacao | null>;
  buscarUltima(empresaId: number, estacaoId: string): Promise<SolicitacaoEstacao | null>;
  buscarPorId(empresaId: number, id: number): Promise<SolicitacaoEstacao | null>;
  inserir(entrada: {
    empresaId: number;
    estacaoId: string;
    nomeSolicitado: string;
    estacaoSegredoHash: string;
  }): Promise<SolicitacaoEstacao>;
  listar(empresaId: number): Promise<SolicitacaoEstacao[]>;
  codigoEmUso(empresaId: number, codigo: string): Promise<boolean>;
  aprovar(entrada: {
    empresaId: number;
    solicitacaoId: number;
    usuarioId: number;
    codigo: string;
    nome: string;
  }): Promise<{ solicitacao: SolicitacaoEstacao; terminalId: number } | null>;
  rejeitar(entrada: {
    empresaId: number;
    solicitacaoId: number;
    usuarioId: number;
    motivo: string | null;
  }): Promise<SolicitacaoEstacao | null>;
};

function normalizarNomeSolicitado(valor: unknown): string {
  const nome = typeof valor === "string" ? valor.trim() : "";
  if (!nome) {
    throw new ErroPdvEstacao("NOME_OBRIGATORIO", "Informe um nome para identificar este PDV.");
  }
  if (nome.length > 120) {
    throw new ErroPdvEstacao("NOME_INVALIDO", "Nome do PDV excede 120 caracteres.");
  }
  return nome;
}

function normalizarMotivo(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor !== "string") {
    throw new ErroPdvEstacao("MOTIVO_INVALIDO", "Motivo da rejeição inválido.");
  }
  const motivo = valor.trim();
  if (motivo.length > 500) {
    throw new ErroPdvEstacao("MOTIVO_INVALIDO", "Motivo da rejeição excede 500 caracteres.");
  }
  return motivo || null;
}

function exigirSuperAdminEstacao(perfil: string) {
  if (!ehSuperAdmin(perfil)) {
    throw new ErroPdvEstacao("SUPER_ADMIN_OBRIGATORIO", "Apenas SUPER_ADMIN pode decidir solicitações de PDV.");
  }
}

/** PDV solicita identificação. Não cria terminal — apenas registra o pedido pendente. */
export async function solicitarIdentificacaoEstacao(
  repositorioEstacao: RepositorioPdvEstacao,
  repositorioSolicitacao: RepositorioSolicitacaoEstacao,
  entrada: {
    empresaId: number;
    usuarioId: number;
    estacaoId: unknown;
    segredo: unknown;
    desafio: unknown;
    prova: unknown;
    nome: unknown;
    operacao?: unknown;
  },
) {
  if (entrada.operacao != null && entrada.operacao !== "solicitar") {
    throw new ErroPdvEstacao("OPERACAO_INVALIDA", "Operação da estação inválida.");
  }
  const nome = normalizarNomeSolicitado(entrada.nome);
  const prova = autenticarProva({
    empresaId: entrada.empresaId,
    usuarioId: entrada.usuarioId,
    estacaoId: entrada.estacaoId,
    segredo: entrada.segredo,
    desafio: entrada.desafio,
    prova: entrada.prova,
    operacao: "solicitar",
  });

  const vinculado = await repositorioEstacao.buscarPorEstacaoId(entrada.empresaId, prova.estacaoId);
  if (vinculado) {
    throw new ErroPdvEstacao("JA_VINCULADA", "Esta estação já está vinculada a um terminal.");
  }

  const pendente = await repositorioSolicitacao.buscarPendente(entrada.empresaId, prova.estacaoId);
  if (pendente) {
    limparFalhasEstacao(prova.chave);
    return { solicitacao: pendente, duplicada: true };
  }

  const solicitacao = await repositorioSolicitacao.inserir({
    empresaId: entrada.empresaId,
    estacaoId: prova.estacaoId,
    nomeSolicitado: nome,
    estacaoSegredoHash: hashSegredoEstacao(prova.segredo),
  });
  limparFalhasEstacao(prova.chave);
  return { solicitacao, duplicada: false };
}

/** PDV consulta a situação da própria estação. Não exige SUPER_ADMIN. */
export async function consultarSituacaoEstacao(
  repositorioEstacao: RepositorioPdvEstacao,
  repositorioSolicitacao: RepositorioSolicitacaoEstacao,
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
  if (entrada.operacao != null && entrada.operacao !== "consultar") {
    throw new ErroPdvEstacao("OPERACAO_INVALIDA", "Operação da estação inválida.");
  }
  const prova = autenticarProva({
    empresaId: entrada.empresaId,
    usuarioId: entrada.usuarioId,
    estacaoId: entrada.estacaoId,
    segredo: entrada.segredo,
    desafio: entrada.desafio,
    prova: entrada.prova,
    operacao: "consultar",
  });

  const terminal = await repositorioEstacao.buscarPorEstacaoId(entrada.empresaId, prova.estacaoId);
  if (terminal && terminal.ativo) {
    limparFalhasEstacao(prova.chave);
    const aprovada = await repositorioSolicitacao.buscarUltima(entrada.empresaId, prova.estacaoId);
    return {
      situacao: "vinculada" as const,
      terminal: { id: terminal.id, codigo: terminal.codigo, nome: terminal.nome },
      nomeSolicitado: aprovada?.status === "aprovada" ? aprovada.nomeSolicitado : null,
    };
  }

  const solicitacao = await repositorioSolicitacao.buscarUltima(entrada.empresaId, prova.estacaoId);
  if (!solicitacao) {
    limparFalhasEstacao(prova.chave);
    return { situacao: "nenhuma" as const };
  }
  if (solicitacao.status === "pendente") {
    limparFalhasEstacao(prova.chave);
    return {
      situacao: "pendente" as const,
      nomeSolicitado: solicitacao.nomeSolicitado,
      solicitadoEm: solicitacao.criadoEm,
    };
  }
  if (solicitacao.status === "aprovada") {
    limparFalhasEstacao(prova.chave);
    if (terminal) {
      return {
        situacao: "vinculada" as const,
        terminal: { id: terminal.id, codigo: terminal.codigo, nome: terminal.nome },
        nomeSolicitado: solicitacao.nomeSolicitado,
      };
    }
    return { situacao: "pendente" as const, nomeSolicitado: solicitacao.nomeSolicitado, solicitadoEm: solicitacao.criadoEm };
  }
  limparFalhasEstacao(prova.chave);
  return { situacao: "rejeitada" as const, motivo: solicitacao.motivo };
}

/** ERP lista solicitações da empresa da sessão. */
export async function listarSolicitacoesEstacao(
  repositorioSolicitacao: RepositorioSolicitacaoEstacao,
  entrada: { empresaId: number; perfil: string },
) {
  exigirSuperAdminEstacao(entrada.perfil);
  return repositorioSolicitacao.listar(entrada.empresaId);
}

/** ERP aprova (cria e ativa o terminal) ou rejeita a solicitação. */
export async function decidirSolicitacaoEstacao(
  repositorioEstacao: RepositorioPdvEstacao,
  repositorioSolicitacao: RepositorioSolicitacaoEstacao,
  entrada: {
    empresaId: number;
    usuarioId: number;
    perfil: string;
    solicitacaoId: unknown;
    acao: unknown;
    codigo?: unknown;
    nome?: unknown;
    motivo?: unknown;
  },
) {
  exigirSuperAdminEstacao(entrada.perfil);
  const solicitacaoId = typeof entrada.solicitacaoId === "number"
    ? entrada.solicitacaoId
    : typeof entrada.solicitacaoId === "string" && /^\d+$/.test(entrada.solicitacaoId)
      ? Number(entrada.solicitacaoId)
      : NaN;
  if (!Number.isInteger(solicitacaoId) || solicitacaoId <= 0) {
    throw new ErroPdvEstacao("SOLICITACAO_INVALIDA", "Identificador de solicitação inválido.");
  }
  if (entrada.acao !== "aprovar" && entrada.acao !== "rejeitar") {
    throw new ErroPdvEstacao("ACAO_INVALIDA", "Ação da solicitação inválida.");
  }

  const solicitacao = await repositorioSolicitacao.buscarPorId(entrada.empresaId, solicitacaoId);
  if (!solicitacao) {
    throw new ErroPdvEstacao("SOLICITACAO_NAO_ENCONTRADA", "Solicitação não encontrada nesta empresa.");
  }
  if (solicitacao.status !== "pendente") {
    throw new ErroPdvEstacao("SOLICITACAO_JA_DECIDIDA", "Esta solicitação já foi decidida.");
  }

  if (entrada.acao === "rejeitar") {
    const rejeitada = await repositorioSolicitacao.rejeitar({
      empresaId: entrada.empresaId,
      solicitacaoId,
      usuarioId: entrada.usuarioId,
      motivo: normalizarMotivo(entrada.motivo),
    });
    if (!rejeitada) {
      throw new ErroPdvEstacao("SOLICITACAO_JA_DECIDIDA", "Esta solicitação já foi decidida.");
    }
    return { solicitacao: rejeitada, terminal: null };
  }

  let dados;
  try {
    dados = validarDadosPdvTerminal({
      codigo: entrada.codigo,
      nome: entrada.nome ?? solicitacao.nomeSolicitado,
    });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      throw new ErroPdvEstacao(error.codigo, error.message);
    }
    throw error;
  }
  if (await repositorioSolicitacao.codigoEmUso(entrada.empresaId, dados.codigo)) {
    throw new ErroPdvEstacao("CODIGO_DUPLICADO", "Já existe um terminal com este código nesta instalação.");
  }
  const jaVinculada = await repositorioEstacao.buscarPorEstacaoId(entrada.empresaId, solicitacao.estacaoId);
  if (jaVinculada) {
    throw new ErroPdvEstacao("JA_VINCULADA", "Esta estação já está vinculada a um terminal.");
  }

  const aprovada = await repositorioSolicitacao.aprovar({
    empresaId: entrada.empresaId,
    solicitacaoId,
    usuarioId: entrada.usuarioId,
    codigo: dados.codigo,
    nome: dados.nome,
  });
  if (!aprovada) {
    throw new ErroPdvEstacao("SOLICITACAO_JA_DECIDIDA", "Esta solicitação já foi decidida.");
  }
  return {
    solicitacao: aprovada.solicitacao,
    terminal: { id: aprovada.terminalId, codigo: dados.codigo, nome: dados.nome },
  };
}
