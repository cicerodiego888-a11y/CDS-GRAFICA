import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  comprovanteExpoeClassificacaoInterna,
  linhasPagamentoComprovante,
  somaPagamentosComprovante,
  textoComprovanteComercial,
} from "../src/lib/pdv-comprovante.ts";

const itensMistos = [
  { produtoId: 1, quantidade: "1.0000", descricao: "Grampeador pequeno para 20 folhas", subtotal: "14.90" },
  { produtoId: 2, quantidade: "1.0000", descricao: "Clips metálicos nº 2, pacote com 100", subtotal: "2.50" },
];

function comprovante(recebimentos, extra = {}) {
  return textoComprovanteComercial({
    empresaNome: "GRAFICA JS",
    numero: 6,
    tipoVenda: "BALCÃO",
    clienteNome: "Consumidor final",
    itens: extra.itens ?? itensMistos,
    total: extra.total ?? "17.40",
    recebimentos,
    troco: extra.troco,
  });
}

test("venda somente fiscal mostra forma e valor sem classificação interna", () => {
  const texto = comprovante(
    [{ id: 1, formaPagamento: "Cartão de débito", valor: "14.90", parcela: "fiscal" }],
    {
      itens: [itensMistos[0]],
      total: "14.90",
    },
  );
  assert.match(texto, /Cartão de débito R\$\s*14,90/);
  assert.equal(comprovanteExpoeClassificacaoInterna(texto), false);
  assert.equal(somaPagamentosComprovante([{ valor: "14.90" }]), "14.90");
});

test("venda somente gerencial mostra forma e valor sem classificação interna", () => {
  const texto = comprovante(
    [{ id: 1, formaPagamento: "PIX", valor: "2.50", parcela: "gerencial" }],
    {
      itens: [itensMistos[1]],
      total: "2.50",
    },
  );
  assert.match(texto, /PIX R\$\s*2,50/);
  assert.equal(comprovanteExpoeClassificacaoInterna(texto), false);
});

test("venda mista com a mesma forma mantém os dois valores separados", () => {
  const recebimentos = [
    { id: 1, formaPagamento: "Cartão de débito", valor: "14.90", parcela: "fiscal" },
    { id: 2, formaPagamento: "Cartão de débito", valor: "2.50", parcela: "gerencial" },
  ];
  const linhas = linhasPagamentoComprovante(recebimentos);
  assert.equal(linhas.length, 2);
  assert.equal(linhas[0].formaPagamento, "Cartão de débito");
  assert.equal(linhas[0].valor, "14.90");
  assert.equal(linhas[1].formaPagamento, "Cartão de débito");
  assert.equal(linhas[1].valor, "2.50");
  const texto = comprovante(recebimentos);
  assert.match(texto, /CDS GRÁFICA/);
  assert.match(texto, /GRAFICA JS/);
  assert.match(texto, /Venda nº 000006/);
  assert.match(texto, /BALCÃO/);
  assert.match(texto, /Cliente: Consumidor final/);
  assert.match(texto, /1 x Grampeador pequeno para 20 folhas/);
  assert.match(texto, /1 x Clips metálicos nº 2, pacote com 100/);
  assert.match(texto, /TOTAL R\$\s*17,40/);
  assert.match(texto, /Obrigado pela preferência!/);
  assert.equal(comprovanteExpoeClassificacaoInterna(texto), false);
  assert.equal(somaPagamentosComprovante(recebimentos), "17.40");
});

test("venda mista com formas diferentes não agrupa os valores", () => {
  const recebimentos = [
    { id: 1, formaPagamento: "PIX", valor: "14.90", parcela: "fiscal" },
    { id: 2, formaPagamento: "Dinheiro", valor: "2.50", parcela: "gerencial" },
  ];
  const texto = comprovante(recebimentos);
  assert.match(texto, /PIX R\$\s*14,90/);
  assert.match(texto, /Dinheiro R\$\s*2,50/);
  assert.equal(texto.includes("PIX R$ 17,40"), false);
  assert.equal(comprovanteExpoeClassificacaoInterna(texto), false);
  assert.equal(somaPagamentosComprovante(recebimentos), "17.40");
});

test("dinheiro com troco soma o valor comercial e exibe o troco", () => {
  const recebimentos = [{ id: 1, formaPagamento: "Dinheiro", valor: "17.40" }];
  const texto = comprovante(recebimentos, { troco: "2.60" });
  assert.match(texto, /Dinheiro R\$\s*17,40/);
  assert.match(texto, /Troco R\$\s*2,60/);
  assert.equal(somaPagamentosComprovante(recebimentos), "17.40");
  assert.equal(comprovanteExpoeClassificacaoInterna(texto), false);
});

test("PIX, débito e crédito aparecem com forma e valor", () => {
  for (const forma of ["PIX", "Cartão de débito", "Cartão de crédito"]) {
    const texto = comprovante([{ id: 1, formaPagamento: forma, valor: "17.40" }]);
    assert.match(texto, new RegExp(`${forma} R\\$\\s*17,40`));
    assert.equal(comprovanteExpoeClassificacaoInterna(texto), false);
  }
});

test("A Prazo aparece no comprovante sem classificação interna", () => {
  const texto = comprovante([{ id: 1, formaPagamento: "A Prazo", valor: "17.40", parcela: "fiscal" }]);
  assert.match(texto, /A Prazo R\$\s*17,40/);
  assert.equal(comprovanteExpoeClassificacaoInterna(texto), false);
});

test("comprovante do PDV não apresenta classificação fiscal ou gerencial", async () => {
  const ui = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const comprovanteUi = await readFile(new URL("../src/components/pdv-comprovante.tsx", import.meta.url), "utf8");
  const confirmacao = await readFile(new URL("../src/components/pdv-pagamento.tsx", import.meta.url), "utf8");
  assert.match(ui, /ComprovanteVendaPdv/);
  assert.equal(ui.includes("· ${rec.parcela}"), false);
  assert.equal(comprovanteUi.includes("parcela"), false);
  assert.equal(/documento fiscal não emitido/i.test(ui), false);
  assert.equal(/documento fiscal não emitido/i.test(comprovanteUi), false);
  assert.equal(/documento fiscal não emitido/i.test(confirmacao), false);
  assert.equal(confirmacao.includes("rec.parcela"), false);
  assert.match(comprovanteUi, /Obrigado pela preferência!/);
});
