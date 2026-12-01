import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

type TipoEstoque = "materia_prima" | "produto_acabado";
type Contexto = "fiscal" | "gerencial";
type TipoMovimento =
  | "entrada"
  | "saida"
  | "ajuste"
  | "perda"
  | "reserva"
  | "cancelamento_reserva"
  | "consumo_producao"
  | "entrada_produto_acabado"
  | "retorno";

type IdentidadeEstoque = {
  tipoEstoque: TipoEstoque;
  contexto: Contexto;
  itemId?: number;
  materialId?: number;
};

type Payload = IdentidadeEstoque & {
  tipo: TipoMovimento;
  quantidade: string;
  reservaId?: number;
  origemTipo?: string;
  origemId?: number;
};

type Reserva = Payload & {
  id: number;
  empresaId: number;
  chave: string;
  quantidadeRestante: string;
  status: "ativa" | "baixada" | "cancelada";
};

type Movimento = Payload & {
  empresaId: number;
  chaveOperacao: string;
  reservaId?: number;
  saldoFisicoAnterior: string;
  saldoFisicoApos: string;
  saldoReservadoAnterior: string;
  saldoReservadoApos: string;
};

const tiposMovimento = new Set<TipoMovimento>([
  "entrada",
  "saida",
  "ajuste",
  "perda",
  "reserva",
  "cancelamento_reserva",
  "consumo_producao",
  "entrada_produto_acabado",
  "retorno",
]);

function validarInteiroPositivo(valor: number, campo: string) {
  if (!Number.isFinite(valor) || !Number.isInteger(valor) || valor <= 0) {
    throw new Error(`${campo} invalido.`);
  }
  return valor;
}

const LIMITE_NUMERIC_14_4 = BigInt("99999999999999");

function decimalEscalado(valor: string) {
  if (typeof valor !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(valor)) {
    throw new Error("Valor decimal invalido.");
  }
  const [inteiroTexto, fracTexto = ""] = valor.split(".");
  const fracPadded = (fracTexto + "0000").slice(0, 4);
  const escalado = BigInt(inteiroTexto) * BigInt("10000") + BigInt(fracPadded);
  if (escalado > LIMITE_NUMERIC_14_4) throw new Error("Valor fora da precisao numeric(14,4).");
  return escalado;
}

function formatarEscalado(valor: bigint) {
  if (valor < BigInt("0")) throw new Error("Valor decimal negativo invalido.");
  const inteiro = valor / BigInt("10000");
  const frac = (valor % BigInt("10000")).toString().padStart(4, "0");
  return `${inteiro}.${frac}`;
}

function validarNumeric14_4(valor: unknown, campo: string) {
  if (typeof valor !== "string") throw new Error(`${campo} deve ser string decimal.`);
  let escalado: bigint;
  try {
    escalado = decimalEscalado(valor);
  } catch (error) {
    if (error instanceof Error && error.message.includes("fora da precisao")) throw error;
    throw new Error(`${campo} possui formato ou precisao invalida.`);
  }
  if (escalado <= BigInt("0")) throw new Error(`${campo} invalido.`);
  return formatarEscalado(escalado);
}

function validarSaldo(valor: unknown, campo: string) {
  if (typeof valor !== "string") throw new Error(`${campo} deve ser string decimal.`);
  let escalado: bigint;
  try {
    escalado = decimalEscalado(valor);
  } catch (error) {
    if (error instanceof Error && error.message.includes("fora da precisao")) throw error;
    throw new Error(`${campo} possui formato ou precisao invalida.`);
  }
  return formatarEscalado(escalado);
}

function validarContexto(contexto: string): asserts contexto is Contexto {
  if (contexto !== "fiscal" && contexto !== "gerencial") throw new Error("Contexto invalido.");
}

function validarTipoMovimento(tipo: string): asserts tipo is TipoMovimento {
  if (!tiposMovimento.has(tipo as TipoMovimento)) throw new Error("Tipo de movimento invalido.");
}

