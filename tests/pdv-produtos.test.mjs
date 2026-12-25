import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroPdvProdutos,
  PDV_PRODUTOS_LIMITE_MAX,
  classificarItemParaPdv,
  itemElegivelPdv,
  listarProdutosPdv,
  mapearProdutoPdv,
  validarPaginacaoPdv,
} from "../src/lib/pdv-produtos.ts";

class RepoMemoria {
  rows = [];

  seed(row) {
    this.rows.push({
      descricao: null,
      codigoBarras: null,
      unidadeComercial: "un",
      precoVenda: 10,
      ativo: true,
      permiteVendaDireta: true,
      saldoGerencial: null,
      ...row,
    });
  }

  async listar({ empresaId, busca, pagina, limite }) {
    let filtrados = this.rows.filter((r) => r.empresaId === empresaId);
    filtrados = filtrados.filter((r) => itemElegivelPdv(r));
    if (busca) {
      const q = busca.toLowerCase();
      filtrados = filtrados.filter((r) =>
        [r.nome, r.descricao, r.codigo, r.codigoBarras]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    }
    filtrados.sort((a, b) => a.nome.localeCompare(b.nome) || a.id - b.id);
    const total = filtrados.length;
    const start = (pagina - 1) * limite;
    return { itens: filtrados.slice(start, start + limite), total };
  }
}

function seedPadrao(repo) {
  repo.seed({
    id: 1,
    empresaId: 1,
    nome: "Caneta Azul",
    descricao: "Caneta esferográfica azul",
    codigo: "PAP-001",
    codigoBarras: "7891000100103",
    produtoRevenda: true,
    tipo: "produto",
    precoVenda: 2.5,
    saldoGerencial: 40,
  });
  repo.seed({
    id: 2,
    empresaId: 1,
    nome: "Banner Lona",
    descricao: "Banner impresso 1x2",
    codigo: "GRAF-10",
    produtoRevenda: false,
    tipo: "produto_grafico",
    precoVenda: 80,
    saldoGerencial: 5,
  });
  repo.seed({
    id: 3,
    empresaId: 1,
    nome: "Arte Digital",
    codigo: "SRV-01",
    produtoRevenda: false,
    tipo: "servico",
    precoVenda: 100,
  });
  repo.seed({
    id: 4,
    empresaId: 1,
    nome: "Caderno Inativo",
    codigo: "PAP-OFF",
    produtoRevenda: true,
    tipo: "produto",
    ativo: false,
  });
  repo.seed({
    id: 5,
    empresaId: 2,
    nome: "Outra Empresa",
    codigo: "PAP-X",
    produtoRevenda: true,
    tipo: "produto",
  });
}

test("classificação: papelaria, gráfica física e serviço", () => {
  assert.equal(classificarItemParaPdv({ produtoRevenda: true, tipo: "produto" }), "produto_comercial");
  assert.equal(
    classificarItemParaPdv({ produtoRevenda: false, tipo: "produto_grafico" }),
    "produto_grafico",
  );
  assert.equal(classificarItemParaPdv({ produtoRevenda: false, tipo: "servico" }), "servico_grafico");
  assert.equal(
    classificarItemParaPdv({ produtoRevenda: false, tipo: "servico_impressao" }),
    "servico_grafico",
  );
});

test("insumos (materiais) são excluídos — classificação só sobre itens", () => {
  // Insumos = tabela `materiais` (grupo gerencial insumo). A consulta PDV não os lista.
  assert.equal(
    classificarItemParaPdv({ produtoRevenda: false, tipo: "material" }),
    "produto_grafico",
  );
  assert.ok(itemElegivelPdv({
    ativo: true,
    permiteVendaDireta: true,
    produtoRevenda: false,
    tipo: "servico",
  }));
});

test("busca por descrição", async () => {
  const repo = new RepoMemoria();
  seedPadrao(repo);
  const r = await listarProdutosPdv(repo, { empresaId: 1, busca: "esferográfica" });
  assert.equal(r.dados.length, 1);
  assert.equal(r.dados[0].codigo, "PAP-001");
});

test("busca por código/GTIN (codigo_barras)", async () => {
  const repo = new RepoMemoria();
  seedPadrao(repo);
  const porCodigo = await listarProdutosPdv(repo, { empresaId: 1, busca: "GRAF-10" });
  assert.equal(porCodigo.dados.length, 1);
  assert.equal(porCodigo.dados[0].origemCatalogo, "produto_grafico");

  const porGtin = await listarProdutosPdv(repo, { empresaId: 1, busca: "7891000100103" });
  assert.equal(porGtin.dados.length, 1);
  assert.equal(porGtin.dados[0].gtin, "7891000100103");
});

test("produto ativo disponível; inativo não aparece", async () => {
  const repo = new RepoMemoria();
  seedPadrao(repo);
  const r = await listarProdutosPdv(repo, { empresaId: 1 });
  const codigos = r.dados.map((p) => p.codigo);
  assert.ok(codigos.includes("PAP-001"));
  assert.ok(codigos.includes("GRAF-10"));
  assert.ok(!codigos.includes("PAP-OFF"));
});

test("papelaria, gráfica física e serviço gráfico incluídos", async () => {
  const repo = new RepoMemoria();
  seedPadrao(repo);
  const r = await listarProdutosPdv(repo, { empresaId: 1 });
  assert.ok(r.dados.some((p) => p.origemCatalogo === "produto_comercial"));
  assert.ok(r.dados.some((p) => p.origemCatalogo === "produto_grafico"));
  const srv = r.dados.find((p) => p.codigo === "SRV-01");
  assert.ok(srv);
  assert.equal(srv.origemCatalogo, "servico_grafico");
  assert.equal(srv.precoVenda, 100);
  assert.equal(srv.disponibilidadeFisica, null);
  assert.equal("saldoGerencial" in srv, false);
  assert.equal("saldoFiscalDisponivel" in srv, false);
  assert.equal("saldoGerencialDisponivel" in srv, false);
});

test("serviço gráfico: preço real; saldo nunca fictício", () => {
  const mapped = mapearProdutoPdv({
    id: 9,
    nome: "Arte",
    descricao: "Criação de arte",
    codigo: "S",
    codigoBarras: null,
    unidadeComercial: "serv",
    precoVenda: 150.75,
    produtoRevenda: false,
    tipo: "servico",
    ativo: true,
    permiteVendaDireta: true,
    saldoGerencial: 99, // mesmo que o adapter trouxesse valor, domínio zera
  });
  assert.ok(mapped);
  assert.equal(mapped.origemCatalogo, "servico_grafico");
  assert.equal(mapped.precoVenda, 150.75);
  assert.equal(mapped.descricao, "Criação de arte");
  assert.equal(mapped.disponibilidadeFisica, null);
  assert.equal("saldoGerencial" in mapped, false);
});

test("serviço inativo ou não vendável excluído", async () => {
  const repo = new RepoMemoria();
  repo.seed({
    id: 30,
    empresaId: 1,
    nome: "Srv Off",
    codigo: "SRV-OFF",
    produtoRevenda: false,
    tipo: "servico",
    ativo: false,
    precoVenda: 10,
  });
  repo.seed({
    id: 31,
    empresaId: 1,
    nome: "Srv Bloqueado",
    codigo: "SRV-BLOQ",
    produtoRevenda: false,
    tipo: "servico_impressao",
    permiteVendaDireta: false,
    precoVenda: 20,
  });
  const r = await listarProdutosPdv(repo, { empresaId: 1 });
  assert.ok(!r.dados.some((p) => p.codigo === "SRV-OFF"));
  assert.ok(!r.dados.some((p) => p.codigo === "SRV-BLOQ"));
});

test("paginação e limite máximo", () => {
  assert.equal(validarPaginacaoPdv({}).limite, 20);
  assert.equal(validarPaginacaoPdv({ limite: "50" }).limite, 50);
  assert.throws(
    () => validarPaginacaoPdv({ limite: String(PDV_PRODUTOS_LIMITE_MAX + 1) }),
    (e) => e instanceof ErroPdvProdutos && e.codigo === "LIMITE_INVALIDO",
  );
});

test("paginação corta resultados", async () => {
  const repo = new RepoMemoria();
  for (let i = 1; i <= 5; i += 1) {
    repo.seed({
      id: i,
      empresaId: 1,
      nome: `Item ${i}`,
      codigo: `C${i}`,
      produtoRevenda: true,
      tipo: "produto",
    });
  }
  const p1 = await listarProdutosPdv(repo, { empresaId: 1, pagina: 1, limite: 2 });
  assert.equal(p1.dados.length, 2);
  assert.equal(p1.total, 5);
  const p3 = await listarProdutosPdv(repo, { empresaId: 1, pagina: 3, limite: 2 });
  assert.equal(p3.dados.length, 1);
});

test("empresa obtida da sessão — repo só vê empresaId informado", async () => {
  const repo = new RepoMemoria();
  seedPadrao(repo);
  const r = await listarProdutosPdv(repo, { empresaId: 1 });
  assert.ok(r.dados.every((p) => p.id !== 5));
  const outra = await listarProdutosPdv(repo, { empresaId: 2 });
  assert.equal(outra.dados.length, 1);
  assert.equal(outra.dados[0].codigo, "PAP-X");
});

test("API do PDV entrega somente disponibilidade total, sem saldos separados", async () => {
  const repo = new RepoMemoria();
  repo.seed({
    id: 1,
    empresaId: 1,
    nome: "Caneta Azul",
    descricao: "Caneta esferográfica azul",
    codigo: "PAP-001",
    produtoRevenda: true,
    tipo: "produto",
    precoVenda: 2.5,
    saldoGerencial: 40,
    saldoFiscalDisponivel: 3,
    saldoGerencialDisponivel: 7,
  });
  const r = await listarProdutosPdv(repo, { empresaId: 1, busca: "Caneta" });
  assert.equal(r.dados[0].disponibilidadeFisica, 10);
  assert.equal(r.dados[0].precoVenda, 2.5);
  assert.equal("saldoGerencial" in r.dados[0], false);
  assert.equal("saldoFiscalDisponivel" in r.dados[0], false);
  assert.equal("saldoGerencialDisponivel" in r.dados[0], false);
});

test("permissão e empresa da sessão na rota", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const route = readFileSync(resolve("src/app/api/pdv/produtos/route.ts"), "utf8");
  assert.match(route, /temPermissao\(sessao,\s*"pdv\.visualizar"\)/);
  assert.match(route, /empresaId:\s*sessao\.empresa\.id/);
  assert.doesNotMatch(route, /empresaId:\s*params/);
});

test("adapter SQL exclui insumos (só tabela itens)", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const db = readFileSync(resolve("src/lib/pdv-produtos-db.ts"), "utf8");
  assert.match(db, /from\(itens\)/);
  assert.ok(!db.includes("from(materiais)"));
  assert.ok(!db.includes("itens.saldoEstoque"));
  assert.match(db, /estoque_gerencial_saldos/);
});
