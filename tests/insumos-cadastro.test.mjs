import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroInsumoCadastro,
  salvarInsumoCadastro,
  validarDadosInsumo,
} from "../src/lib/insumos-cadastro.ts";

class RepositorioMemoria {
  registros = [];
  movimentacoes = 0;
  fornecedoresValidos = new Set();
  proximoId = 1;

  async codigoEmUso(empresaId, codigo, excetoId) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigo === codigo && r.id !== excetoId);
  }

  async fornecedorDaEmpresa(empresaId, fornecedorId) {
    return this.fornecedoresValidos.has(`${empresaId}:${fornecedorId}`);
  }

  async criar(empresaId, dados) {
    const id = this.proximoId++;
    this.registros.push({ ...dados, id, empresaId, saldo: 0 });
    return id;
  }

  async atualizar(empresaId, id, dados) {
    const index = this.registros.findIndex((r) => r.id === id && r.empresaId === empresaId);
    if (index < 0) return false;
    const saldoAnterior = this.registros[index].saldo;
    this.registros[index] = { ...dados, id, empresaId, saldo: saldoAnterior };
    return true;
  }

  async buscar(empresaId, id) {
    const row = this.registros.find((r) => r.id === id && r.empresaId === empresaId);
    return row ? { id: row.id } : null;
  }
}

function dados(overrides = {}) {
  return {
    codigo: "INS-PAP-01",
    nome: "Papel couché 300g",
    categoria: "Papel",
    unidade: "folha",
    estoqueMinimo: 100,
    custoMedio: 0.85,
    fornecedorId: null,
    ativo: true,
    ...overrides,
  };
}

test("cria insumo válido sem alterar saldo nem gerar movimentação", async () => {
  const repo = new RepositorioMemoria();
  const r = await salvarInsumoCadastro(repo, { empresaId: 1, dados: dados() });
  assert.equal(r.criado, true);
  assert.equal(r.id, 1);
  assert.equal(repo.registros[0].saldo, 0);
  assert.equal(repo.movimentacoes, 0);
  assert.equal(repo.registros[0].nome, "Papel couché 300g");
});

test("rejeita nome vazio", () => {
  assert.throws(() => validarDadosInsumo(dados({ nome: "  " })), ErroInsumoCadastro);
});

test("rejeita código duplicado na mesma empresa", async () => {
  const repo = new RepositorioMemoria();
  await salvarInsumoCadastro(repo, { empresaId: 1, dados: dados() });
  await assert.rejects(
    () => salvarInsumoCadastro(repo, { empresaId: 1, dados: dados({ nome: "Outro" }) }),
    /Já existe um insumo com este código/,
  );
});

test("permite o mesmo código em empresas diferentes", async () => {
  const repo = new RepositorioMemoria();
  await salvarInsumoCadastro(repo, { empresaId: 1, dados: dados() });
  await salvarInsumoCadastro(repo, { empresaId: 2, dados: dados() });
  assert.equal(repo.registros.length, 2);
});

test("edita sem tocar no saldo existente", async () => {
  const repo = new RepositorioMemoria();
  const criado = await salvarInsumoCadastro(repo, { empresaId: 1, dados: dados() });
  repo.registros[0].saldo = 42.5;
  const editado = await salvarInsumoCadastro(repo, {
    empresaId: 1,
    id: criado.id,
    dados: dados({ nome: "Papel couché 300g A3", ativo: false }),
  });
  assert.equal(editado.criado, false);
  assert.equal(repo.registros[0].nome, "Papel couché 300g A3");
  assert.equal(repo.registros[0].ativo, false);
  assert.equal(repo.registros[0].saldo, 42.5);
  assert.equal(repo.movimentacoes, 0);
});

test("rejeita fornecedor de outra empresa", async () => {
  const repo = new RepositorioMemoria();
  repo.fornecedoresValidos.add("1:9");
  await assert.rejects(
    () => salvarInsumoCadastro(repo, { empresaId: 1, dados: dados({ fornecedorId: 99 }) }),
    /Fornecedor não pertence/,
  );
});

test("gera código automático quando omitido", () => {
  const v = validarDadosInsumo(dados({ codigo: "" }));
  assert.match(v.codigo, /^INS-\d+$/);
});

test("preserva classificação fiscal própria do insumo sem alterar o saldo", async () => {
  const repo = new RepositorioMemoria();
  await salvarInsumoCadastro(repo, {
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
  assert.deepEqual(
    {
      ncm: repo.registros[0].ncm,
      cfop: repo.registros[0].cfop,
      cst: repo.registros[0].cst,
      csosn: repo.registros[0].csosn,
      origemMercadoria: repo.registros[0].origemMercadoria,
      cest: repo.registros[0].cest,
      aliquotaIcms: repo.registros[0].aliquotaIcms,
    },
    {
      ncm: "49011000",
      cfop: "5101",
      cst: "00",
      csosn: "102",
      origemMercadoria: "0",
      cest: "0100100",
      aliquotaIcms: 18,
    },
  );
});
