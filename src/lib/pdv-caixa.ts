/**
 * CG-PDV-05 — Abertura de sessão de caixa (atômica com movimento inicial).
 * empresaId e operadorId sempre da sessão autenticada — nunca do cliente HTTP.
 */

import {
  ErroPdvTerminal,
  exigirPdvTerminalAtivo,
  obterPdvTerminal,
  type RepositorioPdvTerminais,
} from "./pdv-terminais.ts";

export type PdvCaixaSessao = {
  id: number;
  empresaId: number;
  terminalId: number;
  operadorId: number;
  status: "aberta";
  saldoAbertura: number;
  abertoEm: Date;
};

export type MovimentoAberturaCaixa = {
  id: number;
  empresaId: number;
  tipo: "abertura";
  valor: number;
  descricao: string;
  usuarioId: number;
  caixaSessaoId: number;
  criadoEm: Date;
};

export type DadosAberturaCaixaPersistir = {
  empresaId: number;
  terminalId: number;
  operadorId: number;
  saldoAbertura: number;
  descricaoMovimento: string;
};

export type RepositorioAberturaCaixa = {
  /** Insere sessão + movimento na mesma unidade atômica; rollback se qualquer etapa falhar. */
  abrirAtomicamente(
    dados: DadosAberturaCaixaPersistir,
  ): Promise<{ sessao: PdvCaixaSessao; movimento: MovimentoAberturaCaixa }>;
};

/** CG-PDV-06 — leitura da sessão aberta (não altera abertura). */
export type SessaoCaixaAbertaConsulta = {
  id: number;
  terminal: { id: number; codigo: string; nome: string };
  operadorId: number;
  status: "aberta";
  saldoAbertura: number;
  abertoEm: Date;
};

export type RepositorioConsultaCaixaSessao = {
  buscarAbertaPorTerminal(
    empresaId: number,
    terminalId: number,
  ): Promise<PdvCaixaSessao | null>;
};

export class ErroPdvCaixa extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPdvCaixa";
    this.codigo = codigo;
  }
}

export function validarTerminalId(valor: unknown): number {
  const id = typeof valor === "number" ? valor : typeof valor === "string" && /^\d+$/.test(valor.trim())
    ? Number(valor.trim())
    : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvCaixa("TERMINAL_INVALIDO", "Identificador de terminal inválido.");
  }
  return id;
}

export function validarValorAbertura(valor: unknown): number {
  if (valor === null || valor === undefined || valor === "") {
    throw new ErroPdvCaixa("VALOR_INVALIDO", "Valor de abertura é obrigatório.");
  }
  let n: number;
  if (typeof valor === "number") {
    n = valor;
  } else if (typeof valor === "string") {
    const t = valor.trim().replace(",", ".");
    if (!t || !/^-?\d+(\.\d+)?$/.test(t)) {
      throw new ErroPdvCaixa("VALOR_INVALIDO", "Valor de abertura inválido.");
    }
    n = Number(t);
  } else {
    throw new ErroPdvCaixa("VALOR_INVALIDO", "Valor de abertura inválido.");
  }
  if (!Number.isFinite(n)) {
    throw new ErroPdvCaixa("VALOR_INVALIDO", "Valor de abertura inválido.");
  }
  if (n < 0) {
    throw new ErroPdvCaixa("VALOR_NEGATIVO", "Valor de abertura não pode ser negativo.");
  }
  const cents = Math.round(n * 100);
  if (Math.abs(n * 100 - cents) > 1e-6) {
    throw new ErroPdvCaixa("VALOR_INVALIDO", "Valor de abertura deve ter no máximo 2 casas decimais.");
  }
  return cents / 100;
}

function exigirEmpresaOperador(empresaId: number, operadorId: number) {
  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    throw new ErroPdvCaixa("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  if (!Number.isInteger(operadorId) || operadorId <= 0) {
    throw new ErroPdvCaixa("OPERADOR_INVALIDO", "Operador da sessão inválido.");
  }
}

