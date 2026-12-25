import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  decidirFluxoRecebimentosAB,
  etapaRecebimentoAtual,
  saldoEtapaRecebimento,
} from "../src/lib/pdv-fluxo-pagamento.ts";
import { expandirCobrancasDivididasPdv, dividirPagamentosPdv } from "../src/lib/pdv-pagamento-divisao.ts";

test("venda totalmente fiscal abre somente Recebimento A", () => {
  const fluxo = decidirFluxoRecebimentosAB("18.00", "0.00", {
    fluxoVendaFiscal: true,
    totalComercial: "18.00",
  });
  assert.equal(fluxo.somenteA, true);
  assert.equal(fluxo.abrirB, false);
  assert.deepEqual(fluxo.ordem, ["A"]);
});

test("venda totalmente gerencial abre somente Recebimento B", () => {
  const fluxo = decidirFluxoRecebimentosAB("0.00", "18.00", {
    fluxoVendaFiscal: false,
    totalComercial: "18.00",
  });
  assert.equal(fluxo.somenteB, true);
  assert.equal(fluxo.abrirA, false);
  assert.deepEqual(fluxo.ordem, ["B"]);
});

test("venda mista cobra A e depois B com os valores exatos", () => {
  const fluxo = decidirFluxoRecebimentosAB("18.00", "29.90", {
    fluxoVendaFiscal: true,
    totalComercial: "47.90",
  });
  assert.equal(fluxo.valorA, "18.00");
  assert.equal(fluxo.valorB, "29.90");
  assert.equal(etapaRecebimentoAtual({ fluxo, cobertoFiscal: "0.00", cobertoNaoFiscal: "0.00" }), "A");
  assert.equal(saldoEtapaRecebimento({
    fluxo,
    etapa: "A",
    cobertoFiscal: "0.00",
    cobertoNaoFiscal: "0.00",
  }), "18.00");
  assert.equal(etapaRecebimentoAtual({ fluxo, cobertoFiscal: "18.00", cobertoNaoFiscal: "0.00" }), "B");
  assert.equal(saldoEtapaRecebimento({
    fluxo,
    etapa: "B",
    cobertoFiscal: "18.00",
    cobertoNaoFiscal: "0.00",
  }), "29.90");
});

test("Recebimento A em dinheiro e B em PIX preservam forma e classificação", () => {
  const divididos = dividirPagamentosPdv(
    [
      { formaPagamento: "Dinheiro", valor: "18.00" },
      { formaPagamento: "PIX", valor: "29.90" },
    ],
    "18.00",
    true,
  );
  const cobrancas = expandirCobrancasDivididasPdv(divididos);
  assert.equal(cobrancas[0].formaPagamento, "Dinheiro");
  assert.equal(cobrancas[0].parcela, "fiscal");
  assert.equal(cobrancas[0].valor, "18.00");
  assert.equal(cobrancas[1].formaPagamento, "PIX");
  assert.equal(cobrancas[1].parcela, "gerencial");
  assert.equal(cobrancas[1].valor, "29.90");
});

test("Recebimento A em PIX e B em dinheiro preservam forma e classificação", () => {
  const divididos = dividirPagamentosPdv(
    [
      { formaPagamento: "PIX", valor: "18.00" },
      { formaPagamento: "Dinheiro", valor: "29.90" },
    ],
    "18.00",
    false,
  );
  const cobrancas = expandirCobrancasDivididasPdv(divididos);
  assert.equal(cobrancas[0].formaPagamento, "PIX");
  assert.equal(cobrancas[0].valorFiscal, "18.00");
  assert.equal(cobrancas[1].formaPagamento, "Dinheiro");
  assert.equal(cobrancas[1].valorNaoFiscal, "29.90");
});

test("débito e crédito entram como recebimentos da cobrança A/B", () => {
  const debito = expandirCobrancasDivididasPdv(
    dividirPagamentosPdv([{ formaPagamento: "Cartão de débito", valor: "18.00" }], "18.00"),
  );
  const credito = expandirCobrancasDivididasPdv(
    dividirPagamentosPdv([{ formaPagamento: "Cartão de crédito", valor: "29.90" }], "0.00"),
  );
  assert.equal(debito[0].formaPagamento, "Cartão de débito");
  assert.equal(debito[0].parcela, "fiscal");
  assert.equal(credito[0].formaPagamento, "Cartão de crédito");
  assert.equal(credito[0].parcela, "gerencial");
});

test("UI reproduz seleção, confirmação A, confirmação B e não perde A ao cancelar B", async () => {
  const ui = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const modal = await readFile(new URL("../src/components/pdv-pagamento.tsx", import.meta.url), "utf8");
  assert.match(modal, /Confirmação de Recebimento A/);
  assert.match(modal, /Recebimento A/);
  assert.match(modal, /Valor:/);
  assert.match(modal, /Confirme o Recebimento B/);
  assert.match(modal, /Forma de recebimento/);
  assert.equal(modal.includes("Pagamento Misto"), false);
  assert.match(ui, /abrirConfirmacaoRecebimento/);
  assert.match(ui, /confirmarRecebimentoAtual/);
  assert.match(ui, /cancelarConfirmacaoRecebimento/);
  assert.match(ui, /confirmacaoEmAndamentoRef/);
  assert.match(ui, /pagamentosRegistrados.length > 0 && resultado/);
  assert.match(ui, /setOverlay\("payConfirm"\)/);
  assert.match(ui, /Venda a prazo exige cliente cadastrado/);
});

test("cancelar confirmação não registra o recebimento e duplicidade é bloqueada", async () => {
  const ui = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const cancelar = ui.slice(ui.indexOf("function cancelarConfirmacaoRecebimento"), ui.indexOf("function confirmarRecebimentoAtual"));
  const confirmar = ui.slice(ui.indexOf("function confirmarRecebimentoAtual"), ui.indexOf("function montarPayloadAtual"));
  assert.equal(cancelar.includes("setPagamentosRegistrados"), false);
  assert.match(confirmar, /confirmacaoEmAndamentoRef.current \|\| enviandoVenda/);
  assert.match(confirmar, /confirmacaoEmAndamentoRef.current = true/);
});
