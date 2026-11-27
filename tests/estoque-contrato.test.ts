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
  quantidade: number;
  reservaId?: number;
};

type Reserva = Payload & {
  id: number;
  empresaId: number;
  chave: string;
  quantidadeRestante: number;
  status: "ativa" | "baixada" | "cancelada";
};

type Movimento = Payload & {
  empresaId: number;
  chaveOperacao: string;
  reservaId?: number;
  saldoFisicoAnterior: number;
  saldoFisicoApos: number;
  saldoReservadoAnterior: number;
  saldoReservadoApos: number;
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

function validarNumeric14_4(valor: number, campo: string) {
  if (!Number.isFinite(valor) || valor <= 0) throw new Error(`${campo} invalido.`);
  if (valor > 9999999999.9999) throw new Error(`${campo} fora da precisao numeric(14,4).`);
  const quatroCasas = Number(valor.toFixed(4));
  if (Math.abs(valor - quatroCasas) > 1e-9) {
    throw new Error(`${campo} possui mais de quatro casas decimais.`);
  }
  return valor;
}

function validarSaldo(valor: number, campo: string) {
  if (!Number.isFinite(valor) || valor < 0) throw new Error(`${campo} invalido.`);
  if (valor > 9999999999.9999) throw new Error(`${campo} fora da precisao numeric(14,4).`);
  const quatroCasas = Number(valor.toFixed(4));
  if (Math.abs(valor - quatroCasas) > 1e-9) throw new Error(`${campo} possui mais de quatro casas decimais.`);
  return valor;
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
  fisicoAnterior: number,
  fisicoApos: number,
  reservadoAnterior: number,
  reservadoApos: number,
) {
  validarSaldo(fisicoAnterior, "Saldo fisico anterior");
  validarSaldo(fisicoApos, "Saldo fisico apos");
  validarSaldo(reservadoAnterior, "Saldo reservado anterior");
  validarSaldo(reservadoApos, "Saldo reservado apos");
  if (reservadoAnterior > fisicoAnterior) throw new Error("Reserva anterior excede saldo fisico anterior.");
  if (reservadoApos > fisicoApos) throw new Error("Reserva apos excede saldo fisico apos.");
}

function canonical(payload: Payload) {
  return JSON.stringify({
    tipo: payload.tipo,
    tipoEstoque: payload.tipoEstoque,
    contexto: payload.contexto,
    itemId: payload.itemId ?? null,
    materialId: payload.materialId ?? null,
    quantidade: payload.quantidade,
    reservaId: payload.reservaId ?? null,
  });
}

class ModeloEstoqueContrato {
  private saldos = new Map<string, { fisico: number; reservado: number }>();
  private reservas = new Map<string, Reserva>();
  private movimentos = new Map<string, Movimento>();

  private chaveSaldo(empresaId: number, identidade: IdentidadeEstoque) {
    validarInteiroPositivo(empresaId, "empresaId");
    validarIdentidade(identidade);
    const id = identidade.tipoEstoque === "materia_prima"
      ? `material:${identidade.materialId}`
      : `item:${identidade.itemId}`;
    return `${empresaId}:${identidade.tipoEstoque}:${identidade.contexto}:${id}`;
  }

  configurar(empresaId: number, identidade: IdentidadeEstoque, fisico: number, reservado = 0) {
    validarSaldo(fisico, "Saldo fisico");
    validarSaldo(reservado, "Saldo reservado");
    if (reservado > fisico) throw new Error("Saldo reservado invalido.");
    this.saldos.set(this.chaveSaldo(empresaId, identidade), { fisico, reservado });
  }

  obter(empresaId: number, identidade: IdentidadeEstoque) {
    return this.saldos.get(this.chaveSaldo(empresaId, identidade)) ?? { fisico: 0, reservado: 0 };
  }

  obterReserva(empresaId: number, chave: string) {
    return this.reservas.get(`${empresaId}:${chave}`);
  }

  criarReserva(empresaId: number, chave: string, payload: Payload): Reserva {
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
    if (quantidade > atual.fisico - atual.reservado) throw new Error("Estoque insuficiente.");

    const reserva: Reserva = {
      ...payload,
      quantidade,
      id: this.reservas.size + 1,
      empresaId,
      chave,
      quantidadeRestante: quantidade,
      status: "ativa",
    };
    this.reservas.set(chaveCompleta, reserva);
    this.saldos.set(this.chaveSaldo(empresaId, payload), {
      fisico: atual.fisico,
      reservado: atual.reservado + quantidade,
    });
    return reserva;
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
    let fisico = atual.fisico;
    let reservado = atual.reservado;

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
      if (quantidade > reserva.quantidadeRestante) throw new Error("Quantidade excede reserva.");

      reservado -= quantidade;
      if (payload.tipo === "consumo_producao") fisico -= quantidade;
      reserva.quantidadeRestante -= quantidade;
      reserva.status = reserva.quantidadeRestante === 0
        ? (payload.tipo === "consumo_producao" ? "baixada" : "cancelada")
        : "ativa";
    } else if (payload.tipo === "entrada" || payload.tipo === "entrada_produto_acabado" || payload.tipo === "retorno" || payload.tipo === "ajuste") {
      fisico += quantidade;
    } else if (payload.tipo === "saida" || payload.tipo === "perda") {
      fisico -= quantidade;
    }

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

test("numeric(14,4) aceita ate quatro casas e rejeita excesso", () => {
  assert.equal(validarNumeric14_4(12.5, "Quantidade"), 12.5);
  assert.equal(validarNumeric14_4(12.1234, "Quantidade"), 12.1234);
  for (const valor of [0, -1, NaN, Infinity, -Infinity, 12.12345, 10000000000]) {
    assert.throws(() => validarNumeric14_4(valor, "Quantidade"));
  }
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
  modelo.configurar(1, identidade, 100);
  const payload: Payload = { ...identidade, tipo: "reserva", quantidade: 20 };
  const original = modelo.criarReserva(1, "reserva-1", payload);
  const repetida = modelo.criarReserva(1, "reserva-1", payload);
  assert.strictEqual(repetida, original);
  assert.deepEqual(modelo.obter(1, identidade), { fisico: 100, reservado: 20 });
});

test("reserva com a mesma chave e payload divergente rejeita conflito", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, 100);
  modelo.criarReserva(1, "reserva-1", { ...identidade, tipo: "reserva", quantidade: 20 });
  assert.throws(
    () => modelo.criarReserva(1, "reserva-1", { ...identidade, contexto: "gerencial", tipo: "reserva", quantidade: 20 }),
    /Conflito idempotente/,
  );
  assert.throws(
    () => modelo.criarReserva(1, "reserva-1", { ...identidade, tipo: "reserva", quantidade: 21 }),
    /Conflito idempotente/,
  );
});

