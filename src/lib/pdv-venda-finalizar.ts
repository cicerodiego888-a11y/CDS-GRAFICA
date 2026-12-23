/**
 * CG-PDV-10 — Finalização comercial do PDV (domínio).
 * Preços recalculados no servidor; empresa/operador só da sessão.
 */

import { createHash } from "node:crypto";
import {
  centavosDeDecimal,
  formatarCentavos,
  validarChaveIdempotencia,
} from "./pagamentos/core.ts";
import {
  calcularCarrinhoPdv,
  type CarrinhoCalculado,
  type RepositorioCarrinhoPdv,
} from "./pdv-carrinho.ts";
import { FORMAS_PAGAMENTO_PADRAO } from "./utils.ts";

export type PagamentoPdvEntrada = {
  formaPagamento?: unknown;
  /** Alias do contrato CG-PDV-02 (`forma`). */
  forma?: unknown;
  valor: unknown;
  /** Somente dinheiro: valor entregue pelo cliente (troco = entregue − valor). Não é persistido como coluna extra. */
  valorEntregue?: unknown;
  /** Somente dinheiro: troco explícito; se informado, não pode exceder o pagamento em dinheiro. */
  troco?: unknown;
};

export type EntradaFinalizarVendaPdv = {
  empresaId: number;
  operadorId: number;
  terminalId: unknown;
  caixaSessaoId: unknown;
  clienteId?: unknown;
  idempotencyKey: unknown;
  itens: unknown;
  pagamentos: unknown;
};

export type VendaPdvFinalizada = {
  vendaId: number;
  numero: number;
  total: string;
  totalPago: string;
  chaveImportacao: string;
  idempotencyKey: string;
  origem: "pdv";
  status: "confirmada";
  fiscalStatus: "nao_emitido" | "pendente" | "nao_aplicavel";
  fiscalPendencias: string[];
  itens: CarrinhoCalculado["itens"];
  recebimentos: { id: number; formaPagamento: string; valor: string }[];
  movimentosCaixa: { id: number; tipo: string; valor: string }[];
  baixasEstoque: {
    itemId: number;
    origemCatalogo: string;
    quantidade: string;
    livroOrigem?: "fiscal" | "gerencial";
  }[];
  /** CG-PRODUTO-01 — totais das parcelas fiscal/gerencial da venda. */
  parcelas?: { valorFiscal: string; valorNaoFiscal: string };
  troco: string;
};

export type RepositorioFinalizacaoPdv = {
  buscarVendaPorIdempotencia(
    empresaId: number,
    idempotencyKey: string,
  ): Promise<{
    fingerprint: string | null;
    responseJson: string | null;
    vendaId: number;
  } | null>;
  /** Executa venda+itens+recebimentos+caixa+estoque+snapshot na mesma TX. */
  finalizarAtomicamente(dados: DadosPersistirFinalizacaoPdv): Promise<VendaPdvFinalizada>;
};

export type DadosPersistirFinalizacaoPdv = {
  empresaId: number;
  operadorId: number;
  terminalId: number;
  caixaSessaoId: number;
  clienteId: number | null; // null → resolver consumidor padrão no adapter
  idempotencyKey: string;
  fingerprint: string;
  chaveImportacao: string;
  carrinho: CarrinhoCalculado;
  itensEntrada: { produtoId: number; quantidade: unknown }[];
  pagamentos: { formaPagamento: string; valor: string; valorEntregue: string | null; troco: string }[];
  pagamentosRaw: unknown;
};

export class ErroPdvFinalizacao extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPdvFinalizacao";
    this.codigo = codigo;
  }
}

function parseIdPositivo(valor: unknown, codigo: string, rotulo: string): number {
  const id =
    typeof valor === "number"
      ? valor
      : typeof valor === "string" && /^\d+$/.test(valor.trim())
        ? Number(valor.trim())
        : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvFinalizacao(codigo, `${rotulo} inválido.`);
  }
  return id;
}

function parseDecimalNaoNegativo(valor: unknown, codigo: string, mensagem: string): bigint {
  const bruto = typeof valor === "number" ? valor.toFixed(2) : valor;
  if (typeof bruto !== "string") {
    throw new ErroPdvFinalizacao(codigo, mensagem);
  }
  const t = bruto.trim();
  if (t === "0" || t === "0.0" || t === "0.00") return BigInt(0);
  try {
    return centavosDeDecimal(t);
  } catch {
    throw new ErroPdvFinalizacao(codigo, mensagem);
  }
}

