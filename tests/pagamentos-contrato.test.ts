import assert from "node:assert/strict";
import test from "node:test";
import {
  centavosDeDecimal,
  confirmarRecebimentoPedido,
  formatarCentavos,
  type ContaReceberCore,
  type PedidoRecebimentoCore,
  type RepositorioRecebimentoCore,
  type ResultadoRecebimentoCore,
  type RecebimentoCore,
  type AlocacaoCore,
} from "../src/lib/pagamentos/core";

type Estado = {
  pedido: PedidoRecebimentoCore;
  contas: ContaReceberCore[];
  recebimento: RecebimentoCore | null;
  alocacoes: AlocacaoCore[];
  movimentosCaixa: number;
};

function criarRepositorioInicial(
  pedido: PedidoRecebimentoCore,
  contas: ContaReceberCore[],
) {
  let estado: Estado = { pedido: { ...pedido }, contas: contas.map((conta) => ({ ...conta })), recebimento: null, alocacoes: [], movimentosCaixa: 0 };
  let bloqueado = false;
  let receberFalhaIntermediaria = false;
  const historico = new Map<string, ResultadoRecebimentoCore>();

  const repositorio: RepositorioRecebimentoCore & {
    estado: () => Estado;
    falharAposMutacoes: (falhar: boolean) => void;
  } = {
    buscarRecebimentoPorChave: async (empresaId, chave) => {
      const resultado = historico.get(`${empresaId}:${chave}`);
      return resultado ? { recebimento: resultado.recebimento, alocacoes: resultado.alocacoes } : null;
    },
    lockPedidoEContas: async (pedidoId, empresaId) => {
      if (estado.pedido.id !== pedidoId || estado.pedido.empresaId !== empresaId) return null;
      return {
        pedido: { ...estado.pedido },
        contas: estado.contas.map((conta) => ({ ...conta })),
      };
    },
    confirmarTransacional: async (params) => {
      const chaveCompleta = `${params.empresaId}:${params.chaveIdempotencia}`;
      const existente = historico.get(chaveCompleta);
      if (existente) {
        bloqueado = false;
        return { ...existente, jaExistia: true };
      }

      const snapshot = {
        pedido: { ...estado.pedido },
        contas: estado.contas.map((conta) => ({ ...conta })),
        recebimento: estado.recebimento,
        alocacoes: estado.alocacoes.map((alocacao) => ({ ...alocacao })),
        movimentosCaixa: estado.movimentosCaixa,
      };

      const recebimento: RecebimentoCore = {
        id: estado.recebimento ? estado.recebimento.id + 1 : 1,
        empresaId: params.empresaId,
        pedidoId: params.pedidoId,
        valorCentavos: params.valorCentavos,
        formaPagamento: params.formaPagamento,
        status: "CONFIRMADO",
        chaveIdempotencia: params.chaveIdempotencia,
        usuarioId: params.usuarioId,
        origem: params.origem,
      };
      estado.recebimento = recebimento;

      let restante = params.valorCentavos;
      estado.alocacoes = [];
      for (const conta of estado.contas) {
        if (restante === BigInt("0")) break;
        if (!["aberto", "parcial"].includes(conta.status)) continue;
        const saldo = conta.valorCentavos - conta.recebidoCentavos;
        if (saldo <= BigInt("0")) continue;
        const alocado = restante < saldo ? restante : saldo;
        const alocacao: AlocacaoCore = {
          id: estado.alocacoes.length + 1,
          empresaId: params.empresaId,
          recebimentoId: recebimento.id,
          contaReceberId: conta.id,
          valorAlocadoCentavos: alocado,
        };
        estado.alocacoes.push(alocacao);
        conta.recebidoCentavos += alocado;
        conta.status = conta.recebidoCentavos === conta.valorCentavos ? "recebido" : "parcial";
        restante -= alocado;
        estado.movimentosCaixa += 1;
      }
      estado.pedido.totalPagoCentavos += params.valorCentavos;

      if (receberFalhaIntermediaria) {
        estado = {
          pedido: { ...snapshot.pedido },
          contas: snapshot.contas.map((conta) => ({ ...conta })),
          recebimento: snapshot.recebimento ? { ...snapshot.recebimento } : null,
          alocacoes: snapshot.alocacoes.map((alocacao) => ({ ...alocacao })),
          movimentosCaixa: snapshot.movimentosCaixa,
        };
        bloqueado = false;
        throw new Error("Falha intermediaria apos mutacoes financeiras.");
      }

      const resultado: ResultadoRecebimentoCore = {
        recebimento,
        alocacoes: estado.alocacoes.map((alocacao) => ({ ...alocacao })),
        jaExistia: false,
      };
      historico.set(chaveCompleta, resultado);
      bloqueado = false;
      return resultado;
    },
    estado: () => estado,
    falharAposMutacoes: (falhar) => { receberFalhaIntermediaria = falhar; },
  };
  return repositorio;
}

