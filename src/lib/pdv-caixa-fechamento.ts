/**
 * CG-CAIXA-01 — encerramento de sessão e saldo sugerido da próxima abertura.
 * Totais vêm do repositório. empresaId e operadorId vêm da sessão autenticada.
 */

import {
  calcularTotalContadoCentavos,
  DENOMINACOES_CAIXA,
  diferencaConferenciaCentavos,
  dinheiroEsperadoCentavos,
  parseQuantidadeContagem,
  reaisDeCentavos,
  type ContagemCaixa,
} from "./caixa-fechamento-ui.ts";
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

export type SnapshotFinanceiroFechamento = {
  caixaSessaoId: number;
  terminalId: number;
  status: string;
  saldoInicial: number | null;
  totalVendas: number | null;
  totalDinheiro: number | null;
  totalPix: number | null;
  totalDebito: number | null;
  totalCredito: number | null;
  suprimentos: number | null;
  sangrias: number | null;
};

export type SessaoCaixaFechamento = {
  id: number;
  empresaId: number;
  terminalId: number;
  operadorId: number;
  status: string;
  saldoAbertura: number;
  saldoInformadoFechamento: number | null;
  fechadoEm: Date | null;
};

export type DadosFechamentoPersistir = {
  empresaId: number;
  caixaSessaoId: number;
  operadorId: number;
  saldoInformado: number;
  saldoCalculado: number;
  divergencia: number;
  autorizacaoDivergenciaUsuarioId: number | null;
  observacaoFechamento: string | null;
  retirada: number;
  descricaoRetirada: string;
};

export type ResultadoFechamentoCaixa = {
  caixaSessaoId: number;
  status: "fechada";
  saldoInformado: number;
  saldoCalculado: number;
  divergencia: number;
  retirada: number;
  saldoSugeridoProximaAbertura: number;
  fechadoEm: Date;
};

export type SaldoSugeridoAbertura = {
  valorSugerido: number;
  ultimaSessaoId: number | null;
  fechadoEm: string | null;
  mensagem: string;
};

export type RepositorioFechamentoCaixa = {
  buscarSessao(empresaId: number, caixaSessaoId: number): Promise<SessaoCaixaFechamento | null>;
  carregarSnapshot(
    empresaId: number,
    terminalId: number,
    caixaSessaoId: number,
  ): Promise<SnapshotFinanceiroFechamento | null>;
  fecharAtomicamente(dados: DadosFechamentoPersistir): Promise<ResultadoFechamentoCaixa>;
  buscarUltimaSessaoFechada(
    empresaId: number,
    terminalId: number,
  ): Promise<SessaoCaixaFechamento | null>;
  somarRetiradaFechamento(empresaId: number, caixaSessaoId: number): Promise<number>;
};

function exigirEmpresaOperador(empresaId: number, operadorId: number) {
  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    throw new ErroPdvCaixa("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  if (!Number.isInteger(operadorId) || operadorId <= 0) {
    throw new ErroPdvCaixa("OPERADOR_INVALIDO", "Operador da sessão inválido.");
  }
}

export function validarCaixaSessaoId(valor: unknown): number {
  const id = typeof valor === "number" ? valor : typeof valor === "string" && /^\d+$/.test(valor.trim())
    ? Number(valor.trim())
    : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvCaixa("CAIXA_SESSAO_INVALIDA", "Identificador da sessão de caixa inválido.");
  }
  return id;
}

