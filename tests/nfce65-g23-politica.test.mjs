/**
 * CG-NFCE65 G2.3 — misto, complemento em dinheiro e unidade inteira.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  aplicarPoliticaDinheiroG2,
  campoClassificarVendaComoFiscalVisivel,
  classificarRecebimentosG2,
  dinheiroComplementoFiscalG2,
  quantidadeFiscalIntegraG2,
} from "../src/lib/nfce65/composicao-politica-g2.ts";
import { vendaDinheiroPadraoGerencialPdv } from "../src/lib/pdv-classificacao-fiscal.ts";

const parcelaFiscal = {
  quantidadeFiscal: "1.0000",
  quantidadeNaoFiscal: "0.0000",
  valorFiscal: "10.00",
  valorNaoFiscal: "0.00",
};

test("campo fiscal aparece no misto com PIX, débito ou crédito", () => {
  assert.equal(campoClassificarVendaComoFiscalVisivel([
    { formaPagamento: "PIX", valor: "6.00" },
    { formaPagamento: "Dinheiro", valor: "4.00" },
  ]), true);
  assert.equal(campoClassificarVendaComoFiscalVisivel([
    { formaPagamento: "Cartão de débito", valor: "6.00" },
    { formaPagamento: "Dinheiro", valor: "4.00" },
  ]), true);
  assert.equal(campoClassificarVendaComoFiscalVisivel([
    { formaPagamento: "Cartão de crédito", valor: "6.00" },
    { formaPagamento: "Dinheiro", valor: "4.00" },
  ]), true);
});

test("misto marcado usa parcela do estoque; desmarcado preserva a parcela persistida", () => {
  const marcado = aplicarPoliticaDinheiroG2({
    pagamentos: [
      { formaPagamento: "PIX", valor: "6.00" },
      { formaPagamento: "Dinheiro", valor: "4.00" },
    ],
    classificarVendaComoFiscal: true,
    quantidade: "1.0000",
    valorTotal: "10.00",
    parcelaPersistida: parcelaFiscal,
  });
  assert.equal(marcado.politicaAplicada, "checkbox_fiscal");
  assert.equal(marcado.parcela.quantidadeFiscal, "1.0000");
  assert.equal(marcado.lacunaMistoDesmarcado, false);

  const desmarcado = aplicarPoliticaDinheiroG2({
    pagamentos: [
      { formaPagamento: "PIX", valor: "6.00" },
      { formaPagamento: "Dinheiro", valor: "4.00" },
    ],
    classificarVendaComoFiscal: false,
    quantidade: "1.0000",
    valorTotal: "10.00",
    parcelaPersistida: parcelaFiscal,
  });
  assert.equal(desmarcado.politicaAplicada, "parcela_persistida");
  assert.equal(desmarcado.lacunaMistoDesmarcado, true);
  assert.equal(desmarcado.parcela.quantidadeFiscal, "1.0000");
});

test("dinheiro completa a unidade inteira quando o eletrônico não fecha o valor fiscal", () => {
  const pagamentos = [
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "PIX", valor: "6.00" },
  ];
  assert.equal(dinheiroComplementoFiscalG2(pagamentos, "10.00"), "4.00");
  const recs = classificarRecebimentosG2(pagamentos, "10.00");
  assert.equal(recs[0].formaPagamento, "Dinheiro");
  assert.equal(recs[0].valorFiscal, "4.00");
  assert.equal(recs[0].tipoRecebimento, "fiscal");
  assert.equal(recs[1].formaPagamento, "PIX");
  assert.equal(recs[1].valorFiscal, "6.00");
  assert.equal(recs[1].tipoRecebimento, "fiscal");
  assert.equal(quantidadeFiscalIntegraG2("UN", "1.0000"), true);
  assert.equal(quantidadeFiscalIntegraG2("UN", "0.6000"), false);
});

test("eletrônico cobre o fiscal e o dinheiro permanece gerencial", () => {
  const recs = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "Cartão de débito", valor: "18.00" },
  ], "10.00");
  assert.equal(recs[0].valorFiscal, "0.00");
  assert.equal(recs[0].tipoRecebimento, "nao_fiscal");
  assert.equal(recs[1].valorFiscal, "10.00");
  assert.equal(recs[1].valorNaoFiscal, "8.00");
  assert.equal(recs[1].tipoRecebimento, "misto");
  assert.equal(dinheiroComplementoFiscalG2([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "Cartão de débito", valor: "18.00" },
  ], "10.00"), "0.00");
});

test("dinheiro 100% desmarcado continua gerencial", () => {
  assert.equal(vendaDinheiroPadraoGerencialPdv({
    f12Ativo: true,
    pagamentos: [{ formaPagamento: "Dinheiro" }],
    classificarVendaComoFiscal: false,
  }), true);
  const off = aplicarPoliticaDinheiroG2({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
    classificarVendaComoFiscal: false,
    quantidade: "1.0000",
    valorTotal: "10.00",
    parcelaPersistida: parcelaFiscal,
  });
  assert.equal(off.politicaAplicada, "dinheiro_padrao_gerencial");
  assert.equal(off.parcela.quantidadeFiscal, "0.0000");
});