/**
 * Abre caixa: valida terminal ativo, cria sessão `aberta` + movimento `abertura` atomicamente.
 * Não cria terminal. Não aceita empresa/operador do HTTP — apenas dos args de sessão.
 */
export async function abrirCaixaSessao(
  deps: {
    terminais: RepositorioPdvTerminais;
    caixa: RepositorioAberturaCaixa;
  },
  entrada: {
    empresaId: number;
    operadorId: number;
    terminalId: unknown;
    valorAbertura: unknown;
  },
) {
  exigirEmpresaOperador(entrada.empresaId, entrada.operadorId);
  const terminalId = validarTerminalId(entrada.terminalId);
  const saldoAbertura = validarValorAbertura(entrada.valorAbertura);

  let terminal;
  try {
    terminal = await exigirPdvTerminalAtivo(deps.terminais, {
      empresaId: entrada.empresaId,
      id: terminalId,
    });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      throw new ErroPdvCaixa(error.codigo, error.message);
    }
    throw error;
  }

  const descricaoMovimento = `Abertura de caixa — terminal ${terminal.codigo}`;

  return deps.caixa.abrirAtomicamente({
    empresaId: entrada.empresaId,
    terminalId: terminal.id,
    operadorId: entrada.operadorId,
    saldoAbertura,
    descricaoMovimento,
  });
}

/**
 * CG-PDV-06 — consulta sessão `aberta` do terminal na empresa da autenticação.
 * Sem sessão aberta → `null` (não é erro). Terminal inexistente na empresa → erro.
 * Não abre/fecha caixa. empresaId só do arg de sessão.
 */
export async function consultarSessaoCaixaAberta(
  deps: {
    terminais: RepositorioPdvTerminais;
    consulta: RepositorioConsultaCaixaSessao;
  },
  entrada: {
    empresaId: number;
    terminalId: unknown;
  },
): Promise<SessaoCaixaAbertaConsulta | null> {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroPdvCaixa("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  const terminalId = validarTerminalId(entrada.terminalId);

  let terminal;
  try {
    terminal = await obterPdvTerminal(deps.terminais, {
      empresaId: entrada.empresaId,
      id: terminalId,
    });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      throw new ErroPdvCaixa(error.codigo, error.message);
    }
    throw error;
  }

  const sessao = await deps.consulta.buscarAbertaPorTerminal(
    entrada.empresaId,
    terminal.id,
  );
  if (!sessao) return null;

  return {
    id: sessao.id,
    terminal: { id: terminal.id, codigo: terminal.codigo, nome: terminal.nome },
    operadorId: sessao.operadorId,
    status: "aberta",
    saldoAbertura: sessao.saldoAbertura,
    abertoEm: sessao.abertoEm,
  };
}

export function statusHttpErroPdvCaixa(erro: ErroPdvCaixa): number {
  switch (erro.codigo) {
    case "SESSAO_JA_ABERTA":
    case "SESSAO_JA_FECHADA":
    case "TERMINAL_INATIVO":
    case "RESUMO_INDISPONIVEL":
      return 409;
    case "TERMINAL_AUSENTE":
    case "SESSAO_AUSENTE":
      return 404;
    case "SEM_PERMISSAO":
    case "DIVERGENCIA_NAO_AUTORIZADA":
      return 403;
    case "VALOR_NEGATIVO":
    case "VALOR_INVALIDO":
    case "TERMINAL_INVALIDO":
    case "EMPRESA_INVALIDA":
    case "OPERADOR_INVALIDO":
    case "CONFERENCIA_OBRIGATORIA":
    case "CONTAGEM_INVALIDA":
    case "JUSTIFICATIVA_OBRIGATORIA":
    case "RETIRADA_INVALIDA":
    case "CAIXA_SESSAO_INVALIDA":
    case "TIPO_MOVIMENTACAO_INVALIDO":
    case "MOTIVO_OBRIGATORIO":
    case "MOTIVO_INVALIDO":
    case "SANGRIA_EXCEDE_DISPONIVEL":
      return 422;
    default:
      return 400;
  }
}