export function validarContagemConferencia(contagem: unknown): {
  contagem: ContagemCaixa;
  totalContadoCentavos: number;
} {
  if (!contagem || typeof contagem !== "object" || Array.isArray(contagem)) {
    throw new ErroPdvCaixa("CONFERENCIA_OBRIGATORIA", "Informe a conferência física por cédulas e moedas.");
  }
  const origem = contagem as Record<string, unknown>;
  const normalizada: ContagemCaixa = {};
  for (const denom of DENOMINACOES_CAIXA) {
    const bruto = origem[denom.id];
    if (bruto == null || bruto === "") {
      normalizada[denom.id] = "0";
      continue;
    }
    if (typeof bruto !== "string" && typeof bruto !== "number") {
      throw new ErroPdvCaixa("CONTAGEM_INVALIDA", "Quantidade inválida na conferência física.");
    }
    const texto = String(bruto);
    if (parseQuantidadeContagem(texto) == null) {
      throw new ErroPdvCaixa("CONTAGEM_INVALIDA", "Informe quantidades inteiras válidas para todas as cédulas e moedas.");
    }
    normalizada[denom.id] = texto;
  }
  const total = calcularTotalContadoCentavos(normalizada);
  if (total == null) {
    throw new ErroPdvCaixa("CONTAGEM_INVALIDA", "Não foi possível calcular o total contado.");
  }
  return { contagem: normalizada, totalContadoCentavos: total };
}

export function validarRetirada(valor: unknown, totalContado: number): number {
  const retirada = valor === null || valor === undefined || valor === ""
    ? 0
    : validarValorAbertura(valor);
  if (retirada > totalContado + 1e-9) {
    throw new ErroPdvCaixa("RETIRADA_INVALIDA", "A retirada não pode ser maior que o dinheiro contado.");
  }
  return retirada;
}

export function calcularSaldoSugerido(contado: number, retirada: number): number {
  return Math.round((contado - retirada) * 100) / 100;
}

function textoOpcional(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

export async function fecharCaixaSessao(
  deps: {
    terminais: RepositorioPdvTerminais;
    fechamento: RepositorioFechamentoCaixa;
  },
  entrada: {
    empresaId: number;
    operadorId: number;
    terminalId: unknown;
    caixaSessaoId: unknown;
    contagem: unknown;
    retirada?: unknown;
    justificativa?: unknown;
    observacao?: unknown;
    podeFechar: boolean;
    podeAutorizarDivergencia: boolean;
  },
): Promise<ResultadoFechamentoCaixa> {
  if (!entrada.podeFechar) {
    throw new ErroPdvCaixa("SEM_PERMISSAO", "Sem permissão para fechar caixa.");
  }
  exigirEmpresaOperador(entrada.empresaId, entrada.operadorId);
  const terminalId = validarTerminalId(entrada.terminalId);
  const caixaSessaoId = validarCaixaSessaoId(entrada.caixaSessaoId);

  try {
    await obterPdvTerminal(deps.terminais, {
      empresaId: entrada.empresaId,
      id: terminalId,
    });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      throw new ErroPdvCaixa(error.codigo, error.message);
    }
    throw error;
  }

  const sessao = await deps.fechamento.buscarSessao(entrada.empresaId, caixaSessaoId);
  if (!sessao || sessao.terminalId !== terminalId) {
    throw new ErroPdvCaixa("SESSAO_AUSENTE", "Sessão de caixa não encontrada para este terminal.");
  }
  if (sessao.status !== "aberta") {
    throw new ErroPdvCaixa("SESSAO_JA_FECHADA", "Esta sessão de caixa já foi encerrada.");
  }

  const snapshot = await deps.fechamento.carregarSnapshot(
    entrada.empresaId,
    terminalId,
    caixaSessaoId,
  );
  if (!snapshot) {
    throw new ErroPdvCaixa("SESSAO_AUSENTE", "Sessão de caixa não encontrada para este terminal.");
  }

  const esperadoCentavos = dinheiroEsperadoCentavos({
    saldoInicial: snapshot.saldoInicial,
    totalDinheiro: snapshot.totalDinheiro,
    suprimentos: snapshot.suprimentos,
    sangrias: snapshot.sangrias,
  });
  if (esperadoCentavos == null) {
    throw new ErroPdvCaixa(
      "RESUMO_INDISPONIVEL",
      "O resumo financeiro da sessão está incompleto. O caixa não foi fechado.",
    );
  }

  const { totalContadoCentavos } = validarContagemConferencia(entrada.contagem);
  const diferencaCentavos = diferencaConferenciaCentavos(totalContadoCentavos, esperadoCentavos);
  if (diferencaCentavos == null) {
    throw new ErroPdvCaixa("CONFERENCIA_OBRIGATORIA", "A conferência física é obrigatória para fechar o caixa.");
  }

  const justificativa = textoOpcional(entrada.justificativa);
  const observacao = textoOpcional(entrada.observacao);
  if (diferencaCentavos !== 0) {
    if (!justificativa) {
      throw new ErroPdvCaixa(
        "JUSTIFICATIVA_OBRIGATORIA",
        "Informe a justificativa da divergência para fechar o caixa.",
      );
    }
    if (!entrada.podeAutorizarDivergencia) {
      throw new ErroPdvCaixa(
        "DIVERGENCIA_NAO_AUTORIZADA",
        "Sem permissão para fechar caixa com divergência.",
      );
    }
  }

  const totalContado = reaisDeCentavos(totalContadoCentavos);
  const saldoCalculado = reaisDeCentavos(esperadoCentavos);
  const divergencia = reaisDeCentavos(diferencaCentavos);
  let retirada: number;
  try {
    retirada = validarRetirada(entrada.retirada, totalContado);
  } catch (error) {
    if (error instanceof ErroPdvCaixa && (error.codigo === "VALOR_INVALIDO" || error.codigo === "VALOR_NEGATIVO")) {
      throw new ErroPdvCaixa("RETIRADA_INVALIDA", "Valor de retirada inválido.");
    }
    throw error;
  }

  const observacaoFechamento = [justificativa, observacao].filter(Boolean).join(" | ") || null;

  return deps.fechamento.fecharAtomicamente({
    empresaId: entrada.empresaId,
    caixaSessaoId,
    operadorId: entrada.operadorId,
    saldoInformado: totalContado,
    saldoCalculado,
    divergencia,
    autorizacaoDivergenciaUsuarioId: diferencaCentavos !== 0 ? entrada.operadorId : null,
    observacaoFechamento,
    retirada,
    descricaoRetirada: `Retirada no fechamento — sessão #${caixaSessaoId}`,
  });
}