function validarIdentidade(value: IdentidadeEstoque) {
  validarContexto(value.contexto);
  if (value.tipoEstoque === "materia_prima") {
    if (value.materialId === undefined) throw new Error("Identidade de materia-prima invalida.");
    validarInteiroPositivo(value.materialId, "materialId");
    if (value.itemId !== undefined) throw new Error("Identidade de materia-prima invalida.");
  } else if (value.tipoEstoque === "produto_acabado") {
    if (value.itemId === undefined) throw new Error("Identidade de produto acabado invalida.");
    validarInteiroPositivo(value.itemId, "itemId");
    if (value.materialId !== undefined) throw new Error("Identidade de produto acabado invalida.");
  } else {
    throw new Error("Tipo de estoque invalido.");
  }
}

function mesmoIdentificador(a: IdentidadeEstoque, b: IdentidadeEstoque) {
  return a.tipoEstoque === b.tipoEstoque
    && a.contexto === b.contexto
    && a.itemId === b.itemId
    && a.materialId === b.materialId;
}

function validarQuatroSaldos(
  fisicoAnterior: string,
  fisicoApos: string,
  reservadoAnterior: string,
  reservadoApos: string,
) {
  validarSaldo(fisicoAnterior, "Saldo fisico anterior");
  validarSaldo(fisicoApos, "Saldo fisico apos");
  validarSaldo(reservadoAnterior, "Saldo reservado anterior");
  validarSaldo(reservadoApos, "Saldo reservado apos");
  if (decimalEscalado(reservadoAnterior) > decimalEscalado(fisicoAnterior)) throw new Error("Reserva anterior excede saldo fisico anterior.");
  if (decimalEscalado(reservadoApos) > decimalEscalado(fisicoApos)) throw new Error("Reserva apos excede saldo fisico apos.");
}

function canonical(payload: Payload) {
  return JSON.stringify({
    tipo: payload.tipo,
    tipoEstoque: payload.tipoEstoque,
    contexto: payload.contexto,
    itemId: payload.itemId ?? null,
    materialId: payload.materialId ?? null,
    quantidade: decimalEscalado(payload.quantidade).toString(),
    reservaId: payload.reservaId ?? null,
    origemTipo: payload.origemTipo ?? null,
    origemId: payload.origemId ?? null,
  });
}

class ModeloEstoqueContrato {
  private saldos = new Map<string, { fisico: string; reservado: string }>();
  private reservas = new Map<string, Reserva>();
  private movimentos = new Map<string, Movimento>();
  private chavesIdempotenciaReserva = new Map<string, string>();

  private chaveSaldo(empresaId: number, identidade: IdentidadeEstoque) {
    validarInteiroPositivo(empresaId, "empresaId");
    validarIdentidade(identidade);
    const id = identidade.tipoEstoque === "materia_prima"
      ? `material:${identidade.materialId}`
      : `item:${identidade.itemId}`;
    return `${empresaId}:${identidade.tipoEstoque}:${identidade.contexto}:${id}`;
  }

  configurar(empresaId: number, identidade: IdentidadeEstoque, fisico: string, reservado = "0.0000") {
    validarSaldo(fisico, "Saldo fisico");
    validarSaldo(reservado, "Saldo reservado");
    if (decimalEscalado(reservado) > decimalEscalado(fisico)) throw new Error("Saldo reservado invalido.");
    this.saldos.set(this.chaveSaldo(empresaId, identidade), { fisico, reservado });
  }

  obter(empresaId: number, identidade: IdentidadeEstoque) {
    return this.saldos.get(this.chaveSaldo(empresaId, identidade)) ?? { fisico: "0.0000", reservado: "0.0000" };
  }

  obterReserva(empresaId: number, chave: string) {
    return this.reservas.get(`${empresaId}:${chave}`);
  }

  obterMovimento(empresaId: number, chave: string) {
    return this.movimentos.get(`${empresaId}:${chave}`);
  }

