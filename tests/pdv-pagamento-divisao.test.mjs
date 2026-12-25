import assert from "node:assert/strict";
import test from "node:test";
import {
  dividirPagamentosFiscalPrimeiro,
  dividirPagamentosPdv,
  expandirCobrancasDivididasPdv,
} from "../src/lib/pdv-pagamento-divisao.ts";

test("PIX único cobre o fiscal primeiro e deixa o gerencial no mesmo recebimento", () => {
  const dividido = dividirPagamentosFiscalPrimeiro(
    [{ formaPagamento: "PIX", valor: "17.40" }],
    "14.90",
  );
  assert.deepEqual(dividido, [{
    formaPagamento: "PIX",
    valor: "17.40",
    valorFiscal: "14.90",
    valorNaoFiscal: "2.50",
  }]);
});

test("pagamento parcial quita o fiscal antes de qualquer gerencial", () => {
  const dividido = dividirPagamentosFiscalPrimeiro(
    [
      { formaPagamento: "PIX", valor: "10.00" },
      { formaPagamento: "Cartão de débito", valor: "7.40" },
    ],
    "14.90",
  );
  assert.equal(dividido[0].valorFiscal, "10.00");
  assert.equal(dividido[0].valorNaoFiscal, "0.00");
  assert.equal(dividido[1].valorFiscal, "4.90");
  assert.equal(dividido[1].valorNaoFiscal, "2.50");
});

test("misto desmarcado mantém eletrônico primeiro", () => {
  const dividido = dividirPagamentosPdv(
    [
      { formaPagamento: "Dinheiro", valor: "4.00" },
      { formaPagamento: "PIX", valor: "6.00" },
    ],
    "10.00",
    false,
  );
  assert.equal(dividido[1].valorFiscal, "6.00");
  assert.equal(dividido[0].valorFiscal, "4.00");
});

test("misto desmarcado independe da ordem dos recebimentos", () => {
  const dinheiroPrimeiro = dividirPagamentosPdv(
    [
      { formaPagamento: "Dinheiro", valor: "12.00" },
      { formaPagamento: "PIX", valor: "18.00" },
    ],
    "10.00",
    false,
  );
  const eletronicoPrimeiro = dividirPagamentosPdv(
    [
      { formaPagamento: "PIX", valor: "18.00" },
      { formaPagamento: "Dinheiro", valor: "12.00" },
    ],
    "10.00",
    false,
  );
  assert.equal(dinheiroPrimeiro[0].valorFiscal, "0.00");
  assert.equal(dinheiroPrimeiro[1].valorFiscal, "10.00");
  assert.equal(eletronicoPrimeiro[0].valorFiscal, "10.00");
  assert.equal(eletronicoPrimeiro[1].valorFiscal, "0.00");
});

test("misto marcado usa dinheiro primeiro", () => {
  const dividido = dividirPagamentosPdv(
    [
      { formaPagamento: "PIX", valor: "18.00" },
      { formaPagamento: "Dinheiro", valor: "12.00" },
    ],
    "10.00",
    true,
  );
  assert.equal(dividido[1].valorFiscal, "10.00");
  assert.equal(dividido[0].valorFiscal, "0.00");
});

test("PIX misto vira duas cobranças: fiscal primeiro, gerencial depois", () => {
  const cobrancas = expandirCobrancasDivididasPdv(
    dividirPagamentosFiscalPrimeiro([{ formaPagamento: "PIX", valor: "17.40" }], "14.90"),
  );
  assert.deepEqual(cobrancas, [
    {
      formaPagamento: "PIX",
      valor: "14.90",
      valorFiscal: "14.90",
      valorNaoFiscal: "0.00",
      parcela: "fiscal",
      pagamentoIndice: 0,
    },
    {
      formaPagamento: "PIX",
      valor: "2.50",
      valorFiscal: "0.00",
      valorNaoFiscal: "2.50",
      parcela: "gerencial",
      pagamentoIndice: 0,
    },
  ]);
});

test("total fiscal zero deixa todo o recebimento gerencial", () => {
  const dividido = dividirPagamentosPdv(
    [{ formaPagamento: "Dinheiro", valor: "10.00" }],
    "0.00",
  );
  assert.equal(dividido[0].valorFiscal, "0.00");
  assert.equal(dividido[0].valorNaoFiscal, "10.00");
});
