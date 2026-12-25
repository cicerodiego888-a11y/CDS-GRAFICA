/**
 * CG-NFCE65 G2 — política do dinheiro e faixa fiscal, sem banco oficial.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  aplicarPoliticaDinheiroG2,
  campoClassificarVendaComoFiscalVisivel,
  cenarioPagamentoG2,
  classificarRecebimentosG2,
  faixaFiscalPermitidaG2,
  quantidadeFiscalIntegraG2,
} from "../src/lib/nfce65/composicao-politica-g2.ts";

const parcelaFiscal = {
  quantidadeFiscal: "2.0000",
  quantidadeNaoFiscal: "0.0000",
  valorFiscal: "20.00",
  valorNaoFiscal: "0.00",
};

test("faixa fiscal segue mínimo e máximo pelos saldos", () => {
  assert.deepEqual(faixaFiscalPermitidaG2("3.0000", "1.0000", "5.0000"), {
    quantidadeFiscalMin: "0.0000",
    quantidadeFiscalMax: "1.0000",
  });
  assert.deepEqual(faixaFiscalPermitidaG2("3.0000", "10.0000", "0.0000"), {
    quantidadeFiscalMin: "3.0000",
    quantidadeFiscalMax: "3.0000",
  });
  assert.deepEqual(faixaFiscalPermitidaG2("3.0000", "0.0000", "10.0000"), {
    quantidadeFiscalMin: "0.0000",
    quantidadeFiscalMax: "0.0000",
  });
});

test("unidade inteira recusa quantidade fiscal fracionada e KG aceita", () => {
  assert.equal(quantidadeFiscalIntegraG2("UN", "1.0000"), true);
  assert.equal(quantidadeFiscalIntegraG2("UN", "0.5000"), false);
  assert.equal(quantidadeFiscalIntegraG2("KG", "0.5000"), true);
});

test("campo fiscal aparece em dinheiro e em misto com dinheiro", () => {
  assert.equal(campoClassificarVendaComoFiscalVisivel([{ formaPagamento: "Dinheiro", valor: "10.00" }]), true);
  assert.equal(campoClassificarVendaComoFiscalVisivel([
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "PIX", valor: "6.00" },
  ]), true);
  assert.equal(campoClassificarVendaComoFiscalVisivel([{ formaPagamento: "PIX", valor: "10.00" }]), false);
  assert.equal(cenarioPagamentoG2([{ formaPagamento: "Dinheiro", valor: "10.00" }]), "dinheiro_100");
  assert.equal(cenarioPagamentoG2([
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "Cartão de débito", valor: "6.00" },
  ]), "misto_com_dinheiro");
});

test("dinheiro desmarcado força gerencial; marcado preserva parcela; misto desmarcado não inventa regra", () => {
  const dinheiroOff = aplicarPoliticaDinheiroG2({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "20.00" }],
    classificarVendaComoFiscal: false,
    quantidade: "2.0000",
    valorTotal: "20.00",
    parcelaPersistida: parcelaFiscal,
  });
  assert.equal(dinheiroOff.politicaAplicada, "dinheiro_padrao_gerencial");
  assert.equal(dinheiroOff.parcela.quantidadeFiscal, "0.0000");
  assert.equal(dinheiroOff.parcela.valorNaoFiscal, "20.00");

  const dinheiroOn = aplicarPoliticaDinheiroG2({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "20.00" }],
    classificarVendaComoFiscal: true,
    quantidade: "2.0000",
    valorTotal: "20.00",
    parcelaPersistida: parcelaFiscal,
  });
  assert.equal(dinheiroOn.politicaAplicada, "checkbox_fiscal");
  assert.equal(dinheiroOn.parcela.quantidadeFiscal, "2.0000");

  const mistoOff = aplicarPoliticaDinheiroG2({
    pagamentos: [
      { formaPagamento: "Dinheiro", valor: "8.00" },
      { formaPagamento: "PIX", valor: "12.00" },
    ],
    classificarVendaComoFiscal: false,
    quantidade: "2.0000",
    valorTotal: "20.00",
    parcelaPersistida: parcelaFiscal,
  });
  assert.equal(mistoOff.politicaAplicada, "parcela_persistida");
  assert.equal(mistoOff.lacunaMistoDesmarcado, true);
  assert.equal(mistoOff.parcela.quantidadeFiscal, "2.0000");
});

test("recebimentos classificam parcela fiscal sem perder o total comercial", () => {
  const recs = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "PIX", valor: "18.00" },
  ], "10.00");
  assert.equal(recs[0].valorFiscal, "0.00");
  assert.equal(recs[0].tipoRecebimento, "nao_fiscal");
  assert.equal(recs[1].valorFiscal, "10.00");
  assert.equal(recs[1].valorNaoFiscal, "8.00");
  assert.equal(recs[1].tipoRecebimento, "misto");
  const comercial = recs.reduce((acc, item) => acc + Number(item.valor), 0);
  assert.equal(comercial.toFixed(2), "30.00");
});