test("centavos valida precisao decimal estrita", () => {
  assert.equal(formatarCentavos(centavosDeDecimal("12.34")), "12.34");
  assert.equal(formatarCentavos(centavosDeDecimal("999999999999.99")), "999999999999.99");
  for (const valor of ["0", "-1", "12.345", "12.1234000005", "1000000000000", "NaN", "1e2", "", 12.34]) {
    assert.throws(() => centavosDeDecimal(valor));
  }
});

test("recebimento parcial cria alocacao e atualiza pedido", async () => {
  const repositorio = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("60.00"), recebidoCentavos: BigInt("0"), status: "aberto" },
      { id: 21, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("40.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  const resultado = await confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "25.50", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:1", usuarioId: 7, origem: "pedido",
  }, repositorio);
  assert.equal(resultado.recebimento.status, "CONFIRMADO");
  assert.equal(formatarCentavos(resultado.recebimento.valorCentavos), "25.50");
  assert.equal(resultado.alocacoes.length, 1);
  assert.equal(formatarCentavos(resultado.alocacoes[0].valorAlocadoCentavos), "25.50");
  assert.equal(formatarCentavos(repositorio.estado().pedido.totalPagoCentavos), "25.50");
  assert.equal(repositorio.estado().movimentosCaixa, 1);
});

test("quitacao total distribui entre varias parcelas", async () => {
  const repositorio = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("60.00"), recebidoCentavos: BigInt("0"), status: "aberto" },
      { id: 21, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("40.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  const resultado = await confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "100.00", formaPagamento: "PIX",
    chaveIdempotencia: "recebimento:2", usuarioId: 7, origem: "pedido",
  }, repositorio);
  assert.equal(resultado.alocacoes.length, 2);
  assert.equal(formatarCentavos(resultado.alocacoes[0].valorAlocadoCentavos), "60.00");
  assert.equal(formatarCentavos(resultado.alocacoes[1].valorAlocadoCentavos), "40.00");
  assert.equal(formatarCentavos(repositorio.estado().pedido.totalPagoCentavos), "100.00");
  assert.equal(repositorio.estado().contas.every((conta) => conta.status === "recebido"), true);
});

test("valor excedente negativo zero invalido pedido cancelado e empresa incompativel sao rejeitados", async () => {
  const base = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "100.01", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:3", usuarioId: 7, origem: "pedido",
  }, base), /saldo pendente|saldo das contas/);
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "-1.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:4", usuarioId: 7, origem: "pedido",
  }, base), /decimal invalido/);
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "0", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:5", usuarioId: 7, origem: "pedido",
  }, base), /positivo/);
  const cancelado = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "cancelado", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "10.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:6", usuarioId: 7, origem: "pedido",
  }, cancelado), /cancelado/);
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 2, pedidoId: 10, valor: "10.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:7", usuarioId: 7, origem: "pedido",
  }, base), /Pedido nao encontrado/);
});

