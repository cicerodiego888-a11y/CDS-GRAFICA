import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  ajustarMateriaPrima,
  custoMedioPonderado,
  entrarMateriaPrimaComplementar,
  inventariarMateriaPrima,
  registrarSaldoExplicito,
  sairMateriaPrima,
} from "../src/lib/estoque-operacao.ts";
import { receberCompraMateriais } from "../src/lib/compra-estoque.ts";

const sessao = {
  usuarioId: 1,
  empresaId: 1,
  permissoes: ["estoque.movimentar", "estoque.ajustar", "compras.receber"],
};

function criarAmbiente() {
  const estado = {
    seq: 1,
    saldos: [],
    reservas: [],
    movimentos: [],
    autorizacoes: [],
    compras: [],
    compraItens: [],
    contas: [],
    materiais: new Map([[1, 1], [2, 1], [3, 2]]),
    falharConta: false,
  };
  const restaurar = (foto) => {
    estado.seq = foto.seq;
    estado.saldos = foto.saldos;
    estado.reservas = foto.reservas;
    estado.movimentos = foto.movimentos;
    estado.autorizacoes = foto.autorizacoes;
    estado.compras = foto.compras;
    estado.compraItens = foto.compraItens;
    estado.contas = foto.contas;
    estado.falharConta = foto.falharConta;
  };
  const estoque = {
    comTransacao: async (acao) => acao(),
    async travarSaldo(identidade) {
      return estado.saldos.find((saldo) => saldo.empresaId === identidade.empresaId
        && saldo.tipoEstoque === identidade.tipoEstoque
        && saldo.contexto === identidade.contexto
        && saldo.materialId === identidade.materialId
        && saldo.itemId === identidade.itemId) ?? null;
    },
    async criarSaldo(saldo) {
      const criado = { ...saldo, id: estado.seq++ };
      estado.saldos.push(criado);
      return criado;
    },
    async salvarSaldo(saldo) {
      estado.saldos[estado.saldos.findIndex((item) => item.id === saldo.id)] = { ...saldo };
    },
    async buscarReservaPorChave(empresaId, chave) {
      return estado.reservas.find((reserva) => reserva.empresaId === empresaId && reserva.chave === chave) ?? null;
    },
    async travarReserva(empresaId, reservaId) {
      return estado.reservas.find((reserva) => reserva.empresaId === empresaId && reserva.id === reservaId) ?? null;
    },
    async criarReserva(reserva) {
      const criada = { ...reserva, id: estado.seq++ };
      estado.reservas.push(criada);
      return criada;
    },
    async salvarReserva(reserva) {
      estado.reservas[estado.reservas.findIndex((item) => item.id === reserva.id)] = { ...reserva };
    },
    async buscarMovimentoPorChave(empresaId, chave) {
      return estado.movimentos.find((movimento) => movimento.empresaId === empresaId && movimento.chave === chave) ?? null;
    },
    async criarMovimento(movimento) {
      const criado = { ...movimento, id: estado.seq++ };
      estado.movimentos.push(criado);
      return criado;
    },
    async existeEntradaProduto() { return false; },
    async materialDaEmpresa(empresaId, materialId) { return estado.materiais.get(materialId) === empresaId; },
    async itemDaEmpresa() { return false; },
    async ordemDaEmpresa() { return true; },
    async travarAutorizacao() { return null; },
    async criarAutorizacao() { throw new Error("nao usado"); },
    async salvarAutorizacao() { throw new Error("nao usado"); },
    async listarReservasPorOrigem() { return []; },
  };
  const compra = {
    async comTransacao(acao) {
      const foto = structuredClone(estado);
      try {
        return await acao();
      } catch (erro) {
        restaurar(foto);
        throw erro;
      }
    },
    async travarCompra(empresaId, compraId) {
      return estado.compras.find((item) => item.id === compraId && item.empresaId === empresaId) ?? null;
    },
    async listarItens(compraId) {
      return estado.compraItens.filter((item) => item.compraId === compraId);
    },
    async marcarRecebida(entrada) {
      const indice = estado.compras.findIndex((item) => item.id === entrada.compraId && item.empresaId === entrada.empresaId);
      const atual = {
        ...estado.compras[indice],
        status: "recebida",
        chaveRecebimento: entrada.chaveRecebimento,
        payloadRecebimento: entrada.payloadRecebimento,
      };
      estado.compras[indice] = atual;
      return atual;
    },
    async criarContaPagar(entrada) {
      if (estado.falharConta) throw new Error("falha na conta a pagar");
      const criada = { ...entrada, id: estado.seq++ };
      estado.contas.push(criada);
      return criada;
    },
  };
  return { estado, estoque, compra };
}