export function normalizarFormaPagamentoPdv(valor: unknown): string {
  if (typeof valor !== "string" || !valor.trim()) {
    throw new ErroPdvFinalizacao("FORMA_PAGAMENTO_INVALIDA", "Forma de pagamento inválida.");
  }
  const bruto = valor.trim();
  const hit = FORMAS_PAGAMENTO_PADRAO.find((f) => f.toLowerCase() === bruto.toLowerCase());
  if (!hit) {
    throw new ErroPdvFinalizacao(
      "FORMA_PAGAMENTO_INVALIDA",
      `Forma de pagamento não suportada no PDV. Use: ${FORMAS_PAGAMENTO_PADRAO.join(", ")}.`,
    );
  }
  return hit;
}

export function validarPagamentosPdv(
  pagamentosRaw: unknown,
  totalCentavos: bigint,
): { formaPagamento: string; valor: string; valorEntregue: string | null; troco: string }[] {
  if (!Array.isArray(pagamentosRaw) || pagamentosRaw.length === 0) {
    throw new ErroPdvFinalizacao("PAGAMENTOS_OBRIGATORIOS", "Informe ao menos um pagamento.");
  }
  if (pagamentosRaw.length > 20) {
    throw new ErroPdvFinalizacao("PAGAMENTOS_LIMITE", "Número de pagamentos excede o limite.");
  }

  const out: { formaPagamento: string; valor: string; valorEntregue: string | null; troco: string }[] = [];
  let soma = BigInt(0);

  for (const raw of pagamentosRaw) {
    if (!raw || typeof raw !== "object") {
      throw new ErroPdvFinalizacao("PAGAMENTO_INVALIDO", "Pagamento inválido.");
    }
    const p = raw as PagamentoPdvEntrada;
    const forma = normalizarFormaPagamentoPdv(p.formaPagamento ?? p.forma);
    let valorCentavos: bigint;
    try {
      valorCentavos = centavosDeDecimal(
        typeof p.valor === "number" ? p.valor.toFixed(2) : p.valor,
      );
    } catch {
      throw new ErroPdvFinalizacao("VALOR_PAGAMENTO_INVALIDO", "Valor de pagamento inválido.");
    }
    const valor = formatarCentavos(valorCentavos);
    let valorEntregue: string | null = null;
    let trocoCentavos = BigInt(0);
    const temEntregue = p.valorEntregue != null && p.valorEntregue !== "";
    const temTroco = p.troco != null && p.troco !== "";
    if (temEntregue || temTroco) {
      if (forma !== "Dinheiro") {
        throw new ErroPdvFinalizacao(
          "TROCO_SOMENTE_DINHEIRO",
          "Valor entregue / troco só é permitido em dinheiro.",
        );
      }
    }
    if (temTroco) {
      trocoCentavos = parseDecimalNaoNegativo(p.troco, "TROCO_INVALIDO", "Troco inválido.");
    }
    if (temEntregue) {
      let entregueCentavos: bigint;
      try {
        entregueCentavos = centavosDeDecimal(
          typeof p.valorEntregue === "number" ? p.valorEntregue.toFixed(2) : p.valorEntregue,
        );
      } catch {
        throw new ErroPdvFinalizacao("VALOR_ENTREGUE_INVALIDO", "Valor entregue inválido.");
      }
      if (entregueCentavos < valorCentavos) {
        throw new ErroPdvFinalizacao(
          "TROCO_INVALIDO",
          "Valor entregue menor que o valor pago em dinheiro.",
        );
      }
      const trocoCalculado = entregueCentavos - valorCentavos;
      if (temTroco && trocoCalculado !== trocoCentavos) {
        throw new ErroPdvFinalizacao("TROCO_INVALIDO", "Troco diverge do valor entregue.");
      }
      trocoCentavos = trocoCalculado;
      valorEntregue = formatarCentavos(entregueCentavos);
    } else {
      // Troco enviado sem valor recebido não é autoridade. O servidor registra troco zero.
      trocoCentavos = BigInt(0);
      valorEntregue = null;
    }
    soma += valorCentavos;
    out.push({
      formaPagamento: forma,
      valor,
      valorEntregue,
      troco: formatarCentavos(trocoCentavos),
    });
  }

  if (soma !== totalCentavos) {
    throw new ErroPdvFinalizacao(
      "PAGAMENTOS_DIVERGENTES",
      `Soma dos pagamentos (${formatarCentavos(soma)}) difere do total (${formatarCentavos(totalCentavos)}).`,
    );
  }
  return out;
}