  obterChaveIdempotenciaReserva(empresaId: number, chave: string) {
    return this.chavesIdempotenciaReserva.get(`${empresaId}:${chave}`);
  }

  contarReservas() {
    return this.reservas.size;
  }

  contarMovimentos() {
    return this.movimentos.size;
  }

  contarChavesIdempotenciaReserva() {
    return this.chavesIdempotenciaReserva.size;
  }

  criarReserva(empresaId: number, chave: string, payload: Payload, falharAposMutacao = false): Reserva {
    validarTipoMovimento(payload.tipo);
    if (payload.tipo !== "reserva") throw new Error("Operacao nao e reserva.");
    if (!chave) throw new Error("Chave idempotente da reserva invalida.");
    validarIdentidade(payload);
    const quantidade = validarNumeric14_4(payload.quantidade, "Quantidade");
    const chaveCompleta = `${empresaId}:${chave}`;

    const existente = this.reservas.get(chaveCompleta);
    if (existente) {
      if (canonical(existente) !== canonical({ ...payload, quantidade })) {
        throw new Error("Conflito idempotente.");
      }
      return existente;
    }

    const atual = this.obter(empresaId, payload);
    const fisicoEscalado = decimalEscalado(atual.fisico);
    const reservadoEscalado = decimalEscalado(atual.reservado);
    const quantidadeEscalado = decimalEscalado(quantidade);
    if (quantidadeEscalado > fisicoEscalado - reservadoEscalado) throw new Error("Estoque insuficiente.");

    const reserva: Reserva = {
      ...payload,
      quantidade,
      id: this.reservas.size + 1,
      empresaId,
      chave,
      quantidadeRestante: quantidade,
      status: "ativa",
    };
    const movimento: Movimento = {
      ...payload,
      quantidade,
      empresaId,
      chaveOperacao: chave,
      reservaId: reserva.id,
      saldoFisicoAnterior: atual.fisico,
      saldoFisicoApos: atual.fisico,
      saldoReservadoAnterior: atual.reservado,
      saldoReservadoApos: formatarEscalado(reservadoEscalado + quantidadeEscalado),
    };

    const saldosAntes = new Map(this.saldos);
    const reservasAntes = new Map(
      [...this.reservas].map(([key, value]) => [key, { ...value }]),
    );
    const movimentosAntes = new Map(
      [...this.movimentos].map(([key, value]) => [key, { ...value }]),
    );
    const chavesAntes = new Map(this.chavesIdempotenciaReserva);

    try {
      this.reservas.set(chaveCompleta, reserva);
      this.saldos.set(this.chaveSaldo(empresaId, payload), {
        fisico: atual.fisico,
        reservado: formatarEscalado(reservadoEscalado + quantidadeEscalado),
      });
      this.movimentos.set(chaveCompleta, movimento);
      this.chavesIdempotenciaReserva.set(chaveCompleta, canonical(payload));

      if (falharAposMutacao) {
        throw new Error("Falha intermediaria apos persistencia integral parcial.");
      }

      return reserva;
    } catch (error) {
      this.saldos = new Map(saldosAntes);
      this.reservas = new Map(reservasAntes);
      this.movimentos = new Map(movimentosAntes);
      this.chavesIdempotenciaReserva = new Map(chavesAntes);
      throw error;
    }
  }

