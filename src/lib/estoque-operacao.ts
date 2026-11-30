export type ContextoEstoque = "fiscal" | "gerencial";
export type TipoEstoque = "materia_prima" | "produto_acabado";
export type StatusReserva = "ativa" | "baixada" | "cancelada";

export class ErroEstoque extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroEstoque";
    this.codigo = codigo;
  }
}

export type SessaoEstoque = {
  usuarioId: number;
  empresaId: number;
  permissoes: readonly string[];
};

export type TipoMovimentoEstoque =
  | "entrada"
  | "entrada_complementar"
  | "saida"
  | "ajuste"
  | "inventario"
  | "reserva"
  | "cancelamento_reserva"
  | "consumo_producao"
  | "entrada_produto_acabado";

export type SaldoEstoque = {
  id: number;
  empresaId: number;
  tipoEstoque: TipoEstoque;
  contexto: ContextoEstoque;
  materialId: number | null;
  itemId: number | null;
  saldo: string;
  saldoReservado: string;
  custoMedio: string;
  fonteClassificacao: "explicita";
};

export type ReservaEstoque = {
  id: number;
  empresaId: number;
  contexto: ContextoEstoque;
  materialId: number;
  quantidade: string;
  quantidadeRestante: string;
  status: StatusReserva;
  origemTipo: string;
  origemId: number;
  chave: string;
  payload: string;
  usuarioId: number;
};

export type MovimentoEstoque = {
  id: number;
  empresaId: number;
  tipoEstoque: TipoEstoque;
  contexto: ContextoEstoque;
  materialId: number | null;
  itemId: number | null;
  tipoMovimento: TipoMovimentoEstoque;
  quantidade: string;
  saldoAnterior: string;
  saldoApos: string;
  saldoReservadoAnterior: string;
  saldoReservadoApos: string;
  reservaId: number | null;
  autorizacaoId: number | null;
  ordemProducaoId: number | null;
  compraId: number | null;
  motivo: string | null;
  referencia: string | null;
  custoUnitario: string | null;
  custoMedioAnterior: string | null;
  custoMedioApos: string | null;
  chave: string;
  payload: string;
  fonteAutorizacao: "explicita" | "autorizacao_persistida";
  usuarioId: number;
};

export type IdentidadeSaldo = {
  empresaId: number;
  tipoEstoque: TipoEstoque;
  contexto: ContextoEstoque;
  materialId: number | null;
  itemId: number | null;
};

export interface RepositorioEstoqueOperacao {
  comTransacao<T>(acao: () => Promise<T>): Promise<T>;
  travarSaldo(identidade: IdentidadeSaldo): Promise<SaldoEstoque | null>;
  criarSaldo(saldo: Omit<SaldoEstoque, "id">): Promise<SaldoEstoque>;
  salvarSaldo(saldo: SaldoEstoque): Promise<void>;
  buscarReservaPorChave(empresaId: number, chave: string): Promise<ReservaEstoque | null>;
  travarReserva(empresaId: number, reservaId: number): Promise<ReservaEstoque | null>;
  criarReserva(reserva: Omit<ReservaEstoque, "id">): Promise<ReservaEstoque>;
  salvarReserva(reserva: ReservaEstoque): Promise<void>;
  buscarMovimentoPorChave(empresaId: number, chave: string): Promise<MovimentoEstoque | null>;
  criarMovimento(movimento: Omit<MovimentoEstoque, "id">): Promise<MovimentoEstoque>;
  existeEntradaProduto(empresaId: number, ordemProducaoId: number, itemId: number): Promise<boolean>;
  materialDaEmpresa(empresaId: number, materialId: number): Promise<boolean>;
  itemDaEmpresa(empresaId: number, itemId: number): Promise<boolean>;
  ordemDaEmpresa(empresaId: number, ordemProducaoId: number): Promise<boolean>;
  travarAutorizacao(autorizacaoId: number): Promise<AutorizacaoProdutoAcabado | null>;
  criarAutorizacao(autorizacao: Omit<AutorizacaoProdutoAcabado, "id">): Promise<AutorizacaoProdutoAcabado>;
  salvarAutorizacao(autorizacao: AutorizacaoProdutoAcabado): Promise<void>;
  listarReservasPorOrigem(empresaId: number, origemTipo: string, origemId: number): Promise<ReservaEstoque[]>;
}

export type AutorizacaoProdutoAcabado = {
  id: number;
  empresaId: number;
  ordemProducaoId: number;
  itemId: number;
  quantidade: string;
  contexto: ContextoEstoque;
  status: "ativa" | "consumida";
  usuarioId: number;
};

const LIMITE = BigInt("99999999999999");

export function decimalNaoNegativo(valor: unknown, campo: string) {
  if (typeof valor !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(valor)) {
    throw new ErroEstoque("DECIMAL_INVALIDO", `${campo} possui formato ou precisao invalida.`);
  }
  const [inteiro, frac = ""] = valor.split(".");
  const escalado = BigInt(inteiro) * BigInt(10000) + BigInt((frac + "0000").slice(0, 4));
  if (escalado < BigInt(0)) throw new ErroEstoque("DECIMAL_INVALIDO", `${campo} invalido.`);
  if (escalado > LIMITE) throw new ErroEstoque("DECIMAL_INVALIDO", `${campo} excede numeric(14,4).`);
  return escalado;
}

