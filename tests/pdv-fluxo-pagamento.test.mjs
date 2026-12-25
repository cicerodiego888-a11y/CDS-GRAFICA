import assert from "node:assert/strict";
import test from "node:test";
import {
  decidirFluxoRecebimentosAB,
  etapaRecebimentoAtual,
  saldoEtapaRecebimento,
  somarCobertura,
} from "../src/lib/pdv-fluxo-pagamento.ts";

test("venda mista abre Recebimento A e depois Recebimento B", () => {
  const fluxo = decidirFluxoRecebimentosAB("14.90", "2.50", {
    fluxoVendaFiscal: true,
    totalComercial: "17.40",
  });
  assert.equal(fluxo.abrirA, true);
  assert.equal(fluxo.abrirB, true);
  assert.equal(fluxo.mista, true);
  assert.deepEqual(fluxo.ordem, ["A", "B"]);
  assert.equal(fluxo.valorA, "14.90");
  assert.equal(fluxo.valorB, "2.50");
});

test("venda só fiscal abre somente Recebimento A", () => {
  const fluxo = decidirFluxoRecebimentosAB("14.90", "0.00", {
    fluxoVendaFiscal: true,
    totalComercial: "14.90",
  });
  assert.equal(fluxo.somenteA, true);
  assert.deepEqual(fluxo.ordem, ["A"]);
});

test("venda gerencial abre somente Recebimento B", () => {
  const fluxo = decidirFluxoRecebimentosAB("0.00", "17.40", {
    fluxoVendaFiscal: false,
    totalComercial: "17.40",
  });
  assert.equal(fluxo.somenteB, true);
  assert.equal(fluxo.valorB, "17.40");
  assert.deepEqual(fluxo.ordem, ["B"]);
});

test("PIX total cobre A primeiro e deixa B pendente até a cobertura gerencial", () => {
  const fluxo = decidirFluxoRecebimentosAB("14.90", "2.50", {
    fluxoVendaFiscal: true,
    totalComercial: "17.40",
  });
  assert.equal(etapaRecebimentoAtual({ fluxo, cobertoFiscal: "10.00", cobertoNaoFiscal: "0.00" }), "A");
  assert.equal(saldoEtapaRecebimento({
    fluxo,
    etapa: "A",
    cobertoFiscal: "10.00",
    cobertoNaoFiscal: "0.00",
  }), "4.90");
  assert.equal(etapaRecebimentoAtual({ fluxo, cobertoFiscal: "14.90", cobertoNaoFiscal: "0.00" }), "B");
  assert.equal(etapaRecebimentoAtual({ fluxo, cobertoFiscal: "14.90", cobertoNaoFiscal: "2.50" }), "quitada");
});

test("cobertura aceita parcela zerada depois do PIX fiscal", () => {
  assert.equal(somarCobertura(["14.90"]), "14.90");
  assert.equal(somarCobertura(["0.00"]), "0.00");
  assert.equal(somarCobertura(["14.90", "0.00"]), "14.90");
  assert.equal(somarCobertura(["0.00", "2.50"]), "2.50");
});
