/**
 * CG-NFCE65 G2.3.3 — ordem imutável fiscal → gerencial.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  aplicarPoliticaDinheiroG2,
  classificarRecebimentosG2,
} from "../src/lib/nfce65/composicao-politica-g2.ts";
import { vendaDinheiroPadraoGerencialPdv } from "../src/lib/pdv-classificacao-fiscal.ts";

function porForma(classificados) {
  return Object.fromEntries(classificados.map((item) => [item.formaPagamento, {
    valor: item.valor,
    valorFiscal: item.valorFiscal,
    valorNaoFiscal: item.valorNaoFiscal,
  }]));
}

function conferir(originais, classificados, totalFiscal, totalComercial) {
  assert.equal(classificados.length, originais.length);
  let comercial = 0;
  let fiscal = 0;
  let gerencial = 0;
  for (let i = 0; i < originais.length; i += 1) {
    assert.equal(classificados[i].formaPagamento, originais[i].formaPagamento);
    assert.equal(classificados[i].valor, Number(originais[i].valor).toFixed(2));
    assert.equal(
      (Number(classificados[i].valorFiscal) + Number(classificados[i].valorNaoFiscal)).toFixed(2),
      classificados[i].valor,
    );
    comercial += Number(classificados[i].valor);
    fiscal += Number(classificados[i].valorFiscal);
    gerencial += Number(classificados[i].valorNaoFiscal);
  }
  assert.equal(comercial.toFixed(2), Number(totalComercial).toFixed(2));
  assert.equal(fiscal.toFixed(2), Number(totalFiscal).toFixed(2));
  assert.equal((fiscal + gerencial).toFixed(2), comercial.toFixed(2));
}

function classificarPar(forma, marcado) {
  const dinheiroPrimeiro = [
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: forma, valor: "18.00" },
  ];
  const eletronicoPrimeiro = [
    { formaPagamento: forma, valor: "18.00" },
    { formaPagamento: "Dinheiro", valor: "12.00" },
  ];
  const a = classificarRecebimentosG2(dinheiroPrimeiro, "10.00", { classificarVendaComoFiscal: marcado });
  const b = classificarRecebimentosG2(eletronicoPrimeiro, "10.00", { classificarVendaComoFiscal: marcado });
  conferir(dinheiroPrimeiro, a, "10.00", "30.00");
  conferir(eletronicoPrimeiro, b, "10.00", "30.00");
  assert.deepEqual(porForma(a), porForma(b));
  return porForma(a);
}

test("marcado classifica igual com dinheiro+eletrônico e eletrônico+dinheiro", () => {
  for (const forma of ["PIX", "Cartão de débito", "Cartão de crédito"]) {
    const recs = classificarPar(forma, true);
    assert.equal(recs.Dinheiro.valorFiscal, "10.00");
    assert.equal(recs.Dinheiro.valorNaoFiscal, "2.00");
    assert.equal(recs[forma].valorFiscal, "0.00");
    assert.equal(recs[forma].valorNaoFiscal, "18.00");
  }
});

test("desmarcado classifica igual com dinheiro+eletrônico e eletrônico+dinheiro", () => {
  for (const forma of ["PIX", "Cartão de débito", "Cartão de crédito"]) {
    const recs = classificarPar(forma, false);
    assert.equal(recs.Dinheiro.valorFiscal, "0.00");
    assert.equal(recs.Dinheiro.valorNaoFiscal, "12.00");
    assert.equal(recs[forma].valorFiscal, "10.00");
    assert.equal(recs[forma].valorNaoFiscal, "8.00");
  }
});

test("desmarcado usa dinheiro só para completar a unidade; dinheiro 100% segue o campo", () => {
  const unidadeA = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "PIX", valor: "6.00" },
  ], "10.00", { classificarVendaComoFiscal: false });
  const unidadeB = classificarRecebimentosG2([
    { formaPagamento: "PIX", valor: "6.00" },
    { formaPagamento: "Dinheiro", valor: "4.00" },
  ], "10.00", { classificarVendaComoFiscal: false });
  assert.deepEqual(porForma(unidadeA), porForma(unidadeB));
  assert.equal(porForma(unidadeA).Dinheiro.valorFiscal, "4.00");
  assert.equal(porForma(unidadeA).PIX.valorFiscal, "6.00");

  const parcela = {
    quantidadeFiscal: "1.0000",
    quantidadeNaoFiscal: "2.0000",
    valorFiscal: "10.00",
    valorNaoFiscal: "20.00",
  };
  const off = aplicarPoliticaDinheiroG2({
    pagamentos: [
      { formaPagamento: "PIX", valor: "18.00" },
      { formaPagamento: "Dinheiro", valor: "12.00" },
    ],
    classificarVendaComoFiscal: false,
    quantidade: "3.0000",
    valorTotal: "30.00",
    parcelaPersistida: parcela,
  });
  assert.equal(off.politicaAplicada, "parcela_persistida");
  assert.equal(off.parcela.quantidadeFiscal, "1.0000");

  assert.equal(vendaDinheiroPadraoGerencialPdv({
    f12Ativo: true,
    pagamentos: [{ formaPagamento: "Dinheiro" }],
    classificarVendaComoFiscal: false,
  }), true);
  const dinheiroOn = aplicarPoliticaDinheiroG2({
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
    classificarVendaComoFiscal: true,
    quantidade: "1.0000",
    valorTotal: "10.00",
    parcelaPersistida: {
      quantidadeFiscal: "1.0000",
      quantidadeNaoFiscal: "0.0000",
      valorFiscal: "10.00",
      valorNaoFiscal: "0.00",
    },
  });
  assert.equal(dinheiroOn.politicaAplicada, "checkbox_fiscal");
  assert.equal(dinheiroOn.parcela.quantidadeFiscal, "1.0000");
});
