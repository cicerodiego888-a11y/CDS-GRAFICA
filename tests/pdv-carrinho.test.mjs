import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroPdvCarrinho,
  calcularCarrinhoPdv,
  centavosDePrecoUnitario,
  parseQuantidadeCarrinho,
  statusHttpErroPdvCarrinho,
  subtotalCentavos,
} from "../src/lib/pdv-carrinho.ts";

class RepoMemoria {
  rows = new Map();
  escritas = 0;

  seed(row) {
    this.rows.set(row.id, {
      descricao: null,
      unidadeComercial: "un",
      precoVenda: "10.00",
      ativo: true,
      permiteVendaDireta: true,
      saldoGerencial: null,
      ...row,
    });
  }

  async buscarProdutosPorIds(empresaId, ids) {
    return ids
      .map((id) => this.rows.get(id))
      .filter((r) => r && r.empresaId === empresaId)
      .map((r) => ({ ...r }));
  }
}

function seedBase(repo) {
  repo.seed({
    id: 1,
    empresaId: 1,
    nome: "Caneta",
    descricao: "Caneta azul",
    codigo: "PAP-1",
    produtoRevenda: true,
    tipo: "produto",
    precoVenda: "2.50",
    saldoGerencial: "40.0000",
  });
  repo.seed({
    id: 2,
    empresaId: 1,
    nome: "Banner",
    codigo: "GRAF-1",
    produtoRevenda: false,
    tipo: "produto_grafico",
    precoVenda: "80.00",
    saldoGerencial: "3.0000",
  });
  repo.seed({
    id: 3,
    empresaId: 1,
    nome: "Arte",
    descricao: "Criação de arte",
    codigo: "SRV-1",
    produtoRevenda: false,
    tipo: "servico",
    precoVenda: "100.00",
    unidadeComercial: "serv",
    saldoGerencial: "999", // adapter não deveria, domínio zera
  });
  repo.seed({
    id: 4,
    empresaId: 1,
    nome: "Inativo",
    codigo: "OFF",
    produtoRevenda: true,
    tipo: "produto",
    ativo: false,
    precoVenda: "1.00",
  });
  repo.seed({
    id: 5,
    empresaId: 2,
    nome: "Outra",
    codigo: "X",
    produtoRevenda: true,
    tipo: "produto",
    precoVenda: "9.00",
  });
}

test("produto da papelaria", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  const r = await calcularCarrinhoPdv(repo, {
    empresaId: 1,
    itens: [{ produtoId: 1, quantidade: 2 }],
  });
  assert.equal(r.itens[0].origemCatalogo, "produto_comercial");
  assert.equal(r.itens[0].precoUnitario, "2.50");
  assert.equal(r.itens[0].subtotal, "5.00");
  assert.equal(r.itens[0].saldoGerencial, "40.0000");
  assert.equal(r.total, "5.00");
  assert.equal(repo.escritas, 0);
});

test("produto físico da gráfica", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  const r = await calcularCarrinhoPdv(repo, {
    empresaId: 1,
    itens: [{ produtoId: 2, quantidade: "1" }],
  });
  assert.equal(r.itens[0].origemCatalogo, "produto_grafico");
  assert.equal(r.itens[0].subtotal, "80.00");
});

test("serviço gráfico", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  const r = await calcularCarrinhoPdv(repo, {
    empresaId: 1,
    itens: [{ produtoId: 3, quantidade: 1 }],
  });
  assert.equal(r.itens[0].origemCatalogo, "servico_grafico");
  assert.equal(r.itens[0].precoUnitario, "100.00");
  assert.equal(r.itens[0].descricao, "Criação de arte");
  assert.equal(r.itens[0].saldoGerencial, null);
});

test("insumo rejeitado — id inexistente em itens da empresa", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  await assert.rejects(
    () => calcularCarrinhoPdv(repo, { empresaId: 1, itens: [{ produtoId: 999, quantidade: 1 }] }),
    (e) => e instanceof ErroPdvCarrinho && e.codigo === "PRODUTO_AUSENTE",
  );
  assert.equal(statusHttpErroPdvCarrinho(new ErroPdvCarrinho("PRODUTO_AUSENTE", "x")), 404);
});