export function decimalEstoque(valor: unknown, campo: string) {
  const escalado = decimalNaoNegativo(valor, campo);
  if (escalado <= BigInt(0)) throw new ErroEstoque("DECIMAL_INVALIDO", `${campo} invalido.`);
  return escalado;
}

export function decimalCusto(valor: unknown, campo = "custo") {
  return decimalNaoNegativo(valor, campo);
}

export function formatarDecimalEstoque(valor: bigint) {
  const inteiro = valor / BigInt(10000);
  const frac = (valor % BigInt(10000)).toString().padStart(4, "0");
  return `${inteiro}.${frac}`;
}

/** Media ponderada em escala 4, sem usar materiais.saldo. Arredonda half-up no quarto decimal. */
export function custoMedioPonderado(saldoAtual: string, custoAtual: string, quantidade: string, custoUnitario: string) {
  const saldo = decimalNaoNegativo(saldoAtual, "saldo");
  const custo = decimalCusto(custoAtual, "custoMedio");
  const qtd = decimalEstoque(quantidade, "quantidade");
  const unitario = decimalCusto(custoUnitario, "custoUnitario");
  const denominador = saldo + qtd;
  const numerador = saldo * custo + qtd * unitario;
  const quociente = numerador / denominador;
  const resto = numerador % denominador;
  return formatarDecimalEstoque(resto * BigInt(2) >= denominador ? quociente + BigInt(1) : quociente);
}

export function payloadCanonico(campos: Record<string, string | number | null>) {
  return JSON.stringify(Object.keys(campos).sort().map((chave) => [chave, campos[chave]]));
}

export function dividirSaldoInicial(): never {
  throw new ErroEstoque("DIVISAO_AUTOMATICA_PROIBIDA", "Saldo inicial nao pode ser dividido entre fiscal e gerencial.");
}

export function presumirSaldoFiscal(): never {
  throw new ErroEstoque("PRESUNCAO_FISCAL_PROIBIDA", "Saldo sem classificacao explicita nao e fiscal.");
}

function exigirSessao(sessao: SessaoEstoque) {
  if (!Number.isInteger(sessao.usuarioId) || sessao.usuarioId <= 0) {
    throw new ErroEstoque("SESSAO_INVALIDA", "Usuario autenticado e obrigatorio.");
  }
  if (!Number.isInteger(sessao.empresaId) || sessao.empresaId <= 0) {
    throw new ErroEstoque("SESSAO_INVALIDA", "Empresa da sessao e obrigatoria.");
  }
  if (!sessao.permissoes.includes("estoque.movimentar")) {
    throw new ErroEstoque("PERMISSAO_NEGADA", "A operacao exige estoque.movimentar.");
  }
}

function exigirContexto(valor: unknown): ContextoEstoque {
  if (valor !== "fiscal" && valor !== "gerencial") {
    throw new ErroEstoque("CLASSIFICACAO_AUSENTE", "O contexto do saldo precisa ser informado de forma explicita.");
  }
  return valor;
}

function exigirId(valor: unknown, campo: string) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor <= 0) {
    throw new ErroEstoque("IDENTIDADE_INVALIDA", `${campo} invalido.`);
  }
  return valor;
}

function subtrair(atual: string, quantidade: string, codigo = "ESTOQUE_INSUFICIENTE") {
  const base = decimalEstoque(atual, "saldo");
  const parte = decimalEstoque(quantidade, "quantidade");
  if (parte > base) throw new ErroEstoque(codigo, "Quantidade acima do saldo disponivel para a operacao.");
  return formatarDecimalEstoque(base - parte);
}

function replayMovimento(existente: MovimentoEstoque, payload: string) {
  if (existente.payload !== payload) {
    throw new ErroEstoque("CONFLITO_IDEMPOTENTE", "A chave ja foi usada com outro payload.");
  }
  return existente;
}

function movimentoBase(extras: {
  compraId?: number | null;
  motivo?: string | null;
  referencia?: string | null;
  custoUnitario?: string | null;
  custoMedioAnterior?: string | null;
  custoMedioApos?: string | null;
} = {}) {
  return {
    compraId: extras.compraId ?? null,
    motivo: extras.motivo ?? null,
    referencia: extras.referencia ?? null,
    custoUnitario: extras.custoUnitario ?? null,
    custoMedioAnterior: extras.custoMedioAnterior ?? null,
    custoMedioApos: extras.custoMedioApos ?? null,
  };
}

function exigirChave(valor: string) {
  const chave = valor.trim();
  if (!chave) throw new ErroEstoque("IDENTIDADE_INVALIDA", "Chave de idempotencia obrigatoria.");
  return chave;
}

function exigirMotivo(valor: unknown) {
  if (typeof valor !== "string" || !valor.trim()) {
    throw new ErroEstoque("MOTIVO_OBRIGATORIO", "Motivo da operacao e obrigatorio.");
  }
  return valor.trim();
}

