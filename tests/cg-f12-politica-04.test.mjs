/**
 * CG-F12-POLITICA-04 — mensagens neutras de saldo insuficiente no PDV.
 * Sem banco.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { mensagemErroFinalizacaoPdv } from "../src/lib/pdv-ui-finalizacao.ts";

const root = process.cwd();
async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

test("UI aproveita o erro do backend e nunca identifica os livros", async () => {
  const ui = await ler("src/lib/pdv-ui-finalizacao.ts");
  assert.doesNotMatch(ui, /Estoque gerencial insuficiente/);
  assert.doesNotMatch(ui, /Estoque fiscal insuficiente/);

  const backend = "Saldo insuficiente para T1-ITEM. Disponível: 3.0000.";
  assert.equal(mensagemErroFinalizacaoPdv("SALDO_INSUFICIENTE", backend), backend);
  assert.equal(
    mensagemErroFinalizacaoPdv("SALDO_INSUFICIENTE", "Estoque gerencial insuficiente para um ou mais produtos."),
    "Saldo insuficiente.",
  );
  assert.equal(mensagemErroFinalizacaoPdv("SALDO_INSUFICIENTE", ""), "Saldo insuficiente.");
  assert.doesNotMatch(mensagemErroFinalizacaoPdv("SALDO_INSUFICIENTE", backend), /fiscal|gerencial/i);
});

test("baixa posterior informa saldo total, sem saldo isolado de livro", async () => {
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  assert.match(origem, /mensagemSaldoInsuficienteAtual/);
  assert.match(origem, /disponivel\(fiscal\) \+ disponivel\(gerencial\)/);
  assert.doesNotMatch(origem, /Disponível: \$\{formatarDecimal4\(disponivel\(saldo\)\)\}/);
  assert.doesNotMatch(origem, /Saldo fiscal insuficiente/);
  assert.doesNotMatch(origem, /Saldo gerencial insuficiente/);
});