test("produto inativo ou não vendável rejeitado", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  await assert.rejects(
    () => calcularCarrinhoPdv(repo, { empresaId: 1, itens: [{ produtoId: 4, quantidade: 1 }] }),
    (e) => e instanceof ErroPdvCarrinho && e.codigo === "PRODUTO_INDISPONIVEL",
  );
  repo.seed({
    id: 6,
    empresaId: 1,
    nome: "Bloq",
    codigo: "B",
    produtoRevenda: false,
    tipo: "servico",
    permiteVendaDireta: false,
    precoVenda: "10.00",
  });
  await assert.rejects(
    () => calcularCarrinhoPdv(repo, { empresaId: 1, itens: [{ produtoId: 6, quantidade: 1 }] }),
    (e) => e instanceof ErroPdvCarrinho && e.codigo === "PRODUTO_INDISPONIVEL",
  );
});

test("serviço calculado sem regra de estoque; saldo null", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  const r = await calcularCarrinhoPdv(repo, {
    empresaId: 1,
    itens: [{ produtoId: 3, quantidade: 2 }],
  });
  assert.equal(r.itens[0].saldoGerencial, null);
  assert.equal(r.total, "200.00");
});

test("preço sempre do banco; manipulação no body ignorada", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  const r = await calcularCarrinhoPdv(repo, {
    empresaId: 1,
    itens: [{
      produtoId: 1,
      quantidade: 1,
      precoUnitario: 0.01,
      preco: 0.01,
      subtotal: 0.01,
      total: 0.01,
      descricao: "hack",
      empresaId: 99,
    }],
  });
  assert.equal(r.itens[0].precoUnitario, "2.50");
  assert.equal(r.itens[0].descricao, "Caneta azul");
  assert.equal(r.total, "2.50");
});

test("quantidade inválida", () => {
  assert.throws(() => parseQuantidadeCarrinho(0), ErroPdvCarrinho);
  assert.throws(() => parseQuantidadeCarrinho(-1), ErroPdvCarrinho);
  assert.throws(() => parseQuantidadeCarrinho("1.12345"), ErroPdvCarrinho);
  assert.throws(() => parseQuantidadeCarrinho("abc"), ErroPdvCarrinho);
});

test("produto inexistente e lista vazia", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  await assert.rejects(
    () => calcularCarrinhoPdv(repo, { empresaId: 1, itens: [] }),
    (e) => e instanceof ErroPdvCarrinho && e.codigo === "CARRINHO_VAZIO",
  );
  await assert.rejects(
    () => calcularCarrinhoPdv(repo, { empresaId: 1, itens: [{ produtoId: 888, quantidade: 1 }] }),
    (e) => e instanceof ErroPdvCarrinho && e.codigo === "PRODUTO_AUSENTE",
  );
});

test("empresa obtida da sessão — não vê produto de outra empresa", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  await assert.rejects(
    () => calcularCarrinhoPdv(repo, { empresaId: 1, itens: [{ produtoId: 5, quantidade: 1 }] }),
    (e) => e instanceof ErroPdvCarrinho && e.codigo === "PRODUTO_AUSENTE",
  );
});

test("subtotais e total geral", async () => {
  const repo = new RepoMemoria();
  seedBase(repo);
  const r = await calcularCarrinhoPdv(repo, {
    empresaId: 1,
    itens: [
      { produtoId: 1, quantidade: 2 },
      { produtoId: 3, quantidade: 1 },
    ],
  });
  assert.equal(r.itens[0].subtotal, "5.00");
  assert.equal(r.itens[1].subtotal, "100.00");
  assert.equal(r.total, "105.00");
});

test("precisão e arredondamento monetário (centavos / qty 4 casas)", () => {
  assert.equal(centavosDePrecoUnitario("1.00"), 100n);
  assert.equal(centavosDePrecoUnitario("0.00"), 0n);
  // 1.00 * 0.3333 = 0.3333 → half-up 0.33
  assert.equal(subtotalCentavos(100n, parseQuantidadeCarrinho("0.3333").numerador), 33n);
  // 10.00 * 2.5 = 25.00
  assert.equal(subtotalCentavos(1000n, parseQuantidadeCarrinho("2.5").numerador), 2500n);
});

test("permissão e empresa da sessão na rota; adapter sem escrita", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const route = readFileSync(resolve("src/app/api/pdv/carrinho/calcular/route.ts"), "utf8");
  assert.match(route, /temPermissao\(sessao,\s*"pdv\.visualizar"\)/);
  assert.match(route, /empresaId:\s*sessao\.empresa\.id/);
  assert.doesNotMatch(route, /empresaId:\s*body/);

  const db = readFileSync(resolve("src/lib/pdv-carrinho-db.ts"), "utf8");
  assert.match(db, /from\(itens\)/);
  assert.ok(!db.includes("from(materiais)"));
  assert.ok(!db.includes(".insert("));
  assert.ok(!db.includes(".update("));
  assert.ok(!db.includes("itens.saldoEstoque"));
  assert.match(db, /estoque_gerencial_saldos/);
});