export async function registrarSaldoExplicito(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    tipoEstoque: TipoEstoque;
    contexto: unknown;
    materialId?: number | null;
    itemId?: number | null;
    quantidade: string;
    chaveIdempotencia: string;
    origemId: number;
    custoUnitario?: string;
    saldoLegado?: unknown;
    contextosDerivados?: unknown;
  },
) {
  exigirSessao(sessao);
  if (entrada.saldoLegado != null || entrada.contextosDerivados != null) {
    dividirSaldoInicial();
  }
  const contexto = exigirContexto(entrada.contexto);
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  const custoMedio = formatarDecimalEstoque(decimalCusto(entrada.custoUnitario ?? "0", "custoUnitario"));
  const materialId = entrada.tipoEstoque === "materia_prima" ? exigirId(entrada.materialId, "material") : null;
  const itemId = entrada.tipoEstoque === "produto_acabado" ? exigirId(entrada.itemId, "item") : null;
  if (entrada.tipoEstoque === "materia_prima" && entrada.itemId) {
    throw new ErroEstoque("IDENTIDADE_INVALIDA", "Materia-prima nao usa item.");
  }
  if (entrada.tipoEstoque === "produto_acabado" && entrada.materialId) {
    throw new ErroEstoque("IDENTIDADE_INVALIDA", "Produto acabado nao usa material.");
  }
  const origemId = exigirId(entrada.origemId, "origem");
  const chave = exigirChave(entrada.chaveIdempotencia);
  const payload = payloadCanonico({
    operacao: "saldo_inicial_explicito",
    tipoEstoque: entrada.tipoEstoque,
    contexto,
    materialId,
    itemId,
    quantidade,
    custoMedio,
    origemId,
  });

  return repositorio.comTransacao(async () => {
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) return { saldo: await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: entrada.tipoEstoque,
      contexto,
      materialId,
      itemId,
    }), movimento: replayMovimento(repetido, payload), repetido: true };

    if (materialId && !await repositorio.materialDaEmpresa(sessao.empresaId, materialId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Material nao pertence a empresa da sessao.");
    }
    if (itemId && !await repositorio.itemDaEmpresa(sessao.empresaId, itemId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Item nao pertence a empresa da sessao.");
    }
    const identidade = { empresaId: sessao.empresaId, tipoEstoque: entrada.tipoEstoque, contexto, materialId, itemId };
    if (await repositorio.travarSaldo(identidade)) {
      throw new ErroEstoque("SALDO_JA_CLASSIFICADO", "O saldo desse contexto ja foi classificado.");
    }
    const saldo = await repositorio.criarSaldo({
      ...identidade,
      saldo: quantidade,
      saldoReservado: "0.0000",
      custoMedio,
      fonteClassificacao: "explicita",
    });
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: entrada.tipoEstoque,
      contexto,
      materialId,
      itemId,
      tipoMovimento: "entrada",
      quantidade,
      saldoAnterior: "0.0000",
      saldoApos: quantidade,
      saldoReservadoAnterior: "0.0000",
      saldoReservadoApos: "0.0000",
      reservaId: null,
      autorizacaoId: null,
      ordemProducaoId: null,
      ...movimentoBase({
        custoUnitario: custoMedio,
        custoMedioAnterior: "0.0000",
        custoMedioApos: custoMedio,
      }),
      chave,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return { saldo, movimento, repetido: false };
  });
}

export async function reservarMateriaPrima(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    contexto: unknown;
    materialId: number;
    quantidade: string;
    origemTipo: string;
    origemId: number;
    chaveIdempotencia: string;
  },
) {
  exigirSessao(sessao);
  const contexto = exigirContexto(entrada.contexto);
  const materialId = exigirId(entrada.materialId, "material");
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  const origemId = exigirId(entrada.origemId, "origem");
  const origemTipo = entrada.origemTipo.trim();
  if (!origemTipo) throw new ErroEstoque("IDENTIDADE_INVALIDA", "Origem da reserva obrigatoria.");
  const chave = entrada.chaveIdempotencia.trim();
  const payload = payloadCanonico({
    operacao: "reserva",
    contexto,
    materialId,
    quantidade,
    origemTipo,
    origemId,
  });

  return repositorio.comTransacao(async () => {
    const existente = await repositorio.buscarReservaPorChave(sessao.empresaId, chave);
    if (existente) {
      if (existente.payload !== payload) throw new ErroEstoque("CONFLITO_IDEMPOTENTE", "A chave ja foi usada com outro payload.");
      return { reserva: existente, repetido: true };
    }
    if (!await repositorio.materialDaEmpresa(sessao.empresaId, materialId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Material nao pertence a empresa da sessao.");
    }
    const saldo = await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
    });
    if (!saldo) throw new ErroEstoque("SALDO_NAO_CLASSIFICADO", "Nao ha saldo explicito nesse contexto.");
    const fisico = decimalEstoque(saldo.saldo, "saldo");
    const reservado = saldo.saldoReservado === "0.0000" ? BigInt(0) : decimalEstoque(saldo.saldoReservado, "reservado");
    const pedido = decimalEstoque(quantidade, "quantidade");
    if (pedido > fisico - reservado) {
      throw new ErroEstoque("ESTOQUE_INSUFICIENTE", "Reserva acima do disponivel.");
    }
    const saldoReservado = formatarDecimalEstoque(reservado + pedido);
    await repositorio.salvarSaldo({ ...saldo, saldoReservado });
    const reserva = await repositorio.criarReserva({
      empresaId: sessao.empresaId,
      contexto,
      materialId,
      quantidade,
      quantidadeRestante: quantidade,
      status: "ativa",
      origemTipo,
      origemId,
      chave,
      payload,
      usuarioId: sessao.usuarioId,
    });
    await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
      tipoMovimento: "reserva",
      quantidade,
      saldoAnterior: saldo.saldo,
      saldoApos: saldo.saldo,
      saldoReservadoAnterior: saldo.saldoReservado,
      saldoReservadoApos: saldoReservado,
      reservaId: reserva.id,
      autorizacaoId: null,
      ordemProducaoId: origemTipo === "ordem_producao" ? origemId : null,
      ...movimentoBase({
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos: saldo.custoMedio,
      }),
      chave: `${chave}:movimento`,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return { reserva, repetido: false };
  });
}