  executar(empresaId: number, chaveOperacao: string, payload: Payload): Movimento {
    validarTipoMovimento(payload.tipo);
    if (!chaveOperacao) throw new Error("Chave idempotente invalida.");
    validarIdentidade(payload);
    const quantidade = validarNumeric14_4(payload.quantidade, "Quantidade");
    const chaveCompleta = `${empresaId}:${chaveOperacao}`;

    const existente = this.movimentos.get(chaveCompleta);
    if (existente) {
      if (canonical(existente) !== canonical({ ...payload, quantidade })) {
        throw new Error("Conflito idempotente.");
      }
      return existente;
    }

    const atual = this.obter(empresaId, payload);
    let fisicoEscalado = decimalEscalado(atual.fisico);
    let reservadoEscalado = decimalEscalado(atual.reservado);
    const quantidadeEscalado = decimalEscalado(quantidade);

    if (payload.tipo === "reserva") {
      throw new Error("Operacao reserva deve ser criada via criarReserva.");
    }

    if (payload.tipo === "cancelamento_reserva" || payload.tipo === "consumo_producao") {
      if (payload.reservaId === undefined) throw new Error("Reserva obrigatoria.");
      const reserva = [...this.reservas.values()].find((r) =>
        r.empresaId === empresaId && r.id === payload.reservaId
      );
      if (!reserva) throw new Error("Reserva inexistente.");
      if (reserva.status !== "ativa") throw new Error("Reserva nao ativa.");
      if (!mesmoIdentificador(reserva, payload)) {
        throw new Error("Reserva incompativel com contexto ou item/material.");
      }
      if (quantidadeEscalado > decimalEscalado(reserva.quantidadeRestante)) throw new Error("Quantidade excede reserva.");

      reservadoEscalado -= quantidadeEscalado;
      if (payload.tipo === "consumo_producao") fisicoEscalado -= quantidadeEscalado;
      const restanteEscalado = decimalEscalado(reserva.quantidadeRestante) - quantidadeEscalado;
      reserva.quantidadeRestante = formatarEscalado(restanteEscalado);
      reserva.status = restanteEscalado === BigInt("0")
        ? (payload.tipo === "consumo_producao" ? "baixada" : "cancelada")
        : "ativa";
    } else if (payload.tipo === "entrada" || payload.tipo === "entrada_produto_acabado" || payload.tipo === "retorno" || payload.tipo === "ajuste") {
      fisicoEscalado += quantidadeEscalado;
    } else if (payload.tipo === "saida" || payload.tipo === "perda") {
      fisicoEscalado -= quantidadeEscalado;
    }

    let fisico = formatarEscalado(fisicoEscalado);
    let reservado = formatarEscalado(reservadoEscalado);
    validarQuatroSaldos(atual.fisico, fisico, atual.reservado, reservado);
    const movimento: Movimento = {
      ...payload,
      quantidade,
      empresaId,
      chaveOperacao,
      saldoFisicoAnterior: atual.fisico,
      saldoFisicoApos: fisico,
      saldoReservadoAnterior: atual.reservado,
      saldoReservadoApos: reservado,
    };
    this.saldos.set(this.chaveSaldo(empresaId, payload), { fisico, reservado });
    this.movimentos.set(chaveCompleta, movimento);
    return movimento;
  }
}

test("numeric(14,4) aceita ate quatro casas e rejeita excesso sem arredondamento", () => {
  assert.equal(validarNumeric14_4("12.1234", "Quantidade"), "12.1234");
  assert.equal(validarNumeric14_4("9999999999.9999", "Quantidade"), "9999999999.9999");
  for (const valor of ["0", "-1", "12.12345", "12.1234000005", "10000000000", "12.", "1e2", " 12.1234", "", "NaN", "Infinity"]) {
    assert.throws(() => validarNumeric14_4(valor, "Quantidade"));
  }
  assert.throws(() => validarNumeric14_4(12.1234, "Quantidade"), /deve ser string decimal/);
});

test("identificadores exigem inteiro positivo, finito e nao vazio", () => {
  for (const valor of [0, -1, 1.5, NaN, Infinity, -Infinity]) {
    assert.throws(() => validarInteiroPositivo(valor, "itemId"), /itemId invalido/);
  }
  assert.equal(validarInteiroPositivo(12, "itemId"), 12);
});

test("tipo de movimento e validado em runtime", () => {
  validarTipoMovimento("entrada");
  for (const tipo of ["transferencia_fiscal_gerencial", "compensacao_fiscal", "desconhecido"]) {
    assert.throws(() => validarTipoMovimento(tipo), /Tipo de movimento invalido/);
  }
});

