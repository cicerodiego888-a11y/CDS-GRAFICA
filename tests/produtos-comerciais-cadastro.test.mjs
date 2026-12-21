import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroProdutoComercial,
  montarDadosProdutoComercial,
  salvarProdutoComercial,
} from "../src/lib/produtos-comerciais-cadastro.ts";

class RepositorioMemoria {
  registros = [];
  movimentacoes = 0;
  proximoId = 1;

  async codigoEmUso(empresaId, codigo, excetoId) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigo === codigo && r.id !== excetoId);
  }

  async codigoBarrasEmUso(empresaId, codigoBarras, excetoId) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigoBarras === codigoBarras && r.id !== excetoId);
  }

  async buscarComercial(empresaId, id) {
    const row = this.registros.find((r) => r.id === id && r.empresaId === empresaId);
    return row ? { id: row.id, produtoRevenda: row.produtoRevenda } : null;
  }

  async criar(empresaId, dados) {
    const id = this.proximoId++;
    this.registros.push({ ...dados, id, empresaId, saldoEstoque: 0 });
    return id;
  }

  async atualizar(empresaId, id, dados) {
    const index = this.registros.findIndex((r) => r.id === id && r.empresaId === empresaId && r.produtoRevenda === true);
    if (index < 0) return false;
    const saldoAnterior = this.registros[index].saldoEstoque;
    this.registros[index] = { ...dados, id, empresaId, saldoEstoque: saldoAnterior };
    return true;
  }
}

function dados(overrides = {}) {
  return {
    codigo: "COM-001",
    codigoBarras: "7891000100015",
    nome: "Caderno universitário 96 folhas",
    categoria: "Cadernos",
    unidadeComercial: "un",
    custoEstimado: "5.50",
    precoVenda: "12.90",
    estoqueMinimo: "10",
    naturezaFiscal: "mercadoria",
    ativo: true,
    ...overrides,
  };
}

test("cria produto comercial com finalidade explícita e sem movimento de estoque", async () => {
  const repo = new RepositorioMemoria();
  const r = await salvarProdutoComercial(repo, { empresaId: 1, dados: dados() });
  assert.equal(r.criado, true);
  assert.equal(repo.registros[0].produtoRevenda, true);
  assert.equal(repo.registros[0].tipo, "produto");
  assert.equal(repo.registros[0].saldoEstoque, 0);
  assert.equal(repo.movimentacoes, 0);
});

test("naturezaFiscal não define a finalidade comercial", () => {
  const mercadoria = montarDadosProdutoComercial(dados({ naturezaFiscal: "mercadoria" }));
  const servico = montarDadosProdutoComercial(dados({ naturezaFiscal: "servico" }));
  assert.equal(mercadoria.produtoRevenda, true);
  assert.equal(servico.produtoRevenda, true);
  assert.equal(mercadoria.naturezaFiscal, "mercadoria");
  assert.equal(servico.naturezaFiscal, "servico");
});

test("tratamento fiscal do PDV é explícito e mantém NULL quando não configurado", () => {
  assert.equal(montarDadosProdutoComercial(dados()).fiscalParaPdv, null);
  assert.equal(montarDadosProdutoComercial(dados({ fiscalParaPdv: "true" })).fiscalParaPdv, true);
  assert.equal(montarDadosProdutoComercial(dados({ fiscalParaPdv: "false" })).fiscalParaPdv, false);
  assert.throws(
    () => montarDadosProdutoComercial(dados({ fiscalParaPdv: "yes" })),
    /Tratamento fiscal no PDV inválido/,
  );
});

test("rejeita nome vazio", () => {
  assert.throws(() => montarDadosProdutoComercial(dados({ nome: " " })), ErroProdutoComercial);
});

test("rejeita código duplicado na empresa", async () => {
  const repo = new RepositorioMemoria();
  await salvarProdutoComercial(repo, { empresaId: 1, dados: dados() });
  await assert.rejects(
    () => salvarProdutoComercial(repo, { empresaId: 1, dados: dados({ nome: "Outro", codigoBarras: null }) }),
    /código interno nesta empresa/,
  );
});

test("bloqueia edição de item que não é comercial", async () => {
  const repo = new RepositorioMemoria();
  repo.registros.push({
    id: 50,
    empresaId: 1,
    codigo: "GRAF-1",
    produtoRevenda: false,
    nome: "Banner",
    saldoEstoque: 0,
  });
  repo.proximoId = 51;
  await assert.rejects(
    () => salvarProdutoComercial(repo, { empresaId: 1, id: 50, dados: dados({ codigo: "GRAF-1" }) }),
    /não é um produto comercial/,
  );
});

test("edita comercial sem alterar saldo", async () => {
  const repo = new RepositorioMemoria();
  const criado = await salvarProdutoComercial(repo, { empresaId: 1, dados: dados() });
  repo.registros[0].saldoEstoque = 17;
  await salvarProdutoComercial(repo, {
    empresaId: 1,
    id: criado.id,
    dados: dados({ nome: "Caderno editado", ativo: false }),
  });
  assert.equal(repo.registros[0].nome, "Caderno editado");
  assert.equal(repo.registros[0].ativo, false);
  assert.equal(repo.registros[0].saldoEstoque, 17);
  assert.equal(repo.movimentacoes, 0);
});

test("persiste classificação fiscal legada no produto comercial", async () => {
  const repo = new RepositorioMemoria();
  await salvarProdutoComercial(repo, {
    empresaId: 1,
    dados: dados({
      ncm: "49011000",
      cfop: "5101",
      cst: "00",
      csosn: "102",
      origemMercadoria: "0",
      cest: "0100100",
      aliquotaIcms: "18",
      aliquotaPis: "1.65",
      aliquotaCofins: "7.60",
    }),
  });
  assert.equal(repo.registros[0].ncm, "49011000");
  assert.equal(repo.registros[0].cfop, "5101");
  assert.equal(repo.registros[0].cst, "00");
  assert.equal(repo.registros[0].csosn, "102");
  assert.equal(repo.registros[0].origemMercadoria, "0");
  assert.equal(repo.registros[0].cest, "0100100");
  assert.equal(repo.registros[0].aliquotaIcms, 18);
  assert.equal(repo.registros[0].aliquotaPis, 1.65);
  assert.equal(repo.registros[0].aliquotaCofins, 7.6);
});