export async function liberarReserva(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: { reservaId: number; chaveIdempotencia: string },
) {
  exigirSessao(sessao);
  const reservaId = exigirId(entrada.reservaId, "reserva");
  const chave = entrada.chaveIdempotencia.trim();
  return repositorio.comTransacao(async () => {
    const reserva = await repositorio.travarReserva(sessao.empresaId, reservaId);
    if (!reserva) throw new ErroEstoque("RESERVA_INVALIDA", "Reserva nao encontrada na empresa.");
    const payload = payloadCanonico({
      operacao: "cancelamento_reserva",
      reservaId,
      contexto: reserva.contexto,
      materialId: reserva.materialId,
    });
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) return { reserva, movimento: replayMovimento(repetido, payload), repetido: true };
    if (reserva.status !== "ativa") throw new ErroEstoque("RESERVA_INVALIDA", "Somente reserva ativa pode ser liberada.");
    const saldo = await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto: reserva.contexto,
      materialId: reserva.materialId,
      itemId: null,
    });
    if (!saldo) throw new ErroEstoque("SALDO_NAO_CLASSIFICADO", "Saldo da reserva nao encontrado.");
    const saldoReservado = subtrair(saldo.saldoReservado, reserva.quantidadeRestante);
    await repositorio.salvarSaldo({ ...saldo, saldoReservado });
    const liberada = { ...reserva, status: "cancelada" as const, quantidadeRestante: "0.0000" };
    await repositorio.salvarReserva(liberada);
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto: reserva.contexto,
      materialId: reserva.materialId,
      itemId: null,
      tipoMovimento: "cancelamento_reserva",
      quantidade: reserva.quantidadeRestante,
      saldoAnterior: saldo.saldo,
      saldoApos: saldo.saldo,
      saldoReservadoAnterior: saldo.saldoReservado,
      saldoReservadoApos: saldoReservado,
      reservaId,
      autorizacaoId: null,
      ordemProducaoId: null,
      ...movimentoBase({
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos: saldo.custoMedio,
      }),
      chave,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return { reserva: liberada, movimento, repetido: false };
  });
}

export async function consumirReserva(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: { reservaId: number; quantidade: string; chaveIdempotencia: string },
) {
  exigirSessao(sessao);
  const reservaId = exigirId(entrada.reservaId, "reserva");
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  const chave = entrada.chaveIdempotencia.trim();
  const payload = payloadCanonico({ operacao: "consumo_producao", reservaId, quantidade });

  return repositorio.comTransacao(async () => {
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) {
      const reserva = await repositorio.travarReserva(sessao.empresaId, reservaId);
      if (!reserva) throw new ErroEstoque("RESERVA_INVALIDA", "Reserva nao encontrada na empresa.");
      return { reserva, movimento: replayMovimento(repetido, payload), repetido: true };
    }
    const reserva = await repositorio.travarReserva(sessao.empresaId, reservaId);
    if (!reserva || reserva.status !== "ativa") {
      throw new ErroEstoque("RESERVA_INVALIDA", "Consumo exige reserva ativa da empresa.");
    }
    if (decimalEstoque(quantidade, "quantidade") > decimalEstoque(reserva.quantidadeRestante, "restante")) {
      throw new ErroEstoque("ESTOQUE_INSUFICIENTE", "Consumo acima do restante reservado.");
    }
    const saldo = await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto: reserva.contexto,
      materialId: reserva.materialId,
      itemId: null,
    });
    if (!saldo) throw new ErroEstoque("SALDO_NAO_CLASSIFICADO", "Saldo da reserva nao encontrado.");
    const saldoFisico = subtrair(saldo.saldo, quantidade);
    const saldoReservado = subtrair(saldo.saldoReservado, quantidade);
    await repositorio.salvarSaldo({ ...saldo, saldo: saldoFisico, saldoReservado });
    const restante = subtrair(reserva.quantidadeRestante, quantidade, "ESTOQUE_INSUFICIENTE");
    const consumida: ReservaEstoque = {
      ...reserva,
      quantidadeRestante: restante,
      status: restante === "0.0000" ? "baixada" : "ativa",
    };
    await repositorio.salvarReserva(consumida);
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto: reserva.contexto,
      materialId: reserva.materialId,
      itemId: null,
      tipoMovimento: "consumo_producao",
      quantidade,
      saldoAnterior: saldo.saldo,
      saldoApos: saldoFisico,
      saldoReservadoAnterior: saldo.saldoReservado,
      saldoReservadoApos: saldoReservado,
      reservaId,
      autorizacaoId: null,
      ordemProducaoId: reserva.origemTipo === "ordem_producao" ? reserva.origemId : null,
      ...movimentoBase({
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos: saldo.custoMedio,
      }),
      chave,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return { reserva: consumida, movimento, repetido: false };
  });
}