test("reserva repetida identica retorna a reserva original", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "100.0000");
  const payload: Payload = { ...identidade, tipo: "reserva", quantidade: "20.0000", origemTipo: "pedido", origemId: 700 };
  const original = modelo.criarReserva(1, "reserva-1", payload);
  const repetida = modelo.criarReserva(1, "reserva-1", payload);
  assert.strictEqual(repetida, original);
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "100.0000", reservado: "20.0000" });
});

test("reserva com a mesma chave e payload divergente rejeita conflito", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "100.0000");
  modelo.criarReserva(1, "reserva-1", { ...identidade, tipo: "reserva", quantidade: "20.0000", origemTipo: "pedido", origemId: 700 });
  assert.throws(
    () => modelo.criarReserva(1, "reserva-1", { ...identidade, contexto: "gerencial", tipo: "reserva", quantidade: "20.0000", origemTipo: "pedido", origemId: 700 }),
    /Conflito idempotente/,
  );
  assert.throws(
    () => modelo.criarReserva(1, "reserva-1", { ...identidade, tipo: "reserva", quantidade: "21.0000", origemTipo: "pedido", origemId: 700 }),
    /Conflito idempotente/,
  );
});

test("origem diferente na mesma chave e payload nao e tratada como idempotente", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "100.0000");
  modelo.criarReserva(1, "reserva-origem", { ...identidade, tipo: "reserva", quantidade: "20.0000", origemTipo: "pedido", origemId: 700 });
  assert.throws(
    () => modelo.criarReserva(1, "reserva-origem", { ...identidade, tipo: "reserva", quantidade: "20.0000", origemTipo: "pedido", origemId: 701 }),
    /Conflito idempotente/,
  );
  assert.throws(
    () => modelo.criarReserva(1, "reserva-origem", { ...identidade, tipo: "reserva", quantidade: "20.0000", origemTipo: "ordem_producao", origemId: 700 }),
    /Conflito idempotente/,
  );
});

test("reserva cria reserva, saldo reservado e movimento atomicos sem baixa fisica", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "100.0000");
  const reserva = modelo.criarReserva(1, "reserva-movimento", {
    ...identidade,
    tipo: "reserva",
    quantidade: "20.0000",
    origemTipo: "pedido",
    origemId: 700,
  });
  const movimento = modelo.obterMovimento(1, "reserva-movimento");
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "100.0000", reservado: "20.0000" });
  assert.equal(movimento?.tipo, "reserva");
  assert.equal(movimento?.reservaId, reserva.id);
  assert.equal(movimento?.saldoFisicoAnterior, "100.0000");
  assert.equal(movimento?.saldoFisicoApos, "100.0000");
  assert.equal(movimento?.saldoReservadoAnterior, "0.0000");
  assert.equal(movimento?.saldoReservadoApos, "20.0000");
  assert.strictEqual(modelo.criarReserva(1, "reserva-movimento", reserva), reserva);
  assert.equal(modelo.obterMovimento(1, "reserva-movimento"), movimento);
});

test("mesma chave de reserva em empresa diferente cria reserva independente", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "produto_acabado" as const, contexto: "gerencial" as const, itemId: 210 };
  modelo.configurar(1, identidade, "50.0000");
  modelo.configurar(2, identidade, "50.0000");
  const r1 = modelo.criarReserva(1, "reserva-empresa", { ...identidade, tipo: "reserva", quantidade: "5.0000" });
  const r2 = modelo.criarReserva(2, "reserva-empresa", { ...identidade, tipo: "reserva", quantidade: "5.0000" });
  assert.notEqual(r1, r2);
  assert.equal(r1.empresaId, 1);
  assert.equal(r2.empresaId, 2);
});

test("reserva insuficiente faz rollback completo", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "10.0000", "8.0000");
  assert.throws(
    () => modelo.criarReserva(1, "reserva-falha", { ...identidade, tipo: "reserva", quantidade: "3.0000", origemTipo: "pedido", origemId: 700 }),
    /Estoque insuficiente/,
  );
  assert.equal(modelo.obterReserva(1, "reserva-falha"), undefined);
  assert.equal(modelo.obterMovimento(1, "reserva-falha"), undefined);
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "10.0000", reservado: "8.0000" });
});