export function dadosHistoricosPagamentoPdv(
  pagamento: { formaPagamento: string; valor: string; valorEntregue: string | null; troco: string },
  ordem: number,
): { valorRecebido: string | null; troco: string; ordem: number } {
  if (pagamento.formaPagamento === "Dinheiro") {
    return {
      valorRecebido: pagamento.valorEntregue,
      troco: pagamento.troco,
      ordem,
    };
  }
  return {
    valorRecebido: pagamento.valor,
    troco: "0.00",
    ordem,
  };
}

export function montarChaveImportacaoPdv(empresaId: number, idempotencyKey: string) {
  return `empresa:${empresaId}:pdv:${idempotencyKey}`;
}

export function montarFingerprintFinalizacao(dados: {
  terminalId: number;
  caixaSessaoId: number;
  clienteId: number | null;
  itens: { produtoId: number; quantidade: string }[];
  pagamentos: { formaPagamento: string; valor: string; valorEntregue: string | null; troco?: string }[];
  total: string;
}) {
  const canonico = {
    terminalId: dados.terminalId,
    caixaSessaoId: dados.caixaSessaoId,
    clienteId: dados.clienteId,
    total: dados.total,
    itens: [...dados.itens]
      .map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade }))
      .sort((a, b) => a.produtoId - b.produtoId || a.quantidade.localeCompare(b.quantidade)),
    pagamentos: [...dados.pagamentos]
      .map((p) => ({
        formaPagamento: p.formaPagamento,
        valor: p.valor,
        valorEntregue: p.valorEntregue,
        troco: p.troco ?? "0.00",
      }))
      .sort((a, b) => a.formaPagamento.localeCompare(b.formaPagamento) || a.valor.localeCompare(b.valor)),
  };
  return createHash("sha256").update(JSON.stringify(canonico)).digest("hex");
}

function parseItensEntrada(itensRaw: unknown): { produtoId: number; quantidade: unknown }[] {
  if (!Array.isArray(itensRaw) || itensRaw.length === 0) {
    throw new ErroPdvFinalizacao("CARRINHO_VAZIO", "Informe ao menos um item.");
  }
  return itensRaw.map((raw, idx) => {
    if (!raw || typeof raw !== "object") {
      throw new ErroPdvFinalizacao("ITEM_INVALIDO", `Item ${idx + 1} inválido.`);
    }
    const linha = raw as Record<string, unknown>;
    return {
      produtoId: parseIdPositivo(linha.produtoId, "PRODUTO_INVALIDO", "produtoId"),
      quantidade: linha.quantidade,
    };
  });
}

/**
 * Finaliza venda PDV. Não emite NFC-e. Não confia em preços do cliente.
 */