export async function registrarAutorizacaoProdutoAcabado(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    ordemProducaoId: number;
    itemId: number;
    quantidade: string;
    contexto: unknown;
  },
) {
  exigirSessao(sessao);
  const contexto = exigirContexto(entrada.contexto);
  const ordemProducaoId = exigirId(entrada.ordemProducaoId, "ordem");
  const itemId = exigirId(entrada.itemId, "item");
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  return repositorio.comTransacao(async () => {
    if (!await repositorio.ordemDaEmpresa(sessao.empresaId, ordemProducaoId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Ordem nao pertence a empresa da sessao.");
    }
    if (!await repositorio.itemDaEmpresa(sessao.empresaId, itemId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Item nao pertence a empresa da sessao.");
    }
    return repositorio.criarAutorizacao({
      empresaId: sessao.empresaId,
      ordemProducaoId,
      itemId,
      quantidade,
      contexto,
      status: "ativa",
      usuarioId: sessao.usuarioId,
    });
  });
}

export async function entrarProdutoAcabado(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    autorizacaoId: number;
    itemId: number;
    ordemProducaoId: number;
    quantidade: string;
    contexto: unknown;
    contextoConsumo: unknown;
    chaveIdempotencia: string;
    naturezaFiscal?: unknown;
    f12Ativo?: unknown;
  },
) {
  exigirSessao(sessao);
  if (entrada.naturezaFiscal != null || entrada.f12Ativo != null) {
    throw new ErroEstoque("FONTE_PROIBIDA", "Natureza fiscal e F12 nao autorizam a entrada de produto acabado.");
  }
  const contexto = exigirContexto(entrada.contexto);
  const contextoConsumo = exigirContexto(entrada.contextoConsumo);
  if (contexto !== contextoConsumo) {
    throw new ErroEstoque("CONTEXTO_DIVERGENTE", "A entrada precisa usar o mesmo contexto do consumo autorizado.");
  }
  const autorizacaoId = exigirId(entrada.autorizacaoId, "autorizacao");
  const itemId = exigirId(entrada.itemId, "item");
  const ordemProducaoId = exigirId(entrada.ordemProducaoId, "ordem");
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  const chave = entrada.chaveIdempotencia.trim();
  const payload = payloadCanonico({
    operacao: "entrada_produto_acabado",
    autorizacaoId,
    itemId,
    ordemProducaoId,
    quantidade,
    contexto,
  });

  return repositorio.comTransacao(async () => {
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) return { movimento: replayMovimento(repetido, payload), repetido: true };
    const autorizacao = await repositorio.travarAutorizacao(autorizacaoId);
    if (!autorizacao) throw new ErroEstoque("AUTORIZACAO_AUSENTE", "Autorizacao de entrada nao encontrada.");
    if (autorizacao.empresaId !== sessao.empresaId) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Autorizacao pertence a outra empresa.");
    }
    if (autorizacao.status !== "ativa") {
      throw new ErroEstoque("AUTORIZACAO_CONSUMIDA", "Autorizacao de entrada ja foi utilizada.");
    }
    if (autorizacao.ordemProducaoId !== ordemProducaoId || autorizacao.itemId !== itemId) {
      throw new ErroEstoque("AUTORIZACAO_INVALIDA", "Autorizacao nao corresponde a ordem e ao item.");
    }
    if (autorizacao.contexto !== contexto) {
      throw new ErroEstoque("CONTEXTO_DIVERGENTE", "Autorizacao nao corresponde ao contexto da entrada.");
    }
    if (autorizacao.quantidade !== quantidade) {
      throw new ErroEstoque("QUANTIDADE_NAO_AUTORIZADA", "Quantidade diferente da autorizacao persistida.");
    }
    if (!await repositorio.itemDaEmpresa(sessao.empresaId, itemId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Item nao pertence a empresa da sessao.");
    }
    if (await repositorio.existeEntradaProduto(sessao.empresaId, ordemProducaoId, itemId)) {
      throw new ErroEstoque("ENTRADA_DUPLICADA", "Esta producao ja deu entrada nesse produto.");
    }
    await repositorio.salvarAutorizacao({ ...autorizacao, status: "consumida" });
    const identidade = {
      empresaId: sessao.empresaId,
      tipoEstoque: "produto_acabado" as const,
      contexto,
      materialId: null,
      itemId,
    };
    const atual = await repositorio.travarSaldo(identidade);
    const anterior = atual?.saldo ?? "0.0000";
    const reservado = atual?.saldoReservado ?? "0.0000";
    const saldoApos = atual
      ? formatarDecimalEstoque(decimalEstoque(anterior, "saldo") + decimalEstoque(quantidade, "quantidade"))
      : quantidade;
    const custoAnterior = atual?.custoMedio ?? "0.0000";
    if (atual) await repositorio.salvarSaldo({ ...atual, saldo: saldoApos });
    else {
      await repositorio.criarSaldo({
        ...identidade,
        saldo: saldoApos,
        saldoReservado: "0.0000",
        custoMedio: "0.0000",
        fonteClassificacao: "explicita",
      });
    }
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "produto_acabado",
      contexto,
      materialId: null,
      itemId,
      tipoMovimento: "entrada_produto_acabado",
      quantidade,
      saldoAnterior: anterior === "0.0000" && !atual ? "0.0000" : anterior,
      saldoApos,
      saldoReservadoAnterior: reservado,
      saldoReservadoApos: reservado,
      reservaId: null,
      autorizacaoId,
      ordemProducaoId,
      ...movimentoBase({
        custoMedioAnterior: custoAnterior,
        custoMedioApos: custoAnterior,
      }),
      chave,
      payload,
      fonteAutorizacao: "autorizacao_persistida",
      usuarioId: sessao.usuarioId,
    });
    return { movimento, repetido: false };
  });
}

