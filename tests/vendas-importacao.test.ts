import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  calcularSaldoPendentePedido,
  executarImportacaoVenda,
  montarChaveImportacao,
  type RepositorioImportacaoCore,
} from "../src/lib/vendas/core";

function criarRepositorio(params: {
  pedidoStatus?: string;
  empresaId?: number;
  pedidoId?: number;
  total?: number;
  totalPago?: number;
}) {
  const empresaId = params.empresaId ?? 1;
  const pedidoId = params.pedidoId ?? 10;
  let venda: { id: number } | null = null;
  let vendaDados: Record<string, unknown> | null = null;
  let vendaItensDados: Record<string, unknown>[] = [];
  let numero = 1;
  let bloqueado = false;
  const pedido = {
    id: pedidoId,
    empresaId,
    numero: 25,
    clienteId: 7,
    usuarioId: 3,
    origem: "orcamento",
    status: params.pedidoStatus ?? "aberto",
    prazoEntrega: "2026-12-10",
    subtotal: params.total ?? 240,
    desconto: 0,
    acrescimo: 0,
    total: params.total ?? 240,
    totalPago: params.totalPago ?? 0,
    observacoes: "Pedido original",
  };
  const cliente = { nome: "Cliente Teste", documento: "52998224725" };
  const itens = [{
    id: 41,
    itemId: 12,
    codigo: "PAN-A5",
    descricao: "Panfleto A5",
    quantidade: 1000,
    largura: null,
    altura: null,
    unidadeComercial: "un",
    precoUnitario: 0.2,
    desconto: 0,
    total: 200,
    acabamentos: "Corte reto",
    detalheCalculo: { modalidade: "faixa", precoAplicado: 0.2 },
    ncm: "4911.10.10",
    cfop: "5101",
    codigoServico: null,
    naturezaFiscal: "mercadoria",
  }];

  const repositorio: RepositorioImportacaoCore & {
    getVendaDados: () => Record<string, unknown> | null;
    getVendaItensDados: () => Record<string, unknown>[];
  } = {
    lockPedido: async (id, emp) => {
      while (bloqueado) await new Promise((resolve) => setTimeout(resolve, 1));
      bloqueado = true;
      return id === pedidoId && emp === empresaId;
    },
    unlockPedido: () => { bloqueado = false; },
    buscarVendaExistente: async (id, emp) => venda && id === pedidoId && emp === empresaId ? venda : null,
    buscarPedido: async (id, emp) => id === pedidoId && emp === empresaId ? pedido : null,
    buscarCliente: async (id, emp) => id === pedido.clienteId && emp === empresaId ? cliente : null,
    buscarItens: async (id) => id === pedidoId ? itens : [],
    obterProximoNumero: async () => numero++,
    criarVenda: async (dados) => {
      vendaDados = dados;
      venda = { id: 901 };
      return venda;
    },
    criarItensVenda: async (dados) => { vendaItensDados = dados; },
    getVendaDados: () => vendaDados,
    getVendaItensDados: () => vendaItensDados,
  };

  return { repositorio, pedido, itens };
}

test("chave de importacao e saldo parcial sao determinísticos", () => {
  assert.equal(montarChaveImportacao(1, 10), "empresa:1:pedido:10:importacao-venda");
});

test("saldo pendente cobre parcial, quitacao e recebimento superior", () => {
  assert.equal(calcularSaldoPendentePedido({ total: 240, totalPago: 90 }), 150);
  assert.equal(calcularSaldoPendentePedido({ total: 240, totalPago: 240 }), 0);
  assert.throws(() => calcularSaldoPendentePedido({ total: 240, totalPago: 241 }), /recebido excede/);
  assert.throws(() => calcularSaldoPendentePedido({ total: 240, totalPago: 240.001 }), /recebido excede/);
  assert.throws(() => calcularSaldoPendentePedido({ total: -1, totalPago: 0 }), /total do pedido/);
  assert.throws(() => calcularSaldoPendentePedido({ total: 240, totalPago: -1 }), /recebido do pedido/);
});

test("importacao cria uma venda e conserva snapshot parcial sem conta financeira", async () => {
  const { repositorio, pedido } = criarRepositorio({ total: 240, totalPago: 90 });
  const resultado = await executarImportacaoVenda({
    empresaId: 1,
    pedidoId: 10,
    origem: "importacao_manual",
    usuarioId: 3,
  }, repositorio);

  assert.equal(resultado.jaExistia, false);
  assert.equal(resultado.vendaId, 901);
  assert.equal(repositorio.getVendaDados()?.saldoPendenteSnapshot, 150);
  assert.equal(repositorio.getVendaDados()?.totalPagoSnapshot, 90);
  assert.equal(repositorio.getVendaDados()?.chaveImportacao, montarChaveImportacao(1, 10));
  assert.equal(repositorio.getVendaItensDados().length, 1);
  assert.equal(repositorio.getVendaItensDados()[0].descricaoSnapshot, "Panfleto A5");
  assert.equal(pedido.totalPago, 90);
});

test("importacao repetida retorna a venda existente", async () => {
  const { repositorio, pedido, itens } = criarRepositorio({});
  const primeira = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_automatica", usuarioId: 3 }, repositorio);
  pedido.observacoes = "Alteracao posterior";
  itens[0].descricao = "Descricao alterada";
  const segunda = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, repositorio);

  assert.equal(primeira.jaExistia, false);
  assert.equal(segunda.jaExistia, true);
  assert.equal(segunda.vendaId, primeira.vendaId);
  assert.equal(repositorio.getVendaDados()?.pedidoObservacoesSnapshot, "Pedido original");
  assert.equal(repositorio.getVendaItensDados()[0].descricaoSnapshot, "Panfleto A5");
});

test("duas importacoes concorrentes criam uma unica venda", async () => {
  const { repositorio } = criarRepositorio({});
  const [primeira, segunda] = await Promise.all([
    executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_automatica", usuarioId: 3 }, repositorio),
    executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, repositorio),
  ]);

  assert.equal(primeira.vendaId, segunda.vendaId);
  assert.deepEqual([primeira.jaExistia, segunda.jaExistia].sort(), [false, true]);
});

test("pedido cancelado e empresa diferente nao podem ser importados", async () => {
  const cancelado = criarRepositorio({ pedidoStatus: "cancelado" });
  await assert.rejects(
    executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, cancelado.repositorio),
    /cancelado/,
  );

  const outraEmpresa = criarRepositorio({ empresaId: 1 });
  await assert.rejects(
    executarImportacaoVenda({ empresaId: 2, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, outraEmpresa.repositorio),
    /Pedido nao encontrado/,
  );
});

test("origens automatica e manual usam o mesmo nucleo de idempotencia", async () => {
  const { repositorio } = criarRepositorio({});
  const automatico = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_automatica", usuarioId: 3 }, repositorio);
  const manual = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, repositorio);
  assert.equal(automatico.vendaId, manual.vendaId);
  assert.equal(manual.jaExistia, true);
});

test("migration cria venda e venda_itens sem lancamento financeiro", async () => {
  const migration = await readFile(path.resolve(process.cwd(), "src/db/migrations/0003_venda_importacao.sql"), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS vendas/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS venda_itens/);
  assert.match(migration, /vendas_pedido_unico_idx/);
  assert.doesNotMatch(migration, /contas_receber|venda_parcela|movimentos_caixa/i);
});