test("mesma chave de reserva em empresa diferente cria reserva independente", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "produto_acabado" as const, contexto: "gerencial" as const, itemId: 210 };
  modelo.configurar(1, identidade, 50);
  modelo.configurar(2, identidade, 50);
  const r1 = modelo.criarReserva(1, "reserva-empresa", { ...identidade, tipo: "reserva", quantidade: 5 });
  const r2 = modelo.criarReserva(2, "reserva-empresa", { ...identidade, tipo: "reserva", quantidade: 5 });
  assert.notEqual(r1, r2);
  assert.equal(r1.empresaId, 1);
  assert.equal(r2.empresaId, 2);
});

test("reserva insuficiente faz rollback completo", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, 10, 8);
  assert.throws(
    () => modelo.criarReserva(1, "reserva-falha", { ...identidade, tipo: "reserva", quantidade: 3 }),
    /Estoque insuficiente/,
  );
  assert.equal(modelo.obterReserva(1, "reserva-falha"), undefined);
  assert.deepEqual(modelo.obter(1, identidade), { fisico: 10, reservado: 8 });
});

test("movimento de reserva nao cria entidade isolada", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, 100);
  assert.throws(
    () => modelo.executar(1, "mov-reserva", { ...identidade, tipo: "reserva", quantidade: 10 }),
    /criada via criarReserva/,
  );
  assert.deepEqual(modelo.obter(1, identidade), { fisico: 100, reservado: 0 });
});

