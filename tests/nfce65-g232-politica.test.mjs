/**
 * CG-NFCE65 G2.3.2 — composição dos pagamentos no misto marcado e desmarcado.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  aplicarPoliticaDinheiroG2,
  classificarRecebimentosG2,
} from "../src/lib/nfce65/composicao-politica-g2.ts";
import { vendaDinheiroPadraoGerencialPdv } from "../src/lib/pdv-classificacao-fiscal.ts";

function conferir(originais, classificados, totalFiscal, totalComercial) {
  assert.equal(classificados.length, originais.length);
  let comercial = 0;
  let fiscal = 0;
  let gerencial = 0;
  for (let i = 0; i < originais.length; i += 1) {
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

test("marcado classifica dinheiro, PIX, débito e crédito na ordem original", () => {
  const pix = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "PIX", valor: "18.00" },
  ], "10.00", { classificarVendaComoFiscal: true });
  assert.equal(pix[0].valorFiscal, "10.00");
  assert.equal(pix[0].valorNaoFiscal, "2.00");
  assert.equal(pix[1].valorFiscal, "0.00");
  conferir([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "PIX", valor: "18.00" },
  ], pix, "10.00", "30.00");

  const debito = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "Cartão de débito", valor: "18.00" },
  ], "10.00", { classificarVendaComoFiscal: true });
  assert.equal(debito[0].valorFiscal, "10.00");
  assert.equal(debito[1].tipoRecebimento, "nao_fiscal");

  const credito = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "Cartão de crédito", valor: "6.00" },
  ], "10.00", { classificarVendaComoFiscal: true });
  assert.equal(credito[0].valorFiscal, "4.00");
  assert.equal(credito[1].valorFiscal, "6.00");
  conferir([
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "Cartão de crédito", valor: "6.00" },
  ], credito, "10.00", "10.00");
});

test("desmarcado usa eletrônico primeiro e dinheiro só completa a unidade", () => {
  const parcial = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "PIX", valor: "18.00" },
  ], "10.00", { classificarVendaComoFiscal: false });
  assert.equal(parcial[0].valorFiscal, "0.00");
  assert.equal(parcial[0].tipoRecebimento, "nao_fiscal");
  assert.equal(parcial[1].valorFiscal, "10.00");
  assert.equal(parcial[1].valorNaoFiscal, "8.00");
  conferir([
    { formaPagamento: "Dinheiro", valor: "12.00" },
    { formaPagamento: "PIX", valor: "18.00" },
  ], parcial, "10.00", "30.00");

  const unidade = classificarRecebimentosG2([
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "PIX", valor: "6.00" },
  ], "10.00", { classificarVendaComoFiscal: false });
  assert.equal(unidade[0].valorFiscal, "4.00");
  assert.equal(unidade[1].valorFiscal, "6.00");
  conferir([
    { formaPagamento: "Dinheiro", valor: "4.00" },
    { formaPagamento: "PIX", valor: "6.00" },
  ], unidade, "10.00", "10.00");
});

test("misto desmarcado preserva a parcela da Etapa G; dinheiro 100% segue o campo", () => {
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
