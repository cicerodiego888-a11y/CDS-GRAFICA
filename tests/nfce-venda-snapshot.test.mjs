import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  lerSnapshotNfceVenda,
  NfceVendaSnapshotError,
  prepararSnapshotNfceVenda,
} from "../src/lib/nfce-venda-snapshot-core.ts";

const params = { empresaId: 7, vendaId: 31 };

function criarLinha(overrides = {}) {
  return {
    id: 31,
    empresaId: 7,
    numeroVenda: 14,
    pedidoId: 22,
    clienteId: 9,
    statusVenda: "aberta",
    pedidoNumeroSnapshot: 54,
    pedidoOrigemSnapshot: "orcamento",
    pedidoStatusSnapshot: "aberto",
    pedidoStatusAtual: "concluido",
    clienteNomeSnapshot: "Cliente Histórico",
    clienteDocumentoSnapshot: "52998224725",
    subtotalSnapshot: 240,
    descontoSnapshot: 10,
    acrescimoSnapshot: 5,
    totalSnapshot: 235,
    totalPagoSnapshot: 90,
    saldoPendenteSnapshot: 145,
    item: {
      id: 51,
      pedidoItemId: 41,
      itemIdSnapshot: 12,
      codigoSnapshot: "PAN-A5",
      descricaoSnapshot: "Panfleto da venda",
      quantidadeSnapshot: 1000,
      larguraSnapshot: null,
      alturaSnapshot: null,
      unidadeComercialSnapshot: "un",
      precoUnitarioSnapshot: 0.25,
      descontoSnapshot: 10,
      totalSnapshot: 240,
      acabamentosSnapshot: "Corte reto",
      ncmSnapshot: "49111010",
      cfopSnapshot: "5102",
      codigoServicoSnapshot: null,
      naturezaFiscalSnapshot: "mercadoria",
    },
    ...overrides,
  };
}

function criarPedidoAtual(overrides = {}) {
  return {
    id: 22,
    empresaId: 7,
    numero: 54,
    origem: "orcamento",
    clienteId: 9,
    status: "concluido",
    subtotal: 240,
    desconto: 10,
    acrescimo: 5,
    total: 235,
    totalPago: 90,
    itens: [{
      id: 41,
      itemId: 12,
      descricao: "Panfleto da venda",
      quantidade: 1000,
      largura: null,
      altura: null,
      precoUnitario: 0.25,
      desconto: 10,
      total: 240,
      acabamentos: "Corte reto",
    }],
    ...overrides,
  };
}

function criarLeitura({ linhas = [criarLinha()], pedidoAtual = criarPedidoAtual() } = {}) {
  return { linhas, pedidoAtual };
}

