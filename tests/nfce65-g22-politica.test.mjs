/**
 * CG-NFCE65 G2.2 — regra de baixa gerencial para dinheiro 100% desmarcado.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  pagamentoPdvSomenteDinheiro,
  vendaDinheiroPadraoGerencialPdv,
} from "../src/lib/pdv-classificacao-fiscal.ts";

test("somente 100% dinheiro desmarcado com F12 ON força venda gerencial", () => {
  assert.equal(pagamentoPdvSomenteDinheiro([{ formaPagamento: "Dinheiro" }]), true);
  assert.equal(pagamentoPdvSomenteDinheiro([
    { formaPagamento: "Dinheiro" },
    { formaPagamento: "PIX" },
  ]), false);
  assert.equal(vendaDinheiroPadraoGerencialPdv({
    f12Ativo: true,
    pagamentos: [{ formaPagamento: "Dinheiro" }],
    classificarVendaComoFiscal: false,
  }), true);
  assert.equal(vendaDinheiroPadraoGerencialPdv({
    f12Ativo: true,
    pagamentos: [{ formaPagamento: "Dinheiro" }],
    classificarVendaComoFiscal: true,
  }), false);
  assert.equal(vendaDinheiroPadraoGerencialPdv({
    f12Ativo: false,
    pagamentos: [{ formaPagamento: "Dinheiro" }],
    classificarVendaComoFiscal: false,
  }), false);
  assert.equal(vendaDinheiroPadraoGerencialPdv({
    f12Ativo: true,
    pagamentos: [{ formaPagamento: "Dinheiro" }, { formaPagamento: "PIX" }],
    classificarVendaComoFiscal: false,
  }), false);
});
