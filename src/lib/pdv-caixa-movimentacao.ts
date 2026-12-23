/**
 * CG-CAIXA-11 — sangria e suprimento vinculados à sessão aberta do terminal.
 * empresaId/operadorId sempre da sessão autenticada; a sessão é resolvida no
 * servidor por empresa+terminal — caixaSessaoId arbitrário do renderer é ignorado.
 */

import {
  ErroPdvCaixa,
  validarTerminalId,
  validarValorAbertura,
} from "./pdv-caixa.ts";
import {
  ErroPdvTerminal,
  obterPdvTerminal,
  type RepositorioPdvTerminais,
} from "./pdv-terminais.ts";

export type TipoMovimentacaoSessao = "sangria" | "suprimento";

export type MovimentoSessaoItem = {
  id: number;
  tipo: string;
  valor: number;
  formaPagamento: string | null;
  descricao: string;
  usuarioNome: string | null;
  criadoEm: string;
};

export type ResultadoMovimentacaoCaixa = {
  caixaSessaoId: number;
  movimento: {
    id: number;
    tipo: TipoMovimentacaoSessao;
    valor: number;
    descricao: string;
    criadoEm: string;
  };
};

export type DadosMovimentacaoCaixa = {
  empresaId: number;
  terminalId: number;
  operadorId: number;
  tipo: TipoMovimentacaoSessao;
  valor: number;
  motivo: string;
};

export type RepositorioMovimentacaoCaixa = {
  /** Insert + auditoria na mesma transação; sangria limitada ao esperado sob lock da sessão. */
  registrarAtomico(dados: DadosMovimentacaoCaixa): Promise<ResultadoMovimentacaoCaixa>;
  listarPorSessao(empresaId: number, caixaSessaoId: number): Promise<MovimentoSessaoItem[]>;
  /** Id da sessão aberta do terminal (para leitura de movimentações). */
  sessaoAbertaId(empresaId: number, terminalId: number): Promise<number | null>;
};

export function validarTipoMovimentacao(valor: unknown): TipoMovimentacaoSessao {
  if (valor === "sangria" || valor === "suprimento") return valor;
  throw new ErroPdvCaixa("TIPO_MOVIMENTACAO_INVALIDO", "Tipo de movimentação inválido. Use sangria ou suprimento.");
}

export function validarMotivoMovimentacao(valor: unknown): string {
  const motivo = typeof valor === "string" ? valor.trim() : "";
  if (!motivo) {
    throw new ErroPdvCaixa("MOTIVO_OBRIGATORIO", "Informe o motivo da movimentação.");
  }
  if (motivo.length > 500) {
    throw new ErroPdvCaixa("MOTIVO_INVALIDO", "Motivo muito longo.");
  }
  return motivo;
}

export function validarValorMovimentacao(valor: unknown): number {
  const n = validarValorAbertura(valor);
  if (n <= 0) {
    throw new ErroPdvCaixa("VALOR_INVALIDO", "Informe um valor maior que zero.");
  }
  return n;
}

function exigirEmpresaOperador(empresaId: number, operadorId: number) {
  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    throw new ErroPdvCaixa("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  if (!Number.isInteger(operadorId) || operadorId <= 0) {
    throw new ErroPdvCaixa("OPERADOR_INVALIDO", "Operador da sessão inválido.");
  }
}

export async function registrarMovimentacaoCaixa(
  deps: {
    terminais: RepositorioPdvTerminais;
    movimentacao: RepositorioMovimentacaoCaixa;
  },
  entrada: {
    empresaId: number;
    operadorId: number;
    terminalId: unknown;
    tipo: unknown;
    valor: unknown;
    motivo: unknown;
  },
): Promise<ResultadoMovimentacaoCaixa> {
  exigirEmpresaOperador(entrada.empresaId, entrada.operadorId);
  const terminalId = validarTerminalId(entrada.terminalId);
  const tipo = validarTipoMovimentacao(entrada.tipo);
  const valor = validarValorMovimentacao(entrada.valor);
  const motivo = validarMotivoMovimentacao(entrada.motivo);

  try {
    await obterPdvTerminal(deps.terminais, { empresaId: entrada.empresaId, id: terminalId });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      throw new ErroPdvCaixa(error.codigo, error.message);
    }
    throw error;
  }

  return deps.movimentacao.registrarAtomico({
    empresaId: entrada.empresaId,
    terminalId,
    operadorId: entrada.operadorId,
    tipo,
    valor,
    motivo,
  });
}

export async function consultarMovimentacoesCaixa(
  deps: {
    terminais: RepositorioPdvTerminais;
    movimentacao: RepositorioMovimentacaoCaixa;
  },
  entrada: { empresaId: number; terminalId: unknown },
): Promise<MovimentoSessaoItem[]> {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroPdvCaixa("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  const terminalId = validarTerminalId(entrada.terminalId);
  try {
    await obterPdvTerminal(deps.terminais, { empresaId: entrada.empresaId, id: terminalId });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      throw new ErroPdvCaixa(error.codigo, error.message);
    }
    throw error;
  }
  const sessaoId = await deps.movimentacao.sessaoAbertaId(entrada.empresaId, terminalId);
  if (!sessaoId) return [];
  return deps.movimentacao.listarPorSessao(entrada.empresaId, sessaoId);
}