test("baixa e cancelamento exigem reserva valida", () => {
  const modelo = new ModeloEstoqueContrato();
  const fiscal = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, fiscal, 100);
  assert.throws(
    () => modelo.executar(1, "baixa", { ...fiscal, tipo: "consumo_producao", quantidade: 10 }),
    /Reserva obrigatoria/,
  );
  const reserva = modelo.criarReserva(1, "reserva-valida", { ...fiscal, tipo: "reserva", quantidade: 20 });
  assert.throws(
    () => modelo.executar(2, "baixa-outra", { ...fiscal, tipo: "consumo_producao", quantidade: 10, reservaId: reserva.id }),
    /Reserva inexistente/,
  );
  assert.throws(
    () => modelo.executar(1, "baixa-incompativel", { ...fiscal, contexto: "gerencial", tipo: "consumo_producao", quantidade: 10, reservaId: reserva.id }),
    /Reserva incompativel/,
  );
});

test("baixa parcial total e cancelamento atualizam quantidade restante", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "materia_prima" as const, contexto: "fiscal" as const, materialId: 55 };
  modelo.configurar(1, identidade, 100);
  const reserva = modelo.criarReserva(1, "r1", { ...identidade, tipo: "reserva", quantidade: 20 });
  modelo.executar(1, "baixa-parcial", { ...identidade, tipo: "consumo_producao", quantidade: 5, reservaId: reserva.id });
  assert.equal(reserva.status, "ativa");
  assert.equal(reserva.quantidadeRestante, 15);
  modelo.executar(1, "baixa-total", { ...identidade, tipo: "consumo_producao", quantidade: 15, reservaId: reserva.id });
  assert.equal(reserva.status, "baixada");
  assert.equal(reserva.quantidadeRestante, 0);
  assert.deepEqual(modelo.obter(1, identidade), { fisico: 80, reservado: 0 });

  const cancelavel = modelo.criarReserva(1, "r2", { ...identidade, tipo: "reserva", quantidade: 10 });
  modelo.executar(1, "cancelamento", { ...identidade, tipo: "cancelamento_reserva", quantidade: 10, reservaId: cancelavel.id });
  assert.equal(cancelavel.status, "cancelada");
  assert.equal(cancelavel.quantidadeRestante, 0);
});

test("mesma chave de movimento identico retorna original e divergente conflita", () => {
  const modelo = new ModeloEstoqueContrato();
  const identidade = { tipoEstoque: "produto_acabado" as const, contexto: "gerencial" as const, itemId: 210 };
  modelo.configurar(1, identidade, 10);
  const payload: Payload = { ...identidade, tipo: "entrada_produto_acabado", quantidade: 5 };
  const original = modelo.executar(1, "mov-1", payload);
  assert.strictEqual(modelo.executar(1, "mov-1", payload), original);
  assert.throws(
    () => modelo.executar(1, "mov-1", { ...payload, quantidade: 6 }),
    /Conflito idempotente/,
  );
});

test("quatro saldos respeitam precisao e invariantes", () => {
  assert.doesNotThrow(() => validarQuatroSaldos(100, 90.1234, 20, 10.1234));
  assert.throws(() => validarQuatroSaldos(-1, 90, 0, 0), /invalido/);
  assert.throws(() => validarQuatroSaldos(100, 90.12345, 20, 10), /mais de quatro casas/);
  assert.throws(() => validarQuatroSaldos(100, 90, 101, 10), /Reserva anterior/);
  assert.throws(() => validarQuatroSaldos(100, 90, 20, 91), /Reserva apos/);
  assert.throws(() => validarQuatroSaldos(100, Infinity, 20, 10), /invalido/);
});

test("documento congela reserva idempotente, rollback e precisao", async () => {
  const documento = await readFile(path.resolve(process.cwd(), "docs/SPRINT-2-CONTRATO-ESTOQUE.md"), "utf8");
  assert.match(documento, /chave_idempotencia/);
  assert.match(documento, /estoque_reservas_chave_unica_idx/);
  assert.match(documento, /Conflito idempotente|CONFLITO_IDEMPOTENTE/);
  assert.match(documento, /Estoque insuficiente|Estoque insuficiente/);
  assert.match(documento, /numeric\(14,4\)/);
  assert.match(documento, /saldo_reservado_anterior <= saldo_anterior/);
  assert.match(documento, /saldo_reservado_apos <= saldo_apos/);
  assert.match(documento, /Nenhuma migration foi criada ou aplicada/);
});