export async function entrarMateriaPrimaComplementar(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    contexto: unknown;
    materialId: number;
    quantidade: string;
    custoUnitario: string;
    chaveIdempotencia: string;
    motivo?: string | null;
    referencia?: string | null;
    compraId?: number | null;
  },
) {
  exigirSessao(sessao);
  const contexto = exigirContexto(entrada.contexto);
  const materialId = exigirId(entrada.materialId, "material");
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  const custoUnitario = formatarDecimalEstoque(decimalCusto(entrada.custoUnitario, "custoUnitario"));
  const chave = exigirChave(entrada.chaveIdempotencia);
  const compraId = entrada.compraId == null ? null : exigirId(entrada.compraId, "compra");
  const payload = payloadCanonico({
    operacao: "entrada_complementar",
    contexto,
    materialId,
    quantidade,
    custoUnitario,
    compraId,
    motivo: entrada.motivo?.trim() || null,
    referencia: entrada.referencia?.trim() || null,
  });

  return repositorio.comTransacao(async () => {
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) {
      const saldo = await repositorio.travarSaldo({
        empresaId: sessao.empresaId,
        tipoEstoque: "materia_prima",
        contexto,
        materialId,
        itemId: null,
      });
      return { saldo, movimento: replayMovimento(repetido, payload), repetido: true };
    }
    if (!await repositorio.materialDaEmpresa(sessao.empresaId, materialId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Material nao pertence a empresa da sessao.");
    }
    const saldo = await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
    });
    if (!saldo) throw new ErroEstoque("SALDO_NAO_CLASSIFICADO", "Nao ha saldo explicito nesse contexto.");
    const saldoApos = formatarDecimalEstoque(decimalNaoNegativo(saldo.saldo, "saldo") + decimalEstoque(quantidade, "quantidade"));
    const custoMedioApos = custoMedioPonderado(saldo.saldo, saldo.custoMedio, quantidade, custoUnitario);
    await repositorio.salvarSaldo({ ...saldo, saldo: saldoApos, custoMedio: custoMedioApos });
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
      tipoMovimento: "entrada_complementar",
      quantidade,
      saldoAnterior: saldo.saldo,
      saldoApos,
      saldoReservadoAnterior: saldo.saldoReservado,
      saldoReservadoApos: saldo.saldoReservado,
      reservaId: null,
      autorizacaoId: null,
      ordemProducaoId: null,
      ...movimentoBase({
        compraId,
        motivo: entrada.motivo?.trim() || null,
        referencia: entrada.referencia?.trim() || null,
        custoUnitario,
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos,
      }),
      chave,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return { saldo: { ...saldo, saldo: saldoApos, custoMedio: custoMedioApos }, movimento, repetido: false };
  });
}