async function abrir(estoque, contexto, materialId, quantidade, custo = "10", chave = null) {
  return registrarSaldoExplicito(estoque, sessao, {
    tipoEstoque: "materia_prima",
    contexto,
    materialId,
    quantidade,
    custoUnitario: custo,
    chaveIdempotencia: chave ?? `abre-${contexto}-${materialId}`,
    origemId: 1,
  });
}

test("entrada complementar atualiza saldo e custo medio no contexto", async () => {
  const { estoque } = criarAmbiente();
  await abrir(estoque, "fiscal", 1, "10", "2");
  const entrada = await entrarMateriaPrimaComplementar(estoque, sessao, {
    contexto: "fiscal",
    materialId: 1,
    quantidade: "10",
    custoUnitario: "4",
    chaveIdempotencia: "ent-1",
    motivo: "compra avulsa",
  });
  assert.equal(entrada.saldo.saldo, "20.0000");
  assert.equal(entrada.saldo.custoMedio, custoMedioPonderado("10", "2.0000", "10", "4"));
  assert.equal(entrada.movimento.tipoMovimento, "entrada_complementar");
  const gerencial = await estoque.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "gerencial", materialId: 1, itemId: null,
  });
  assert.equal(gerencial, null);
});

test("saida e ajuste negativo recusam saldo insuficiente sem escrita parcial", async () => {
  const { estado, estoque } = criarAmbiente();
  await abrir(estoque, "fiscal", 1, "5", "1");
  await assert.rejects(() => sairMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "6", chaveIdempotencia: "sai-alta", motivo: "uso",
  }), (erro) => erro.codigo === "ESTOQUE_INSUFICIENTE");
  await assert.rejects(() => ajustarMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "6", sinal: "negativo", chaveIdempotencia: "aj-alta", motivo: "perda",
  }), (erro) => erro.codigo === "ESTOQUE_INSUFICIENTE");
  assert.equal((await estoque.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  })).saldo, "5.0000");
  assert.equal(estado.movimentos.filter((m) => m.tipoMovimento === "saida" || m.tipoMovimento === "ajuste").length, 0);
});

test("saida, ajuste positivo e negativo no contexto correto", async () => {
  const { estoque } = criarAmbiente();
  await abrir(estoque, "fiscal", 1, "10", "3");
  await abrir(estoque, "gerencial", 1, "8", "9");
  const saida = await sairMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "2", chaveIdempotencia: "sai-1", motivo: "manual",
  });
  assert.equal(saida.saldo.saldo, "8.0000");
  assert.equal(saida.saldo.custoMedio, "3.0000");
  const positivo = await ajustarMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "2", sinal: "positivo", chaveIdempotencia: "aj-pos",
    motivo: "acerto", custoUnitario: "5",
  });
  assert.equal(positivo.saldo.saldo, "10.0000");
  assert.equal(positivo.saldo.custoMedio, custoMedioPonderado("8", "3.0000", "2", "5"));
  const negativo = await ajustarMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "1", sinal: "negativo", chaveIdempotencia: "aj-neg", motivo: "quebra",
  });
  assert.equal(negativo.saldo.saldo, "9.0000");
  assert.equal(negativo.saldo.custoMedio, positivo.saldo.custoMedio);
  assert.equal((await estoque.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "gerencial", materialId: 1, itemId: null,
  })).saldo, "8.0000");
});

test("inventario compara contagem com saldo explicito do contexto", async () => {
  const { estoque } = criarAmbiente();
  await abrir(estoque, "fiscal", 1, "10", "2");
  await abrir(estoque, "gerencial", 1, "4", "7");
  const inv = await inventariarMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 1, contagem: "7", chaveIdempotencia: "inv-1", motivo: "contagem mensal",
  });
  assert.equal(inv.saldo.saldo, "7.0000");
  assert.equal(inv.sinal, "negativo");
  assert.equal(inv.movimento.tipoMovimento, "inventario");
  assert.equal((await estoque.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "gerencial", materialId: 1, itemId: null,
  })).saldo, "4.0000");
  const repetido = await inventariarMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 1, contagem: "7", chaveIdempotencia: "inv-1", motivo: "contagem mensal",
  });
  assert.equal(repetido.repetido, true);
  assert.equal(repetido.movimento.id, inv.movimento.id);
});