test("venda inexistente é rejeitada", async () => {
  await assert.rejects(
    lerSnapshotNfceVenda(params, async () => criarLeitura({ linhas: [], pedidoAtual: null })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "VENDA_NAO_ENCONTRADA",
  );
});

test("venda ativa só fica elegível quando o pedido está concluído", async () => {
  await assert.rejects(
    lerSnapshotNfceVenda(params, async () => criarLeitura({
      linhas: [criarLinha({ pedidoStatusAtual: "pronto" })],
      pedidoAtual: criarPedidoAtual({ status: "pronto" }),
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "VENDA_NAO_FINALIZADA",
  );
});

test("venda concluída produz snapshot tipado a partir dos dados históricos", async () => {
  const result = await lerSnapshotNfceVenda(params, async () => criarLeitura());

  assert.equal(result.vendaId, 31);
  assert.equal(result.numeroVenda, 14);
  assert.equal(result.pedidoId, 22);
  assert.equal(result.pedidoNumero, 54);
  assert.equal(result.pedidoStatusSnapshot, "aberto");
  assert.equal(result.pedidoStatusAtual, "concluido");
  assert.equal(result.clienteNome, "Cliente Histórico");
  assert.equal(result.valores.subtotal, 240);
  assert.equal(result.valores.desconto, 10);
  assert.equal(result.valores.acrescimo, 5);
  assert.equal(result.valores.total, 235);
  assert.equal(result.financeiroNaImportacao.totalPago, 90);
  assert.equal(result.financeiroNaImportacao.saldoPendente, 145);
  assert.deepEqual(result.itens[0], {
    vendaItemId: 51,
    pedidoItemId: 41,
    itemIdSnapshot: 12,
    codigo: "PAN-A5",
    descricao: "Panfleto da venda",
    quantidade: 1000,
    largura: null,
    altura: null,
    unidadeComercial: "un",
    precoUnitario: 0.25,
    desconto: 10,
    total: 240,
    acabamentos: "Corte reto",
    ncm: "49111010",
    cfop: "5102",
    codigoServico: null,
    naturezaFiscal: "mercadoria",
  });
});

test("venda sem linhas históricas não pode alimentar NFC-e", async () => {
  await assert.rejects(
    lerSnapshotNfceVenda(params, async () => criarLeitura({
      linhas: [criarLinha({ item: null })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "SEM_ITENS",
  );
});

test("snapshot é imutável em runtime, inclusive valores e itens", async () => {
  const result = await lerSnapshotNfceVenda(params, async () => criarLeitura());

  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.valores));
  assert.ok(Object.isFrozen(result.itens));
  assert.ok(Object.isFrozen(result.itens[0]));
  assert.throws(() => { result.itens[0].descricao = "Alterado"; }, TypeError);
  assert.throws(() => { result.valores.total = 0; }, TypeError);
});

test("NCM e CFOP ausentes falham sem completar pelo cadastro atual", async () => {
  const cadastroAtual = { ncm: "12345678", cfop: "5102" };
  for (const item of [
    { ...criarLinha().item, ncmSnapshot: null },
    { ...criarLinha().item, cfopSnapshot: " " },
  ]) {
    await assert.rejects(
      lerSnapshotNfceVenda(params, async () => criarLeitura({
        linhas: [criarLinha({ item })],
      })),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "DADO_FISCAL_AUSENTE",
    );
  }
  assert.deepEqual(cadastroAtual, { ncm: "12345678", cfop: "5102" });
});

test("itens sem natureza mercadoria e vendas inativas são rejeitados", async () => {
  await assert.rejects(
    lerSnapshotNfceVenda(params, async () => criarLeitura({
      linhas: [criarLinha({ item: { ...criarLinha().item, naturezaFiscalSnapshot: "servico" } })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "ITEM_NAO_MERCADORIA",
  );
  await assert.rejects(
    lerSnapshotNfceVenda(params, async () => criarLeitura({
      linhas: [criarLinha({ statusVenda: "cancelada" })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "VENDA_INATIVA",
  );
});

test("consulta confere pedido_itens sem consultar cadastro de produto", async () => {
  const source = await readFile(
    new URL("../src/lib/nfce-venda-snapshot.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /\.from\(vendas\)/);
  assert.match(source, /\.leftJoin\(vendaItens/);
  assert.match(source, /\.from\(pedidoItens\)/);
  assert.match(source, /READ ONLY/);
  assert.doesNotMatch(source, /\.(?:from|innerJoin|leftJoin)\(itens\b/);
  assert.doesNotMatch(source, /\.(?:from|innerJoin|leftJoin)\(clientes\b/);
});

test("leitor valida identificadores antes de consultar repositório", async () => {
  let chamadas = 0;
  await assert.rejects(
    lerSnapshotNfceVenda({ empresaId: 0, vendaId: 31 }, async () => {
      chamadas += 1;
      return criarLeitura();
    }),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "IDENTIFICADOR_INVALIDO",
  );
  assert.equal(chamadas, 0);
});

test("pedido divergente é bloqueado sem alterar o snapshot histórico", async () => {
  const linha = criarLinha();
  await assert.rejects(
    prepararSnapshotNfceVenda(params, async () => criarLeitura({
      linhas: [linha],
      pedidoAtual: criarPedidoAtual({
        itens: [{
          ...criarPedidoAtual().itens[0],
          descricao: "Descrição posterior",
        }],
      }),
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "PEDIDO_ALTERADO_APOS_SNAPSHOT",
  );
  assert.equal(linha.item.descricaoSnapshot, "Panfleto da venda");
});

test("alteração posterior no cabeçalho ou inclusão de item bloqueia a preparação", async () => {
  const pedidoBase = criarPedidoAtual();
  for (const pedidoAtual of [
    { ...pedidoBase, desconto: 11 },
    { ...pedidoBase, itens: [...pedidoBase.itens, { ...pedidoBase.itens[0], id: 42 }] },
  ]) {
    await assert.rejects(
      prepararSnapshotNfceVenda(params, async () => criarLeitura({ pedidoAtual })),
      (error) => error instanceof NfceVendaSnapshotError
        && error.codigo === "PEDIDO_ALTERADO_APOS_SNAPSHOT",
    );
  }
});

test("vínculo de item duplicado não satisfaz a comparação um a um", async () => {
  const linha = criarLinha();
  await assert.rejects(
    prepararSnapshotNfceVenda(params, async () => criarLeitura({
      linhas: [
        linha,
        { ...linha, item: { ...linha.item, id: 52 } },
      ],
      pedidoAtual: criarPedidoAtual({
        itens: [
          ...criarPedidoAtual().itens,
          { ...criarPedidoAtual().itens[0], id: 42 },
        ],
      }),
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "PEDIDO_ALTERADO_APOS_SNAPSHOT",
  );
});

test("pagamento pendente, parcial e quitado não altera elegibilidade", async () => {
  for (const [totalPago, estadoEsperado] of [
    [0, "pendente"],
    [100, "parcial"],
    [235, "quitada"],
  ]) {
    const result = await prepararSnapshotNfceVenda(params, async () => criarLeitura({
      pedidoAtual: criarPedidoAtual({ totalPago }),
    }));
    assert.equal(result.situacaoFinanceiraAtual.status, estadoEsperado);
    assert.equal(result.snapshot.vendaId, 31);
    assert.equal(result.snapshot.financeiroNaImportacao.totalPago, 90);
  }
});

test("pagamento acima do total é tratado como inconsistência", async () => {
  await assert.rejects(
    prepararSnapshotNfceVenda(params, async () => criarLeitura({
      pedidoAtual: criarPedidoAtual({ totalPago: 236 }),
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "FINANCEIRO_INCONSISTENTE",
  );
});
