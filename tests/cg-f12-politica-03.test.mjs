/**
 * CG-F12-POLITICA-03 — proteção da resposta do operador, mensagens de estoque
 * e lock de numeração na importação. Sem banco.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  mensagemSaldoInsuficienteOperador,
  respostaOperadorFinalizacaoPdv,
} from "../src/lib/pdv-venda-finalizar.ts";

const root = process.cwd();
async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

const resultadoInterno = {
  vendaId: 9,
  numero: 1,
  total: "10.00",
  totalPago: "10.00",
  chaveImportacao: "k",
  idempotencyKey: "i",
  origem: "pdv",
  status: "confirmada",
  fiscalStatus: "pendente",
  fiscalPendencias: [],
  itens: [{
    produtoId: 1,
    codigo: "A",
    descricao: "Item",
    unidade: "un",
    quantidade: "1",
    precoUnitario: "10.00",
    subtotal: "10.00",
    origemCatalogo: "produto_comercial",
    saldoGerencial: "4.0000",
  }],
  recebimentos: [],
  movimentosCaixa: [],
  baixasEstoque: [{
    itemId: 1,
    origemCatalogo: "produto_comercial",
    quantidade: "1.0000",
    livroOrigem: "fiscal",
  }],
  parcelas: { valorFiscal: "6.00", valorNaoFiscal: "4.00" },
  troco: "0.00",
};

test("resposta do operador omite parcelas, livroOrigem e saldoGerencial", () => {
  const operador = respostaOperadorFinalizacaoPdv(resultadoInterno);
  assert.equal("parcelas" in operador, false);
  assert.equal("saldoGerencial" in operador.itens[0], false);
  assert.equal("livroOrigem" in operador.baixasEstoque[0], false);
  assert.equal(operador.baixasEstoque[0].quantidade, "1.0000");
  assert.equal(operador.total, "10.00");
});

test("rota HTTP da finalização usa a resposta protegida do operador", async () => {
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const dominio = await ler("src/lib/pdv-venda-finalizar.ts");
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  assert.match(rota, /respostaOperadorFinalizacaoPdv\(/);
  assert.match(rota, /fiscalPendencias/);
  assert.match(dominio, /respostaOperadorFinalizacaoPdv\(parsed\)/);
  assert.match(db, /JSON\.stringify\(respostaOperadorFinalizacaoPdv\(resultado\)\)/);
  assert.match(db, /parcelas: parcelasCabecalho/);
});

test("mensagens de saldo insuficiente do PDV não nomeiam os livros", async () => {
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  assert.doesNotMatch(origem, /Saldo fiscal insuficiente/);
  assert.doesNotMatch(origem, /Saldo gerencial insuficiente/);
  assert.doesNotMatch(origem, /fiscal \+ gerencial/);
  assert.match(origem, /Saldo insuficiente para \$\{produto\.codigo\}\. Disponível:/);
  assert.equal(
    mensagemSaldoInsuficienteOperador("Saldo gerencial insuficiente para a saída."),
    "Saldo insuficiente.",
  );
  assert.equal(
    mensagemSaldoInsuficienteOperador("Saldo insuficiente para CAD-1. Disponível: 2.0000."),
    "Saldo insuficiente para CAD-1. Disponível: 2.0000.",
  );
});

test("importação de venda usa o mesmo advisory lock de numeração do PDV", async () => {
  const pdv = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const importacao = await ler("src/lib/vendas/importacao.ts");
  const chave = /pg_advisory_xact_lock\(hashtext\('cg-f12-venda-numero'\), \$\{(?:dados\.)?empresaId\}\)/;
  assert.match(pdv, chave);
  assert.match(importacao, chave);
});
