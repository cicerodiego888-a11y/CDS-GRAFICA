import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  decidirFluxoRecebimentosAB,
  etapaRecebimentoAtual,
  saldoEtapaRecebimento,
  somarCobertura,
  validarSequenciaRecebimentosAB,
} from "../src/lib/pdv-fluxo-pagamento.ts";
import { expandirCobrancasDivididasPdv, dividirPagamentosFiscalPrimeiro } from "../src/lib/pdv-pagamento-divisao.ts";
import { validarLancamentoPagamento } from "../src/lib/pdv-pagamentos-ui.ts";

const fluxoMisto = decidirFluxoRecebimentosAB("14.90", "2.50", {
  fluxoVendaFiscal: true,
  totalComercial: "17.40",
});

function cobertura(pagamentos) {
  const divididos = dividirPagamentosFiscalPrimeiro(pagamentos, "14.90");
  return {
    fiscal: somarCobertura(divididos.map((item) => item.valorFiscal)),
    gerencial: somarCobertura(divididos.map((item) => item.valorNaoFiscal)),
    cobrancas: expandirCobrancasDivididasPdv(divididos),
  };
}

test("uma única forma quita a parcela fiscal", () => {
  const pagamentos = [{ formaPagamento: "PIX", valor: "14.90" }];
  assert.equal(validarSequenciaRecebimentosAB(pagamentos, "14.90", "2.50").ok, true);
  const atual = cobertura(pagamentos);
  assert.equal(atual.fiscal, "14.90");
  assert.equal(etapaRecebimentoAtual({ fluxo: fluxoMisto, cobertoFiscal: atual.fiscal, cobertoNaoFiscal: "0.00" }), "B");
});

test("duas formas quitam a parcela fiscal", () => {
  const pagamentos = [
    { formaPagamento: "PIX", valor: "5.00" },
    { formaPagamento: "Dinheiro", valor: "9.90" },
  ];
  assert.equal(validarSequenciaRecebimentosAB(pagamentos, "14.90", "2.50").ok, true);
  const atual = cobertura(pagamentos);
  assert.equal(atual.fiscal, "14.90");
  assert.equal(atual.cobrancas[0].parcela, "fiscal");
  assert.equal(atual.cobrancas[1].parcela, "fiscal");
  assert.equal(saldoEtapaRecebimento({
    fluxo: fluxoMisto,
    etapa: "A",
    cobertoFiscal: "5.00",
    cobertoNaoFiscal: "0.00",
  }), "9.90");
});

test("três formas quitam a parcela fiscal", () => {
  const pagamentos = [
    { formaPagamento: "PIX", valor: "4.00" },
    { formaPagamento: "Cartão de débito", valor: "5.90" },
    { formaPagamento: "Dinheiro", valor: "5.00" },
  ];
  assert.equal(validarSequenciaRecebimentosAB(pagamentos, "14.90", "0.00").ok, true);
  assert.equal(cobertura(pagamentos).fiscal, "14.90");
});

test("uma forma quita a parcela gerencial depois do fiscal", () => {
  const pagamentos = [
    { formaPagamento: "PIX", valor: "14.90" },
    { formaPagamento: "Cartão de débito", valor: "2.50" },
  ];
  assert.equal(validarSequenciaRecebimentosAB(pagamentos, "14.90", "2.50").ok, true);
  const atual = cobertura(pagamentos);
  assert.equal(atual.gerencial, "2.50");
  assert.equal(atual.cobrancas[1].parcela, "gerencial");
});

test("duas formas quitam a parcela gerencial", () => {
  const fluxo = decidirFluxoRecebimentosAB("0.00", "17.40", {
    fluxoVendaFiscal: false,
    totalComercial: "17.40",
  });
  const pagamentos = [
    { formaPagamento: "PIX", valor: "10.00" },
    { formaPagamento: "Dinheiro", valor: "7.40" },
  ];
  assert.equal(validarSequenciaRecebimentosAB(pagamentos, fluxo.valorA, fluxo.valorB).ok, true);
  const divididos = dividirPagamentosFiscalPrimeiro(pagamentos, "0.00");
  assert.equal(divididos[0].valorNaoFiscal, "10.00");
  assert.equal(divididos[1].valorNaoFiscal, "7.40");
});

