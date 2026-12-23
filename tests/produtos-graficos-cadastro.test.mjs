import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroProdutoGrafico,
  montarDadosProdutoGrafico,
  salvarProdutoGrafico,
} from "../src/lib/produtos-graficos-cadastro.ts";

class RepositorioMemoria {
  registros = [];
  movimentacoes = 0;
  proximoId = 1;

  async codigoEmUso(empresaId, codigo, excetoId) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigo === codigo && r.id !== excetoId);
  }

  async codigoBarrasEmUso() {
    return false;
  }

  async buscarGrafico(empresaId, id) {
    const row = this.registros.find((r) => r.id === id && r.empresaId === empresaId);
    return row ? { id: row.id, produtoRevenda: row.produtoRevenda, tipo: row.tipo } : null;
  }

  async criar(empresaId, dados) {
    const id = this.proximoId++;
    this.registros.push({ ...dados, id, empresaId, saldoEstoque: 0 });
    return id;
  }

  async atualizar(empresaId, id, dados) {
    const index = this.registros.findIndex((r) => r.id === id && r.empresaId === empresaId && r.produtoRevenda === false);
    if (index < 0) return false;
    const saldoAnterior = this.registros[index].saldoEstoque;
    this.registros[index] = { ...dados, id, empresaId, saldoEstoque: saldoAnterior };
    return true;
  }
}

test("cria produto gráfico não comercial sem movimento de estoque", async () => {
  const repo = new RepositorioMemoria();
  const r = await salvarProdutoGrafico(repo, {
    empresaId: 1,
    dados: { tipoGrafico: "produto_grafico", codigo: "GRAF-S4-1", nome: "Banner 2x1", precoVenda: "95" },
  });
  assert.equal(r.criado, true);
  assert.equal(repo.registros[0].produtoRevenda, false);
  assert.equal(repo.registros[0].tipo, "produto_grafico");
  assert.equal(repo.registros[0].saldoEstoque, 0);
  assert.equal(repo.movimentacoes, 0);
});

test("cria serviço gráfico com defaults fiscais distintos da finalidade", async () => {
  const repo = new RepositorioMemoria();
  const r = await salvarProdutoGrafico(repo, {
    empresaId: 1,
    dados: { tipoGrafico: "servico", codigo: "SRV-S4-1", nome: "Instalação", codigoServico: "14.06" },
  });
  assert.equal(r.dados.tipo, "servico");
  assert.equal(r.dados.produtoRevenda, false);
  assert.equal(r.dados.naturezaFiscal, "servico");
});

test("naturezaFiscal não define a família operacional", () => {
  const produto = montarDadosProdutoGrafico({
    tipoGrafico: "produto_grafico",
    nome: "Panfleto",
    naturezaFiscal: "servico",
  });
  assert.equal(produto.tipo, "produto_grafico");
  assert.equal(produto.naturezaFiscal, "servico");
  assert.equal(produto.produtoRevenda, false);
});

test("produto e serviço não carregam classificação fiscal/gerencial no cadastro (CG-PRODUTO-01)", () => {
  const produtoFiscal = montarDadosProdutoGrafico({
    tipoGrafico: "produto_grafico",
    nome: "Panfleto",
    naturezaFiscal: "servico",
    fiscalParaPdv: true,
  });
  const servicoGerencial = montarDadosProdutoGrafico({
    tipoGrafico: "servico",
    nome: "Instalação",
    naturezaFiscal: "mercadoria",
    fiscalParaPdv: false,
  });
  assert.equal(produtoFiscal.naturezaFiscal, "servico");
  assert.equal(servicoGerencial.naturezaFiscal, "mercadoria");
  assert.equal("fiscalParaPdv" in produtoFiscal, false);
  assert.equal("fiscalParaPdv" in servicoGerencial, false);
});

test("bloqueia edição de produto comercial", async () => {
  const repo = new RepositorioMemoria();
  repo.registros.push({ id: 9, empresaId: 1, codigo: "COM-1", produtoRevenda: true, tipo: "produto", nome: "Caneta", saldoEstoque: 0 });
  repo.proximoId = 10;
  await assert.rejects(
    () => salvarProdutoGrafico(repo, { empresaId: 1, id: 9, dados: { tipoGrafico: "produto_grafico", nome: "X", codigo: "COM-1" } }),
    /Produto comercial não pode ser editado/,
  );
});

test("preserva tipo gráfico legado ao editar como produto", async () => {
  const repo = new RepositorioMemoria();
  repo.registros.push({
    id: 3,
    empresaId: 1,
    codigo: "BAN-M2",
    produtoRevenda: false,
    tipo: "comunicacao_visual",
    nome: "Banner",
    saldoEstoque: 0,
  });
  await salvarProdutoGrafico(repo, {
    empresaId: 1,
    id: 3,
    dados: { tipoGrafico: "produto_grafico", codigo: "BAN-M2", nome: "Banner editado" },
  });
  assert.equal(repo.registros[0].tipo, "comunicacao_visual");
  assert.equal(repo.registros[0].nome, "Banner editado");
});

test("rejeita tipo ausente", () => {
  assert.throws(() => montarDadosProdutoGrafico({ nome: "X" }), ErroProdutoGrafico);
});

test("produto gráfico persiste classificação fiscal própria e serviço não recebe mercadoria", async () => {
  const repo = new RepositorioMemoria();
  await salvarProdutoGrafico(repo, {
    empresaId: 1,
    dados: {
      tipoGrafico: "produto_grafico",
      codigo: "GRAF-FISCAL",
      nome: "Panfleto",
      ncm: "49011000",
      cfop: "5101",
      cst: "00",
      csosn: "102",
      origemMercadoria: "0",
      cest: "0100100",
      aliquotaIcms: "18",
      aliquotaPis: "1.65",
      aliquotaCofins: "7.60",
    },
  });
  assert.equal(repo.registros[0].ncm, "49011000");
  assert.equal(repo.registros[0].cst, "00");
  assert.equal(repo.registros[0].aliquotaIcms, 18);

  await salvarProdutoGrafico(repo, {
    empresaId: 1,
    dados: {
      tipoGrafico: "servico",
      codigo: "SRV-FISCAL",
      nome: "Serviço gráfico",
      ncm: "49011000",
      cfop: "5101",
      cst: "00",
      csosn: "102",
      origemMercadoria: "0",
      cest: "0100100",
    },
  });
  assert.equal(repo.registros[1].ncm, null);
  assert.equal(repo.registros[1].cfop, null);
  assert.equal(repo.registros[1].cst, null);
  assert.equal(repo.registros[1].csosn, null);
});
