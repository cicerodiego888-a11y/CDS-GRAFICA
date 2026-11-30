import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ErroEstoque, registrarSaldoExplicito } from "../src/lib/estoque-operacao.ts";
import {
  agregarNecessidades,
  consumirReservasDaOrdem,
  liberarReservasDaOrdem,
  quantidadeMaterialProducao,
  registrarPerdaProducao,
  reservarMateriaisDaOrdem,
} from "../src/lib/producao-estoque.ts";

const sessao = { usuarioId: 1, empresaId: 1, permissoes: ["estoque.movimentar", "producao.iniciar"] };

function criarMemoria() {
  const estado = {
    seq: 1,
    saldos: [],
    reservas: [],
    movimentos: [],
    materiais: new Map([[1, 1], [2, 1], [3, 2]]),
    falharMovimento: false,
  };
  const restaurar = (foto) => {
    estado.seq = foto.seq;
    estado.saldos = foto.saldos;
    estado.reservas = foto.reservas;
    estado.movimentos = foto.movimentos;
    estado.falharMovimento = foto.falharMovimento;
  };
  const repo = {
    async comTransacao(acao) {
      const foto = structuredClone(estado);
      try {
        return await acao();
      } catch (erro) {
        restaurar(foto);
        throw erro;
      }
    },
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
      if (estado.falharMovimento) throw new Error("falha injetada");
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
    async listarReservasPorOrigem(empresaId, origemTipo, origemId) {
      return estado.reservas.filter((reserva) => reserva.empresaId === empresaId && reserva.origemTipo === origemTipo && reserva.origemId === origemId);
    },
  };
  return { estado, repo };
}

async function abrir(repo, contexto, materialId, quantidade) {
  await registrarSaldoExplicito(repo, sessao, {
    tipoEstoque: "materia_prima",
    contexto,
    materialId,
    quantidade,
    chaveIdempotencia: `abre-${contexto}-${materialId}`,
    origemId: materialId,
  });
}

function saldo(repo, contexto, materialId) {
  return repo.travarSaldo({ empresaId: 1, tipoEstoque: "materia_prima", contexto, materialId, itemId: null });
}

test("quantidade da ficha preserva quatro casas e rejeita excesso", () => {
  assert.equal(quantidadeMaterialProducao({
    materialId: 1, quantidadeFicha: "2", perdaPercentual: "10", quantidadeItem: "3", largura: "2", altura: "0.5",
  }), "6.6000");
  assert.throws(() => quantidadeMaterialProducao({
    materialId: 1, quantidadeFicha: "1.0001", perdaPercentual: "0", quantidadeItem: "1.0001", largura: null, altura: null,
  }), (erro) => erro instanceof ErroEstoque && erro.codigo === "DECIMAL_INVALIDO");
  assert.deepEqual(agregarNecessidades([
    { materialId: 1, quantidadeFicha: "1", perdaPercentual: "0", quantidadeItem: "2", largura: null, altura: null },
    { materialId: 1, quantidadeFicha: "3", perdaPercentual: "0", quantidadeItem: "1", largura: null, altura: null },
  ]), [{ materialId: 1, quantidade: "5.0000" }]);
});

test("inicio reserva, conclusao consome e repeticao nao duplica", async () => {
  const { estado, repo } = criarMemoria();
  await abrir(repo, "fiscal", 1, "10");
  const necessidades = [{ materialId: 1, quantidade: "4" }];
  await reservarMateriaisDaOrdem(repo, sessao, { ordemId: 30, contexto: "fiscal", necessidades });
  await reservarMateriaisDaOrdem(repo, sessao, { ordemId: 30, contexto: "fiscal", necessidades });
  assert.equal((await saldo(repo, "fiscal", 1)).saldo, "10.0000");
  assert.equal((await saldo(repo, "fiscal", 1)).saldoReservado, "4.0000");
  await consumirReservasDaOrdem(repo, sessao, 30);
  await consumirReservasDaOrdem(repo, sessao, 30);
  assert.equal((await saldo(repo, "fiscal", 1)).saldo, "6.0000");
  assert.equal((await saldo(repo, "fiscal", 1)).saldoReservado, "0.0000");
  assert.equal(estado.movimentos.filter((movimento) => movimento.tipoMovimento === "consumo_producao").length, 1);
  assert.equal(estado.reservas.filter((reserva) => reserva.status === "baixada").length, 1);
});

test("cancelamento libera somente reserva ativa", async () => {
  const { repo } = criarMemoria();
  await abrir(repo, "fiscal", 1, "10");
  await reservarMateriaisDaOrdem(repo, sessao, { ordemId: 31, contexto: "fiscal", necessidades: [{ materialId: 1, quantidade: "4" }] });
  await liberarReservasDaOrdem(repo, sessao, 31);
  await liberarReservasDaOrdem(repo, sessao, 31);
  assert.equal((await saldo(repo, "fiscal", 1)).saldo, "10.0000");
  assert.equal((await saldo(repo, "fiscal", 1)).saldoReservado, "0.0000");
});