export async function finalizarVendaPdv(
  deps: {
    carrinho: RepositorioCarrinhoPdv;
    finalizar: RepositorioFinalizacaoPdv;
  },
  entrada: EntradaFinalizarVendaPdv,
): Promise<{ resultado: VendaPdvFinalizada; idempotente: boolean }> {
  if (!Number.isInteger(entrada.empresaId) || entrada.empresaId <= 0) {
    throw new ErroPdvFinalizacao("EMPRESA_INVALIDA", "Empresa da sessão inválida.");
  }
  if (!Number.isInteger(entrada.operadorId) || entrada.operadorId <= 0) {
    throw new ErroPdvFinalizacao("OPERADOR_INVALIDO", "Operador da sessão inválido.");
  }

  let idempotencyKey: string;
  try {
    idempotencyKey = validarChaveIdempotencia(entrada.idempotencyKey);
  } catch {
    throw new ErroPdvFinalizacao("IDEMPOTENCY_KEY_INVALIDA", "Chave de idempotência inválida.");
  }

  const terminalId = parseIdPositivo(entrada.terminalId, "TERMINAL_INVALIDO", "terminalId");
  const caixaSessaoId = parseIdPositivo(entrada.caixaSessaoId, "CAIXA_INVALIDO", "caixaSessaoId");
  let clienteId: number | null = null;
  if (entrada.clienteId != null && entrada.clienteId !== "") {
    clienteId = parseIdPositivo(entrada.clienteId, "CLIENTE_INVALIDO", "clienteId");
  }

  const itensEntrada = parseItensEntrada(entrada.itens);

  // Recálculo servidor (autoridade de preço) — antes da TX; adapter revalida estoque/caixa na TX.
  let carrinho: CarrinhoCalculado;
  try {
    carrinho = await calcularCarrinhoPdv(deps.carrinho, {
      empresaId: entrada.empresaId,
      itens: itensEntrada,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ErroPdvCarrinho") {
      const codigo = "codigo" in error && typeof (error as { codigo: unknown }).codigo === "string"
        ? (error as { codigo: string }).codigo
        : "CARRINHO_ERRO";
      throw new ErroPdvFinalizacao(codigo, error.message);
    }
    throw error;
  }

  const totalCentavos = centavosDeDecimal(carrinho.total);
  const pagamentos = validarPagamentosPdv(entrada.pagamentos, totalCentavos);

  const fingerprint = montarFingerprintFinalizacao({
    terminalId,
    caixaSessaoId,
    clienteId,
    itens: carrinho.itens.map((i) => ({
      produtoId: i.produtoId,
      quantidade: i.quantidade,
    })),
    pagamentos,
    total: carrinho.total,
  });

  const existente = await deps.finalizar.buscarVendaPorIdempotencia(
    entrada.empresaId,
    idempotencyKey,
  );
  if (existente) {
    if (existente.fingerprint && existente.fingerprint !== fingerprint) {
      throw new ErroPdvFinalizacao(
        "IDEMPOTENCY_CONFLITO",
        "Chave de idempotência reutilizada com payload diferente.",
      );
    }
    if (existente.responseJson) {
      const parsed = JSON.parse(existente.responseJson) as VendaPdvFinalizada;
      return { resultado: parsed, idempotente: true };
    }
  }

  const chaveImportacao = montarChaveImportacaoPdv(entrada.empresaId, idempotencyKey);

  try {
    const resultado = await deps.finalizar.finalizarAtomicamente({
      empresaId: entrada.empresaId,
      operadorId: entrada.operadorId,
      terminalId,
      caixaSessaoId,
      clienteId,
      idempotencyKey,
      fingerprint,
      chaveImportacao,
      carrinho,
      itensEntrada,
      pagamentos,
      pagamentosRaw: entrada.pagamentos,
    });
    return { resultado, idempotente: false };
  } catch (error) {
    if (error instanceof ErroPdvFinalizacao) throw error;
    // Corrida de idempotência: unique → reler
    if (error && typeof error === "object" && "code" in error && (error as { code: string }).code === "23505") {
      const again = await deps.finalizar.buscarVendaPorIdempotencia(
        entrada.empresaId,
        idempotencyKey,
      );
      if (again?.fingerprint && again.fingerprint !== fingerprint) {
        throw new ErroPdvFinalizacao(
          "IDEMPOTENCY_CONFLITO",
          "Chave de idempotência reutilizada com payload diferente.",
        );
      }
      if (again?.responseJson) {
        return { resultado: JSON.parse(again.responseJson) as VendaPdvFinalizada, idempotente: true };
      }
    }
    if (error instanceof Error && error.name === "ErroEstoqueGerencial") {
      const eg = error as Error & { codigo?: string };
      if (eg.codigo === "SALDO_INSUFICIENTE") {
        throw new ErroPdvFinalizacao("SALDO_INSUFICIENTE", eg.message);
      }
      throw new ErroPdvFinalizacao(eg.codigo ?? "ESTOQUE_ERRO", eg.message);
    }
    throw error;
  }
}

export function statusHttpErroPdvFinalizacao(erro: ErroPdvFinalizacao): number {
  switch (erro.codigo) {
    case "IDEMPOTENCY_CONFLITO":
    case "SESSAO_CAIXA_FECHADA":
    case "TERMINAL_INATIVO":
    case "PRODUTO_INDISPONIVEL":
    case "SALDO_INSUFICIENTE":
    case "ORIGEM_ESTOQUE_AMBIGUA":
    case "PAGAMENTOS_DIVERGENTES":
    case "F12_MOTOR_FISCAL_PENDENTE":
    case "F12_NAO_CONFIGURADO":
    case "TRATAMENTO_FISCAL_NAO_CONFIGURADO":
    case "CLASSIFICACAO_FISCAL_DIVERGENTE":
      return 409;
    case "PRODUTO_AUSENTE":
    case "CLIENTE_AUSENTE":
    case "TERMINAL_AUSENTE":
    case "CAIXA_AUSENTE":
      return 404;
    default:
      return 422;
  }
}