export async function sairMateriaPrima(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    contexto: unknown;
    materialId: number;
    quantidade: string;
    chaveIdempotencia: string;
    motivo: string;
    referencia?: string | null;
  },
) {
  exigirSessao(sessao);
  const contexto = exigirContexto(entrada.contexto);
  const materialId = exigirId(entrada.materialId, "material");
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  const motivo = exigirMotivo(entrada.motivo);
  const chave = exigirChave(entrada.chaveIdempotencia);
  const payload = payloadCanonico({
    operacao: "saida",
    contexto,
    materialId,
    quantidade,
    motivo,
    referencia: entrada.referencia?.trim() || null,
  });

  return repositorio.comTransacao(async () => {
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) {
      const saldo = await repositorio.travarSaldo({
        empresaId: sessao.empresaId,
        tipoEstoque: "materia_prima",
        contexto,
        materialId,
        itemId: null,
      });
      return { saldo, movimento: replayMovimento(repetido, payload), repetido: true };
    }
    if (!await repositorio.materialDaEmpresa(sessao.empresaId, materialId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Material nao pertence a empresa da sessao.");
    }
    const saldo = await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
    });
    if (!saldo) throw new ErroEstoque("SALDO_NAO_CLASSIFICADO", "Nao ha saldo explicito nesse contexto.");
    const disponivel = decimalNaoNegativo(saldo.saldo, "saldo") - decimalNaoNegativo(saldo.saldoReservado, "reservado");
    if (decimalEstoque(quantidade, "quantidade") > disponivel) {
      throw new ErroEstoque("ESTOQUE_INSUFICIENTE", "Saida acima do disponivel no contexto.");
    }
    const saldoApos = subtrair(saldo.saldo, quantidade);
    await repositorio.salvarSaldo({ ...saldo, saldo: saldoApos });
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
      tipoMovimento: "saida",
      quantidade,
      saldoAnterior: saldo.saldo,
      saldoApos,
      saldoReservadoAnterior: saldo.saldoReservado,
      saldoReservadoApos: saldo.saldoReservado,
      reservaId: null,
      autorizacaoId: null,
      ordemProducaoId: null,
      ...movimentoBase({
        motivo,
        referencia: entrada.referencia?.trim() || null,
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos: saldo.custoMedio,
      }),
      chave,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return { saldo: { ...saldo, saldo: saldoApos }, movimento, repetido: false };
  });
}

export async function ajustarMateriaPrima(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    contexto: unknown;
    materialId: number;
    quantidade: string;
    sinal: "positivo" | "negativo";
    chaveIdempotencia: string;
    motivo: string;
    custoUnitario?: string;
    referencia?: string | null;
  },
) {
  exigirSessao(sessao);
  if (!sessao.permissoes.includes("estoque.ajustar")) {
    throw new ErroEstoque("PERMISSAO_NEGADA", "A operacao exige estoque.ajustar.");
  }
  if (entrada.sinal !== "positivo" && entrada.sinal !== "negativo") {
    throw new ErroEstoque("IDENTIDADE_INVALIDA", "Sinal do ajuste invalido.");
  }
  const contexto = exigirContexto(entrada.contexto);
  const materialId = exigirId(entrada.materialId, "material");
  const quantidade = formatarDecimalEstoque(decimalEstoque(entrada.quantidade, "quantidade"));
  const motivo = exigirMotivo(entrada.motivo);
  const chave = exigirChave(entrada.chaveIdempotencia);
  const custoInformado = entrada.custoUnitario == null
    ? null
    : formatarDecimalEstoque(decimalCusto(entrada.custoUnitario, "custoUnitario"));
  const payload = payloadCanonico({
    operacao: "ajuste",
    contexto,
    materialId,
    quantidade,
    sinal: entrada.sinal,
    motivo,
    custoUnitario: custoInformado,
    referencia: entrada.referencia?.trim() || null,
  });

  return repositorio.comTransacao(async () => {
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) {
      const saldo = await repositorio.travarSaldo({
        empresaId: sessao.empresaId,
        tipoEstoque: "materia_prima",
        contexto,
        materialId,
        itemId: null,
      });
      return { saldo, movimento: replayMovimento(repetido, payload), repetido: true };
    }
    if (!await repositorio.materialDaEmpresa(sessao.empresaId, materialId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Material nao pertence a empresa da sessao.");
    }
    const saldo = await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
    });
    if (!saldo) throw new ErroEstoque("SALDO_NAO_CLASSIFICADO", "Nao ha saldo explicito nesse contexto.");

    let saldoApos = saldo.saldo;
    let custoMedioApos = saldo.custoMedio;
    let custoUnitario: string | null = null;
    if (entrada.sinal === "positivo") {
      saldoApos = formatarDecimalEstoque(decimalNaoNegativo(saldo.saldo, "saldo") + decimalEstoque(quantidade, "quantidade"));
      if (custoInformado != null) {
        custoUnitario = custoInformado;
        custoMedioApos = custoMedioPonderado(saldo.saldo, saldo.custoMedio, quantidade, custoInformado);
      }
    } else {
      const disponivel = decimalNaoNegativo(saldo.saldo, "saldo") - decimalNaoNegativo(saldo.saldoReservado, "reservado");
      if (decimalEstoque(quantidade, "quantidade") > disponivel) {
        throw new ErroEstoque("ESTOQUE_INSUFICIENTE", "Ajuste negativo acima do disponivel no contexto.");
      }
      saldoApos = subtrair(saldo.saldo, quantidade);
    }
    await repositorio.salvarSaldo({ ...saldo, saldo: saldoApos, custoMedio: custoMedioApos });
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
      tipoMovimento: "ajuste",
      quantidade,
      saldoAnterior: saldo.saldo,
      saldoApos,
      saldoReservadoAnterior: saldo.saldoReservado,
      saldoReservadoApos: saldo.saldoReservado,
      reservaId: null,
      autorizacaoId: null,
      ordemProducaoId: null,
      ...movimentoBase({
        motivo,
        referencia: entrada.referencia?.trim() || null,
        custoUnitario,
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos,
      }),
      chave,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return { saldo: { ...saldo, saldo: saldoApos, custoMedio: custoMedioApos }, movimento, repetido: false };
  });
}