test("exemplo 17,40 usa PIX 5,00, dinheiro 9,90 e débito 2,50", () => {
  const pagamentos = [
    { formaPagamento: "PIX", valor: "5.00" },
    { formaPagamento: "Dinheiro", valor: "9.90" },
    { formaPagamento: "Cartão de débito", valor: "2.50" },
  ];
  assert.equal(validarSequenciaRecebimentosAB(pagamentos, "14.90", "2.50").ok, true);
  const atual = cobertura(pagamentos);
  assert.equal(atual.fiscal, "14.90");
  assert.equal(atual.gerencial, "2.50");
  assert.equal(atual.cobrancas.length, 3);
  assert.equal(atual.cobrancas[0].valor, "5.00");
  assert.equal(atual.cobrancas[1].valor, "9.90");
  assert.equal(atual.cobrancas[2].valor, "2.50");
  assert.equal(atual.cobrancas[2].parcela, "gerencial");
});

test("dinheiro com troco aplica só o saldo da cobrança", () => {
  const dinheiro = validarLancamentoPagamento({
    formaPagamento: "Dinheiro",
    valorInformado: "20,00",
    saldoRestanteCentavos: 990,
  });
  assert.equal(dinheiro.ok, true);
  if (dinheiro.ok) {
    assert.equal(dinheiro.valor, "9.90");
    assert.equal(dinheiro.valorEntregue, "20.00");
  }
});

test("valor acima do saldo da classificação é recusado", () => {
  const acima = validarSequenciaRecebimentosAB(
    [{ formaPagamento: "PIX", valor: "15.00" }],
    "14.90",
    "2.50",
  );
  assert.equal(acima.ok, false);
  const ui = validarLancamentoPagamento({
    formaPagamento: "PIX",
    valorInformado: "15,00",
    saldoRestanteCentavos: 1490,
  });
  assert.equal(ui.ok, false);
  const zero = validarLancamentoPagamento({
    formaPagamento: "PIX",
    valorInformado: "0",
    saldoRestanteCentavos: 1490,
  });
  assert.equal(zero.ok, false);
});

test("não avança para gerencial enquanto houver saldo fiscal", () => {
  assert.equal(etapaRecebimentoAtual({
    fluxo: fluxoMisto,
    cobertoFiscal: "5.00",
    cobertoNaoFiscal: "0.00",
  }), "A");
  const pulo = validarSequenciaRecebimentosAB(
    [
      { formaPagamento: "PIX", valor: "5.00" },
      { formaPagamento: "Cartão de débito", valor: "2.50" },
    ],
    "14.90",
    "2.50",
  );
  assert.equal(pulo.ok, true);
  const coberturaParcial = cobertura([
    { formaPagamento: "PIX", valor: "5.00" },
    { formaPagamento: "Cartão de débito", valor: "2.50" },
  ]);
  assert.equal(coberturaParcial.fiscal, "7.50");
  assert.equal(coberturaParcial.gerencial, "0.00");
});

test("venda somente fiscal e somente gerencial fecham numa classificação", () => {
  assert.equal(validarSequenciaRecebimentosAB([{ valor: "14.90" }], "14.90", "0.00").ok, true);
  assert.equal(validarSequenciaRecebimentosAB([{ valor: "17.40" }], "0.00", "17.40").ok, true);
});

test("UI permite editar o valor da confirmação e reabre a etapa enquanto houver saldo", async () => {
  const ui = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const modal = await readFile(new URL("../src/components/pdv-pagamento.tsx", import.meta.url), "utf8");
  assert.match(modal, /payConfirmValor/);
  assert.match(modal, /Saldo desta cobrança/);
  assert.match(ui, /atualizarValorConfirmacao/);
  assert.match(ui, /O valor não pode ultrapassar o saldo desta cobrança/);
  assert.match(ui, /confirmacaoEmAndamentoRef/);
  assert.match(ui, /setOverlay\("pay"\)/);
  assert.equal(ui.includes("precisa cobrir o valor desta cobrança"), false);
  const cancelar = ui.slice(ui.indexOf("function cancelarConfirmacaoRecebimento"), ui.indexOf("function confirmarRecebimentoAtual"));
  assert.equal(cancelar.includes("setPagamentosRegistrados"), false);
});

test("valores zero ou negativos são recusados", () => {
  assert.equal(validarSequenciaRecebimentosAB([{ valor: "0.00" }], "14.90", "2.50").ok, false);
  assert.equal(validarLancamentoPagamento({
    formaPagamento: "PIX",
    valorInformado: "-1",
    saldoRestanteCentavos: 1490,
  }).ok, false);
});