test("conta incompativel com pedido ou empresa e conta sem saldo sao rejeitadas", async () => {
  const repositorio = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 11, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" },
      { id: 21, empresaId: 2, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "10.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:8", usuarioId: 7, origem: "pedido",
  }, repositorio), /contas a receber/);

  const semSaldo = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: centavosDeDecimal("100.00") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: centavosDeDecimal("100.00"), status: "recebido" }],
  );
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "10.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:9", usuarioId: 7, origem: "pedido",
  }, semSaldo), /saldo pendente/);
});

test("idempotencia por empresa chave retorna original e nao duplica", async () => {
  const repositorio = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  const params = {
    empresaId: 1, pedidoId: 10, valor: "20.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:idempotente", usuarioId: 7, origem: "pedido",
  };
  const primeiro = await confirmarRecebimentoPedido(params, repositorio);
  const repetido = await confirmarRecebimentoPedido(params, repositorio);
  assert.equal(primeiro.jaExistia, false);
  assert.equal(repetido.jaExistia, true);
  assert.strictEqual(repetido.recebimento, repositorio.estado().recebimento);
  assert.equal(repetido.alocacoes.length, 1);
  assert.equal(formatarCentavos(repositorio.estado().pedido.totalPagoCentavos), "20.00");
  assert.equal(repositorio.estado().movimentosCaixa, 1);
});

test("mesma chave com valor ou pedido diferente rejeita conflito", async () => {
  const repositorio = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  await confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "20.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:conflito", usuarioId: 7, origem: "pedido",
  }, repositorio);
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "21.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:conflito", usuarioId: 7, origem: "pedido",
  }, repositorio), /Conflito idempotente/);
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 11, valor: "20.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:conflito", usuarioId: 7, origem: "pedido",
  }, repositorio), /Conflito idempotente|Pedido nao encontrado/);
});

test("requisicoes simultaneas same key nao duplicam recebimento", async () => {
  const repositorio = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  const params = {
    empresaId: 1, pedidoId: 10, valor: "30.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:concorrente", usuarioId: 7, origem: "pedido",
  };
  const [a, b] = await Promise.all([
    confirmarRecebimentoPedido(params, repositorio),
    confirmarRecebimentoPedido(params, repositorio),
  ]);
  assert.equal(a.jaExistia === false || b.jaExistia === false, true);
  assert.equal(formatarCentavos(repositorio.estado().pedido.totalPagoCentavos), "30.00");
  assert.equal(repositorio.estado().movimentosCaixa, 1);
});

test("falha intermediaria reverte recebimento alocacoes pedido conta e caixa", async () => {
  const repositorio = criarRepositorioInicial(
    { id: 10, empresaId: 1, status: "aberto", totalCentavos: centavosDeDecimal("100.00"), totalPagoCentavos: BigInt("0") },
    [{ id: 20, empresaId: 1, pedidoId: 10, valorCentavos: centavosDeDecimal("100.00"), recebidoCentavos: BigInt("0"), status: "aberto" }],
  );
  repositorio.falharAposMutacoes(true);
  await assert.rejects(confirmarRecebimentoPedido({
    empresaId: 1, pedidoId: 10, valor: "40.00", formaPagamento: "Dinheiro",
    chaveIdempotencia: "recebimento:rollback", usuarioId: 7, origem: "pedido",
  }, repositorio), /Falha intermediaria/);
  assert.equal(repositorio.estado().recebimento, null);
  assert.equal(repositorio.estado().alocacoes.length, 0);
  assert.equal(formatarCentavos(repositorio.estado().pedido.totalPagoCentavos), "0.00");
  assert.equal(formatarCentavos(repositorio.estado().contas[0].recebidoCentavos), "0.00");
  assert.equal(repositorio.estado().contas[0].status, "aberto");
  assert.equal(repositorio.estado().movimentosCaixa, 0);
});
