/**
 * CG-NFCE65 G2.1 — validação da escolha fiscal no backend do PDV.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroPdvFinalizacao,
  validarClassificarVendaComoFiscalPdv,
} from "../src/lib/pdv-venda-finalizar.ts";
import { pagamentoPdvTemDinheiro } from "../src/lib/pdv-classificacao-fiscal.ts";

test("padrão ausente permanece desmarcado", () => {
  assert.equal(validarClassificarVendaComoFiscalPdv(undefined, [{ formaPagamento: "Dinheiro" }]), false);
  assert.equal(validarClassificarVendaComoFiscalPdv(false, [{ formaPagamento: "Dinheiro" }]), false);
});

test("marcado é aceito em dinheiro 100% e em misto com dinheiro", () => {
  assert.equal(validarClassificarVendaComoFiscalPdv(true, [{ formaPagamento: "Dinheiro" }]), true);
  assert.equal(
    validarClassificarVendaComoFiscalPdv(true, [
      { formaPagamento: "Dinheiro" },
      { formaPagamento: "PIX" },
    ]),
    true,
  );
  assert.equal(pagamentoPdvTemDinheiro([{ formaPagamento: "Dinheiro" }, { formaPagamento: "PIX" }]), true);
});

test("marcado sem dinheiro e valor inválido são recusados", () => {
  assert.throws(
    () => validarClassificarVendaComoFiscalPdv(true, [{ formaPagamento: "PIX" }]),
    (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === "CLASSIFICACAO_FISCAL_INDISPONIVEL",
  );
  assert.throws(
    () => validarClassificarVendaComoFiscalPdv("sim", [{ formaPagamento: "Dinheiro" }]),
    (erro) => erro instanceof ErroPdvFinalizacao && erro.codigo === "CLASSIFICACAO_FISCAL_INVALIDA",
  );
});