test("operacoes sao idempotentes e isolam empresa", async () => {
  const { estado, estoque } = criarAmbiente();
  await abrir(estoque, "fiscal", 1, "10", "1");
  const primeira = await entrarMateriaPrimaComplementar(estoque, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "1", custoUnitario: "1", chaveIdempotencia: "idem-1",
  });
  const segunda = await entrarMateriaPrimaComplementar(estoque, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "1", custoUnitario: "1", chaveIdempotencia: "idem-1",
  });
  assert.equal(segunda.repetido, true);
  assert.equal(segunda.movimento.id, primeira.movimento.id);
  assert.equal(estado.movimentos.filter((m) => m.tipoMovimento === "entrada_complementar").length, 1);
  await assert.rejects(() => sairMateriaPrima(estoque, sessao, {
    contexto: "fiscal", materialId: 3, quantidade: "1", chaveIdempotencia: "outra-emp", motivo: "x",
  }), (erro) => erro.codigo === "EMPRESA_INVALIDA");
  await assert.rejects(() => entrarMateriaPrimaComplementar(estoque, sessao, {
    contexto: null, materialId: 1, quantidade: "1", custoUnitario: "1", chaveIdempotencia: "ctx",
  }), (erro) => erro.codigo === "CLASSIFICACAO_AUSENTE");
});

test("recebimento de compra integra estoque, status e conta a pagar", async () => {
  const { estado, estoque, compra } = criarAmbiente();
  await abrir(estoque, "fiscal", 1, "10", "2");
  await abrir(estoque, "fiscal", 2, "1", "5");
  estado.compras.push({
    id: 50, empresaId: 1, fornecedorId: 9, status: "pedido", total: "30.00",
    chaveRecebimento: null, payloadRecebimento: null,
  });
  estado.compraItens.push(
    { id: 1, compraId: 50, materialId: 1, quantidade: "5", custoUnitario: "4" },
    { id: 2, compraId: 50, materialId: 2, quantidade: "2", custoUnitario: "5" },
  );
  const resultado = await receberCompraMateriais(compra, estoque, sessao, {
    compraId: 50, contexto: "fiscal", chaveIdempotencia: "compra-50", vencimento: "2026-12-28",
  });
  assert.equal(resultado.repetido, false);
  assert.equal(resultado.compra.status, "recebida");
  assert.equal(resultado.movimentos.length, 2);
  assert.equal(resultado.contaPagar.valor, "30.00");
  assert.equal((await estoque.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  })).saldo, "15.0000");
  const replay = await receberCompraMateriais(compra, estoque, sessao, {
    compraId: 50, contexto: "fiscal", chaveIdempotencia: "compra-50", vencimento: "2026-12-28",
  });
  assert.equal(replay.repetido, true);
  assert.equal(estado.contas.length, 1);
  assert.equal(estado.movimentos.filter((m) => m.compraId === 50).length, 2);
});

test("falha no recebimento reverte entradas e nao marca compra", async () => {
  const { estado, estoque, compra } = criarAmbiente();
  await abrir(estoque, "fiscal", 1, "10", "2");
  estado.compras.push({
    id: 51, empresaId: 1, fornecedorId: 9, status: "pedido", total: "8.00",
    chaveRecebimento: null, payloadRecebimento: null,
  });
  estado.compraItens.push({ id: 3, compraId: 51, materialId: 1, quantidade: "2", custoUnitario: "4" });
  estado.falharConta = true;
  await assert.rejects(() => receberCompraMateriais(compra, estoque, sessao, {
    compraId: 51, contexto: "fiscal", chaveIdempotencia: "compra-51", vencimento: "2026-12-28",
  }));
  assert.equal(estado.compras[0].status, "pedido");
  assert.equal(estado.contas.length, 0);
  assert.equal((await estoque.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  })).saldo, "10.0000");
  assert.equal(estado.movimentos.filter((m) => m.tipoMovimento === "entrada_complementar").length, 0);
});

test("regressao estrutural: producao e contrato 2F preservados; migration 0012 presente", async () => {
  const producao = await readFile(new URL("../src/app/(app)/producao/actions.ts", import.meta.url), "utf8");
  assert.match(producao, /reservarMateriaisDaOrdem/);
  assert.match(producao, /consumirReservasDaOrdem/);
  assert.match(producao, /registrarPerdaProducao/);
  assert.equal(producao.includes(".set({ saldo"), false);
  const migration = await readFile(new URL("../src/db/migrations/0012_estoque_movimentacoes_custo.sql", import.meta.url), "utf8");
  assert.match(migration, /entrada_complementar/);
  assert.match(migration, /custo_medio/);
  assert.match(migration, /chave_recebimento/);
  assert.equal(/UPDATE\s+materiais/i.test(migration), false);
  assert.equal(/ALTER TABLE materiais/i.test(migration), false);
});