export async function consultarSaldoSugeridoAbertura(
  deps: {
    terminais: RepositorioPdvTerminais;
    fechamento: RepositorioFechamentoCaixa;
  },
  entrada: {
    empresaId: number;
    terminalId: unknown;
  },
): Promise<SaldoSugeridoAbertura> {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroPdvCaixa("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  const terminalId = validarTerminalId(entrada.terminalId);

  try {
    await obterPdvTerminal(deps.terminais, {
      empresaId: entrada.empresaId,
      id: terminalId,
    });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      throw new ErroPdvCaixa(error.codigo, error.message);
    }
    throw error;
  }

  const ultima = await deps.fechamento.buscarUltimaSessaoFechada(entrada.empresaId, terminalId);
  if (!ultima) {
    return {
      valorSugerido: 0,
      ultimaSessaoId: null,
      fechadoEm: null,
      mensagem: "Nenhum fechamento anterior encontrado.",
    };
  }
  if (ultima.saldoInformadoFechamento == null) {
    return {
      valorSugerido: 0,
      ultimaSessaoId: ultima.id,
      fechadoEm: ultima.fechadoEm ? ultima.fechadoEm.toISOString() : null,
      mensagem: "O último fechamento não possui dinheiro contado persistido.",
    };
  }

  const retirada = await deps.fechamento.somarRetiradaFechamento(entrada.empresaId, ultima.id);
  return {
    valorSugerido: calcularSaldoSugerido(ultima.saldoInformadoFechamento, retirada),
    ultimaSessaoId: ultima.id,
    fechadoEm: ultima.fechadoEm ? ultima.fechadoEm.toISOString() : null,
    mensagem: "Saldo sugerido a partir do último fechamento: dinheiro contado menos a retirada.",
  };
}