test("falha intermediaria reverte reserva, saldo, movimento e chave idempotente", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "100.0000", "5.0000");
  const payload: Payload = {
    ...identidade,
    tipo: "reserva",
    quantidade: "20.0000",
    origemTipo: "pedido",
    origemId: 700,
  };
  assert.throws(
    () => modelo.criarReserva(
      1,
      "reserva-rollback-intermediario",
      payload,
      true,
    ),
    /Falha intermediaria apos persistencia integral parcial/,
  );
  assert.equal(modelo.obterReserva(1, "reserva-rollback-intermediario"), undefined);
  assert.equal(modelo.obterMovimento(1, "reserva-rollback-intermediario"), undefined);
  assert.equal(modelo.obterChaveIdempotenciaReserva(1, "reserva-rollback-intermediario"), undefined);
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "100.0000", reservado: "5.0000" });
  const reservaRecriada = modelo.criarReserva(
    1,
    "reserva-rollback-intermediario",
    payload,
  );
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "100.0000", reservado: "25.0000" });
  const movimentoRecriado = modelo.obterMovimento(1, "reserva-rollback-intermediario");
  assert.ok(movimentoRecriado);
  assert.equal(movimentoRecriado.reservaId, reservaRecriada.id);
  assert.equal(modelo.obterReserva(1, "reserva-rollback-intermediario"), reservaRecriada);
  assert.equal(modelo.obterChaveIdempotenciaReserva(1, "reserva-rollback-intermediario"), canonical(payload));
  assert.equal(modelo.contarReservas(), 1);
  assert.equal(modelo.contarMovimentos(), 1);
  assert.equal(modelo.contarChavesIdempotenciaReserva(), 1);

  const reservaRepetida = modelo.criarReserva(
    1,
    "reserva-rollback-intermediario",
    payload,
  );
  assert.strictEqual(reservaRepetida, reservaRecriada);
  assert.strictEqual(modelo.obterMovimento(1, "reserva-rollback-intermediario"), movimentoRecriado);
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "100.0000", reservado: "25.0000" });
  assert.equal(modelo.contarReservas(), 1);
  assert.equal(modelo.contarMovimentos(), 1);
  assert.equal(modelo.contarChavesIdempotenciaReserva(), 1);
});

test("movimento de reserva nao cria entidade isolada", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "100.0000");
  assert.throws(
    () => modelo.executar(1, "mov-reserva", { ...identidade, tipo: "reserva", quantidade: "10.0000" }),
    /criada via criarReserva/,
  );
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "100.0000", reservado: "0.0000" });
});

test("baixa e cancelamento exigem reserva valida", () => {
  const modelo = new ModeloEstoqueContrato();
  const fiscal = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, fiscal, "100.0000");
  assert.throws(
    () => modelo.executar(1, "baixa", { ...fiscal, tipo: "consumo_producao", quantidade: "10.0000" }),
    /Reserva obrigatoria/,
  );
  const reserva = modelo.criarReserva(1, "reserva-valida", { ...fiscal, tipo: "reserva", quantidade: "20.0000" });
  assert.throws(
    () => modelo.executar(2, "baixa-outra", { ...fiscal, tipo: "consumo_producao", quantidade: "10.0000", reservaId: reserva.id }),
    /Reserva inexistente/,
  );
  assert.throws(
    () => modelo.executar(1, "baixa-incompativel", { ...fiscal, contexto: "gerencial", tipo: "consumo_producao", quantidade: "10.0000", reservaId: reserva.id }),
    /Reserva incompativel/,
  );
});