test("estoque insuficiente nao reserva outro material da mesma ordem", async () => {
  const { estado, repo } = criarMemoria();
  await abrir(repo, "fiscal", 1, "10");
  await abrir(repo, "fiscal", 2, "1");
  await assert.rejects(() => reservarMateriaisDaOrdem(repo, sessao, {
    ordemId: 32,
    contexto: "fiscal",
    necessidades: [{ materialId: 1, quantidade: "4" }, { materialId: 2, quantidade: "3" }],
  }), (erro) => erro.codigo === "ESTOQUE_INSUFICIENTE");
  assert.equal((await saldo(repo, "fiscal", 1)).saldoReservado, "0.0000");
  assert.equal((await saldo(repo, "fiscal", 2)).saldoReservado, "0.0000");
  assert.equal(estado.reservas.length, 0);
});

test("reserva fiscal nao altera o saldo gerencial", async () => {
  const { repo } = criarMemoria();
  await abrir(repo, "fiscal", 1, "8");
  await abrir(repo, "gerencial", 1, "8");
  await reservarMateriaisDaOrdem(repo, sessao, { ordemId: 33, contexto: "fiscal", necessidades: [{ materialId: 1, quantidade: "3" }] });
  await consumirReservasDaOrdem(repo, sessao, 33);
  assert.equal((await saldo(repo, "fiscal", 1)).saldo, "5.0000");
  assert.equal((await saldo(repo, "gerencial", 1)).saldo, "8.0000");
  assert.equal((await saldo(repo, "gerencial", 1)).saldoReservado, "0.0000");
});

test("conclusao apos consumo nao devolve estoque no cancelamento", async () => {
  const { repo } = criarMemoria();
  await abrir(repo, "gerencial", 1, "9");
  await reservarMateriaisDaOrdem(repo, sessao, { ordemId: 34, contexto: "gerencial", necessidades: [{ materialId: 1, quantidade: "2" }] });
  await consumirReservasDaOrdem(repo, sessao, 34);
  await liberarReservasDaOrdem(repo, sessao, 34);
  assert.equal((await saldo(repo, "gerencial", 1)).saldo, "7.0000");
  assert.equal((await saldo(repo, "gerencial", 1)).saldoReservado, "0.0000");
});

test("perda valida baixa so o contexto informado e nao se repete", async () => {
  const { estado, repo } = criarMemoria();
  await abrir(repo, "fiscal", 1, "8");
  await abrir(repo, "gerencial", 1, "8");
  const entrada = { ordemId: 40, materialId: 1, quantidade: "2", contexto: "fiscal", chaveIdempotencia: "perda-1" };
  const primeira = await registrarPerdaProducao(repo, sessao, entrada);
  const repetida = await registrarPerdaProducao(repo, sessao, entrada);
  assert.equal(primeira.repetido, false);
  assert.equal(repetida.repetido, true);
  assert.equal(repetida.movimento.id, primeira.movimento.id);
  assert.equal((await saldo(repo, "fiscal", 1)).saldo, "6.0000");
  assert.equal((await saldo(repo, "fiscal", 1)).saldoReservado, "0.0000");
  assert.equal((await saldo(repo, "gerencial", 1)).saldo, "8.0000");
  assert.equal(estado.movimentos.filter((movimento) => movimento.tipoMovimento === "consumo_producao").length, 1);
});

test("perda sem contexto, contexto invalido ou saldo insuficiente nao grava", async () => {
  const { estado, repo } = criarMemoria();
  await abrir(repo, "fiscal", 1, "1");
  await abrir(repo, "gerencial", 1, "9");
  const base = { ordemId: 41, materialId: 1, quantidade: "2", chaveIdempotencia: "perda-2" };
  await assert.rejects(() => registrarPerdaProducao(repo, sessao, { ...base, contexto: null }), (erro) => erro.codigo === "CLASSIFICACAO_AUSENTE");
  await assert.rejects(() => registrarPerdaProducao(repo, sessao, { ...base, contexto: "nao_fiscal" }), (erro) => erro.codigo === "CLASSIFICACAO_AUSENTE");
  await assert.rejects(() => registrarPerdaProducao(repo, sessao, { ...base, contexto: "fiscal" }), (erro) => erro.codigo === "ESTOQUE_INSUFICIENTE");
  assert.equal((await saldo(repo, "fiscal", 1)).saldo, "1.0000");
  assert.equal((await saldo(repo, "fiscal", 1)).saldoReservado, "0.0000");
  assert.equal((await saldo(repo, "gerencial", 1)).saldo, "9.0000");
  assert.equal(estado.reservas.length, 0);
});

test("nenhuma acao de producao escreve em materiais.saldo", async () => {
  const codigo = await readFile(new URL("../src/app/(app)/producao/actions.ts", import.meta.url), "utf8");
  assert.equal(codigo.includes("consumirMateriais"), false);
  assert.equal(codigo.includes(".set({ saldo"), false);
  assert.equal(codigo.includes("movimentacoesEstoque"), false);
  assert.match(codigo, /reservarMateriaisDaOrdem/);
  assert.match(codigo, /consumirReservasDaOrdem/);
  assert.match(codigo, /registrarPerdaProducao/);
  const cancelamento = await readFile(new URL("../src/app/(app)/pedidos/actions.ts", import.meta.url), "utf8");
  assert.match(cancelamento, /liberarReservasDaOrdem/);
  assert.equal(cancelamento.includes(".set({ saldo"), false);
});