export async function inventariarMateriaPrima(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    contexto: unknown;
    materialId: number;
    contagem: string;
    chaveIdempotencia: string;
    motivo: string;
    custoUnitario?: string;
    referencia?: string | null;
  },
) {
  exigirSessao(sessao);
  if (!sessao.permissoes.includes("estoque.ajustar")) {
    throw new ErroEstoque("PERMISSAO_NEGADA", "A operacao exige estoque.ajustar.");
  }
  const contexto = exigirContexto(entrada.contexto);
  const materialId = exigirId(entrada.materialId, "material");
  const contagem = formatarDecimalEstoque(decimalNaoNegativo(entrada.contagem, "contagem"));
  const motivo = exigirMotivo(entrada.motivo);
  const chave = exigirChave(entrada.chaveIdempotencia);
  const custoInformado = entrada.custoUnitario == null
    ? null
    : formatarDecimalEstoque(decimalCusto(entrada.custoUnitario, "custoUnitario"));
  const payload = payloadCanonico({
    operacao: "inventario",
    contexto,
    materialId,
    contagem,
    motivo,
    custoUnitario: custoInformado,
    referencia: entrada.referencia?.trim() || null,
  });

  return repositorio.comTransacao(async () => {
    const repetido = await repositorio.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (repetido) {
      const saldo = await repositorio.travarSaldo({
        empresaId: sessao.empresaId,
        tipoEstoque: "materia_prima",
        contexto,
        materialId,
        itemId: null,
      });
      return { saldo, movimento: replayMovimento(repetido, payload), repetido: true };
    }
    if (!await repositorio.materialDaEmpresa(sessao.empresaId, materialId)) {
      throw new ErroEstoque("EMPRESA_INVALIDA", "Material nao pertence a empresa da sessao.");
    }
    const saldo = await repositorio.travarSaldo({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
    });
    if (!saldo) throw new ErroEstoque("SALDO_NAO_CLASSIFICADO", "Nao ha saldo explicito nesse contexto.");
    const fisico = decimalNaoNegativo(saldo.saldo, "saldo");
    const contado = decimalNaoNegativo(contagem, "contagem");
    const reservado = decimalNaoNegativo(saldo.saldoReservado, "reservado");
    if (contado < reservado) {
      throw new ErroEstoque("INVENTARIO_ABAIXO_RESERVADO", "A contagem nao pode ficar abaixo do reservado.");
    }
    const diferenca = contado - fisico;
    let custoMedioApos = saldo.custoMedio;
    let custoUnitario: string | null = null;
    if (diferenca > BigInt(0) && custoInformado != null) {
      custoUnitario = custoInformado;
      custoMedioApos = custoMedioPonderado(saldo.saldo, saldo.custoMedio, formatarDecimalEstoque(diferenca), custoInformado);
    }
    const quantidade = formatarDecimalEstoque(diferenca < BigInt(0) ? -diferenca : diferenca === BigInt(0) ? contado : diferenca);
    if (diferenca === BigInt(0) && contado === BigInt(0)) {
      throw new ErroEstoque("INVENTARIO_INVALIDO", "Inventario sem saldo e sem contagem nao gera movimento.");
    }
    await repositorio.salvarSaldo({ ...saldo, saldo: contagem, custoMedio: custoMedioApos });
    const movimento = await repositorio.criarMovimento({
      empresaId: sessao.empresaId,
      tipoEstoque: "materia_prima",
      contexto,
      materialId,
      itemId: null,
      tipoMovimento: "inventario",
      quantidade,
      saldoAnterior: saldo.saldo,
      saldoApos: contagem,
      saldoReservadoAnterior: saldo.saldoReservado,
      saldoReservadoApos: saldo.saldoReservado,
      reservaId: null,
      autorizacaoId: null,
      ordemProducaoId: null,
      ...movimentoBase({
        motivo,
        referencia: entrada.referencia?.trim() || null,
        custoUnitario,
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos,
      }),
      chave,
      payload,
      fonteAutorizacao: "explicita",
      usuarioId: sessao.usuarioId,
    });
    return {
      saldo: { ...saldo, saldo: contagem, custoMedio: custoMedioApos },
      movimento,
      diferenca: formatarDecimalEstoque(diferenca < BigInt(0) ? -diferenca : diferenca),
      sinal: diferenca === BigInt(0) ? "neutro" : diferenca > BigInt(0) ? "positivo" : "negativo",
      repetido: false,
    };
  });
}
