export type StatusRecebimento = "INFORMADO" | "CONFIRMADO" | "ESTORNADO" | "CANCELADO";

export type ContaReceberCore = {
  id: number;
  empresaId: number;
  pedidoId: number | null;
  valorCentavos: bigint;
  recebidoCentavos: bigint;
  status: string;
};

export type PedidoRecebimentoCore = {
  id: number;
  empresaId: number;
  status: string;
  totalCentavos: bigint;
  totalPagoCentavos: bigint;
};

export type RecebimentoCore = {
  id: number;
  empresaId: number;
  pedidoId: number | null;
  vendaId?: number | null;
  valorCentavos: bigint;
  formaPagamento: string;
  status: StatusRecebimento;
  chaveIdempotencia: string;
  usuarioId: number;
  origem: string;
};

export type AlocacaoCore = {
  id: number;
  empresaId: number;
  recebimentoId: number;
  contaReceberId: number;
  valorAlocadoCentavos: bigint;
};

export type ResultadoRecebimentoCore = {
  recebimento: RecebimentoCore;
  alocacoes: AlocacaoCore[];
  jaExistia: boolean;
};

export type RepositorioRecebimentoCore = {
  buscarRecebimentoPorChave: (
    empresaId: number,
    chaveIdempotencia: string,
  ) => Promise<{ recebimento: RecebimentoCore; alocacoes: AlocacaoCore[] } | null>;
  lockPedidoEContas: (
    pedidoId: number,
    empresaId: number,
  ) => Promise<{ pedido: PedidoRecebimentoCore; contas: ContaReceberCore[] } | null>;
  confirmarTransacional: (params: {
    empresaId: number;
    pedidoId: number;
    valorCentavos: bigint;
    formaPagamento: string;
    chaveIdempotencia: string;
    usuarioId: number;
    origem: string;
    pedido: PedidoRecebimentoCore;
    contas: ContaReceberCore[];
  }) => Promise<ResultadoRecebimentoCore>;
};

const ZERO = BigInt("0");
const LIMITE_CENTAVOS = BigInt("99999999999999");

export function validarChaveIdempotencia(valor: unknown) {
  if (typeof valor !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{1,199}$/.test(valor)) {
    throw new Error("Chave idempotente invalida.");
  }
  return valor;
}

export function centavosDeDecimal(valor: unknown) {
  if (typeof valor !== "string") throw new Error("Valor monetario deve ser string decimal.");
  if (!/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.test(valor)) {
    throw new Error("Valor monetario decimal invalido.");
  }
  const [inteiro, frac = ""] = valor.split(".");
  const centavos = BigInt(inteiro) * BigInt("100") + BigInt((frac + "00").slice(0, 2));
  if (centavos <= ZERO) throw new Error("Valor monetario deve ser positivo.");
  if (centavos > LIMITE_CENTAVOS) throw new Error("Valor monetario fora da precisao numeric(14,2).");
  return centavos;
}

export function formatarCentavos(valor: bigint) {
  if (valor < ZERO) throw new Error("Valor monetario negativo.");
  const inteiro = valor / BigInt("100");
  const cents = (valor % BigInt("100")).toString().padStart(2, "0");
  return `${inteiro}.${cents}`;
}

export function calcularAlocacoes(
  valorCentavos: bigint,
  contas: ContaReceberCore[],
) {
  const alocacoes: { contaReceberId: number; valorAlocadoCentavos: bigint }[] = [];
  let restante = valorCentavos;

  for (const conta of contas) {
    if (restante === ZERO) break;
    if (!["aberto", "parcial"].includes(conta.status)) continue;
    const saldo = conta.valorCentavos - conta.recebidoCentavos;
    if (saldo < ZERO) throw new Error("Conta a receber possui saldo recebido invalido.");
    if (saldo === ZERO) continue;
    const alocado = restante < saldo ? restante : saldo;
    if (alocado <= ZERO) continue;
    alocacoes.push({ contaReceberId: conta.id, valorAlocadoCentavos: alocado });
    restante -= alocado;
  }

  if (restante !== ZERO) {
    throw new Error("Valor excede o saldo das contas a receber do pedido.");
  }
  if (alocacoes.reduce((soma, item) => soma + item.valorAlocadoCentavos, ZERO) !== valorCentavos) {
    throw new Error("Soma das alocacoes diverge do recebimento.");
  }
  return alocacoes;
}

export async function confirmarRecebimentoPedido(
  params: {
    empresaId: number;
    pedidoId: number;
    valor: unknown;
    formaPagamento: string;
    chaveIdempotencia: unknown;
    usuarioId: number;
    origem: string;
  },
  repositorio: RepositorioRecebimentoCore,
): Promise<ResultadoRecebimentoCore> {
  if (!Number.isInteger(params.empresaId) || params.empresaId <= 0) throw new Error("Empresa invalida.");
  if (!Number.isInteger(params.pedidoId) || params.pedidoId <= 0) throw new Error("Pedido invalido.");
  if (!Number.isInteger(params.usuarioId) || params.usuarioId <= 0) throw new Error("Usuario invalido.");
  if (!params.formaPagamento.trim()) throw new Error("Forma de pagamento invalida.");
  if (!params.origem.trim()) throw new Error("Origem invalida.");

  const chaveIdempotencia = validarChaveIdempotencia(params.chaveIdempotencia);
  const existente = await repositorio.buscarRecebimentoPorChave(params.empresaId, chaveIdempotencia);
  if (existente) {
    const mesmoConteudo =
      existente.recebimento.empresaId === params.empresaId
      && existente.recebimento.pedidoId === params.pedidoId
      && existente.recebimento.valorCentavos === centavosDeDecimal(params.valor)
      && existente.recebimento.formaPagamento === params.formaPagamento.trim()
      && existente.recebimento.usuarioId === params.usuarioId
      && existente.recebimento.origem === params.origem.trim();
    if (!mesmoConteudo) throw new Error("Conflito idempotente de recebimento.");
    return { ...existente, jaExistia: true };
  }

  const valorCentavos = centavosDeDecimal(params.valor);
  const bloqueado = await repositorio.lockPedidoEContas(params.pedidoId, params.empresaId);
  if (!bloqueado) throw new Error("Pedido nao encontrado.");
  if (bloqueado.pedido.status === "cancelado") throw new Error("Pedido cancelado nao pode receber pagamento.");

  const saldoPedidoCentavos = bloqueado.pedido.totalCentavos - bloqueado.pedido.totalPagoCentavos;
  if (bloqueado.pedido.totalPagoCentavos > bloqueado.pedido.totalCentavos) {
    throw new Error("Pedido possui recebido excedente ao total.");
  }
  if (valorCentavos > saldoPedidoCentavos) {
    throw new Error("Valor excede o saldo pendente do pedido.");
  }

  const contasEmpresaPedido = bloqueado.contas.filter((conta) =>
    conta.empresaId === params.empresaId
    && conta.pedidoId === params.pedidoId
  );
  if (contasEmpresaPedido.length === 0) {
    throw new Error("Pedido nao possui contas a receber compativeis.");
  }
  calcularAlocacoes(valorCentavos, contasEmpresaPedido);

  const confirmado = await repositorio.confirmarTransacional({
    empresaId: params.empresaId,
    pedidoId: params.pedidoId,
    valorCentavos,
    formaPagamento: params.formaPagamento.trim(),
    chaveIdempotencia,
    usuarioId: params.usuarioId,
    origem: params.origem.trim(),
    pedido: bloqueado.pedido,
    contas: contasEmpresaPedido,
  });
  return confirmado;
}
