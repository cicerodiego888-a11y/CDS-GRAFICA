import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("movimentarEstoqueAction e receberCompraAction nao escrevem em materiais.saldo", async () => {
  const codigo = await readFile(new URL("../src/app/(app)/estoque/actions.ts", import.meta.url), "utf8");
  assert.match(codigo, /entrarMateriaPrimaComplementar/);
  assert.match(codigo, /sairMateriaPrima/);
  assert.match(codigo, /ajustarMateriaPrima/);
  assert.match(codigo, /inventariarMateriaPrima/);
  assert.match(codigo, /receberCompraMateriais/);
  assert.match(codigo, /repositorioEstoqueTx/);
  assert.match(codigo, /repositorioCompraTx/);
  assert.equal(/materiais\)\.set\(\{\s*saldo/.test(codigo), false);
  assert.equal(/update\(materiais\)\.set\(\{[^}]*saldo/.test(codigo), false);
  const blocoMovimentar = codigo.slice(codigo.indexOf("export async function movimentarEstoqueAction"), codigo.indexOf("export async function salvarFornecedorAction"));
  const blocoReceber = codigo.slice(codigo.indexOf("export async function receberCompraAction"));
  assert.equal(blocoMovimentar.includes("movimentacoesEstoque"), false);
  assert.equal(blocoReceber.includes("materiais"), false);
  assert.equal(blocoReceber.includes("movimentacoesEstoque"), false);
});

test("telas exigem contexto e chave nas operacoes integradas", async () => {
  const estoque = await readFile(new URL("../src/app/(app)/estoque/page.tsx", import.meta.url), "utf8");
  assert.match(estoque, /name="contexto"/);
  assert.match(estoque, /name="chaveIdempotencia"/);
  assert.match(estoque, /Fiscal/);
  assert.match(estoque, /Gerencial/);
  const compras = await readFile(new URL("../src/app/(app)/compras/page.tsx", import.meta.url), "utf8");
  assert.match(compras, /name="contexto"/);
  assert.match(compras, /name="chaveIdempotencia"/);
  assert.match(compras, /compra:\$\{c\.id\}:receber/);
});

test("cadastro de material legado permanece fora desta sprint", async () => {
  const codigo = await readFile(new URL("../src/app/(app)/estoque/actions.ts", import.meta.url), "utf8");
  const bloco = codigo.slice(codigo.indexOf("export async function salvarMaterialAction"), codigo.indexOf("export async function movimentarEstoqueAction"));
  assert.match(bloco, /saldoInicial/);
  assert.match(bloco, /saldo: saldoInicial/);
});

test("migrations 0011 e 0012 nao foram alteradas nesta sprint", async () => {
  const m11 = await readFile(new URL("../src/db/migrations/0011_estoque_contrato_operacional.sql", import.meta.url), "utf8");
  const m12 = await readFile(new URL("../src/db/migrations/0012_estoque_movimentacoes_custo.sql", import.meta.url), "utf8");
  assert.match(m11, /estoque_saldos/);
  assert.match(m12, /entrada_complementar/);
  assert.match(m12, /chave_recebimento/);
});