test("baixa parcial total e cancelamento atualizam quantidade restante", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, "100.0000");
  const reserva = modelo.criarReserva(1, "r1", { ...identidade, tipo: "reserva", quantidade: "20.0000" });
  modelo.executar(1, "baixa-parcial", { ...identidade, tipo: "consumo_producao", quantidade: "5.0000", reservaId: reserva.id });
  assert.equal(reserva.status, "ativa");
  assert.equal(reserva.quantidadeRestante, "15.0000");
  modelo.executar(1, "baixa-total", { ...identidade, tipo: "consumo_producao", quantidade: "15.0000", reservaId: reserva.id });
  assert.equal(reserva.status, "baixada");
  assert.equal(reserva.quantidadeRestante, "0.0000");
  assert.deepEqual(modelo.obter(1, identidade), { fisico: "80.0000", reservado: "0.0000" });

  const cancelavel = modelo.criarReserva(1, "r2", { ...identidade, tipo: "reserva", quantidade: "10.0000" });
  modelo.executar(1, "cancelamento", { ...identidade, tipo: "cancelamento_reserva", quantidade: "10.0000", reservaId: cancelavel.id });
  assert.equal(cancelavel.status, "cancelada");
  assert.equal(cancelavel.quantidadeRestante, "0.0000");
});

test("mesma chave de movimento identico retorna original e divergente conflita", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "produto_acabado" as const, contexto: "gerencial" as const, itemId: 210 };
  modelo.configurar(1, identidade, "10.0000");
  const payload: Payload = { ...identidade, tipo: "entrada_produto_acabado", quantidade: "5.0000" };
  const original = modelo.executar(1, "mov-1", payload);
  assert.strictEqual(modelo.executar(1, "mov-1", payload), original);
  assert.throws(
    () => modelo.executar(1, "mov-1", { ...payload, quantidade: "6.0000" }),
    /Conflito idempotente/,
  );
});

test("quatro saldos respeitam precisao e invariantes", () => {
  assert.doesNotThrow(() => validarQuatroSaldos("100.0000", "90.1234", "20.0000", "10.1234"));
  assert.throws(() => validarQuatroSaldos("-1.0000", "90.0000", "0.0000", "0.0000"), /invalida|formato/);
  assert.throws(() => validarQuatroSaldos("100.0000", "90.12345", "20.0000", "10.0000"), /precisao invalida|mais de quatro/);
  assert.throws(() => validarQuatroSaldos("100.0000", "90.1234000005", "20.0000", "10.0000"), /precisao invalida/);
  assert.throws(() => validarQuatroSaldos("100.0000", "90.0000", "101.0000", "10.0000"), /Reserva anterior/);
  assert.throws(() => validarQuatroSaldos("100.0000", "90.0000", "20.0000", "91.0000"), /Reserva apos/);
  assert.throws(() => validarQuatroSaldos("100.0000", "Infinity", "20.0000", "10.0000"), /invalida|formato/);
  assert.throws(() => validarQuatroSaldos("10000000000.0000", "90.0000", "20.0000", "10.0000"), /fora da precisao/);
});

test("documento congela reserva idempotente, rollback e precisao", async () => {
  const documento = await readFile(path.resolve(process.cwd(), "docs/SPRINT-2-CONTRATO-ESTOQUE.md"), "utf8");
  assert.match(documento, /chave_idempotencia/);
  assert.match(documento, /estoque_reservas_chave_unica_idx/);
  assert.match(documento, /Conflito idempotente|CONFLITO_IDEMPOTENTE/);
  assert.match(documento, /Estoque insuficiente|Estoque insuficiente/);
  assert.match(documento, /numeric\(14,4\)/);
  assert.match(documento, /12\.1234000005/);
  assert.match(documento, /origemTipo/);
  assert.match(documento, /origemId/);
  assert.match(documento, /saldoFisicoAnterior = saldoFisicoApos|saldo fisico identico/);
  assert.match(documento, /Atomicidade integral da reserva|Falha intermediaria/);
  assert.match(documento, /saldo_reservado_anterior <= saldo_anterior/);
  assert.match(documento, /saldo_reservado_apos <= saldo_apos/);
  assert.match(documento, /Nenhuma migration foi criada ou aplicada/);
});
