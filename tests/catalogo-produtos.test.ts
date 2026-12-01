import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  lerValorMonetario,
  salvarItemCatalogo,
  type DadosItemCatalogo,
  type RepositorioItemCatalogo,
} from "../src/lib/catalogo-produtos";

type Registro = DadosItemCatalogo & { id: number; empresaId: number };

class RepositorioMemoria implements RepositorioItemCatalogo {
  registros: Registro[] = [];
  movimentacoesEstoque = 0;
  private proximoId = 1;

  async codigoEmUso(empresaId: number, codigo: string, excetoId?: number) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigo === codigo && r.id !== excetoId);
  }

  async codigoBarrasEmUso(empresaId: number, codigoBarras: string, excetoId?: number) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigoBarras === codigoBarras && r.id !== excetoId);
  }

  async criar(empresaId: number, dados: DadosItemCatalogo) {
    const id = this.proximoId++;
    this.registros.push({ ...dados, id, empresaId });
    return id;
  }

  async atualizar(empresaId: number, id: number, dados: DadosItemCatalogo) {
    const index = this.registros.findIndex((r) => r.id === id && r.empresaId === empresaId);
    if (index < 0) return false;
    this.registros[index] = { ...dados, id, empresaId };
    return true;
  }
}

function produto(overrides: Partial<DadosItemCatalogo> = {}): DadosItemCatalogo {
  return {
    codigo: "PAP-001",
    codigoBarras: null,
    produtoRevenda: true,
    nome: "Caderno pautado",
    descricao: null,
    categoria: "Cadernos",
    tipo: "produto",
    unidadeComercial: "un",
    unidadeProducao: null,
    custoEstimado: 5.25,
    precoVenda: 8.5,
    regraPreco: { modalidade: "unidade", precoBase: 8.5 },
    prazoPadraoDias: 3,
    ncm: null,
    cfop: null,
    codigoServico: null,
    naturezaFiscal: "mercadoria",
    permiteOrcamento: true,
    permiteVendaDireta: true,
    imagemUrl: null,
    observacoes: null,
    ativo: true,
    ...overrides,
  };
}

test("cria produto de revenda válido sem movimentar estoque", async () => {
  const repositorio = new RepositorioMemoria();
  const id = await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto({ codigoBarras: "7891234567890" }) });
  assert.equal(id, 1);
  assert.equal(repositorio.registros[0].empresaId, 7);
  assert.equal(repositorio.registros[0].produtoRevenda, true);
  assert.equal(repositorio.registros[0].codigoBarras, "7891234567890");
  assert.equal(repositorio.movimentacoesEstoque, 0);
});

test("permite produto de revenda sem código de barras", async () => {
  const repositorio = new RepositorioMemoria();
  await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto() });
  assert.equal(repositorio.registros[0].codigoBarras, null);
});

test("rejeita código interno repetido na mesma empresa", async () => {
  const repositorio = new RepositorioMemoria();
  await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto() });
  await assert.rejects(
    salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto({ nome: "Outro caderno" }) }),
    /código interno nesta empresa/,
  );
});

test("permite o mesmo código interno em empresas diferentes", async () => {
  const repositorio = new RepositorioMemoria();
  await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto() });
  await salvarItemCatalogo(repositorio, { empresaId: 8, dados: produto() });
  assert.equal(repositorio.registros.length, 2);
});

test("rejeita código de barras repetido na mesma empresa", async () => {
  const repositorio = new RepositorioMemoria();
  await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto({ codigoBarras: "7891234567890" }) });
  await assert.rejects(
    salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto({ codigo: "PAP-002", codigoBarras: "7891234567890" }) }),
    /código de barras nesta empresa/,
  );
});

test("permite código de barras igual em empresas diferentes", async () => {
  const repositorio = new RepositorioMemoria();
  await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto({ codigoBarras: "7891234567890" }) });
  await salvarItemCatalogo(repositorio, { empresaId: 8, dados: produto({ codigoBarras: "7891234567890" }) });
  assert.equal(repositorio.registros.length, 2);
});

test("não permite atualizar item de outra empresa", async () => {
  const repositorio = new RepositorioMemoria();
  const id = await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto() });
  await assert.rejects(
    salvarItemCatalogo(repositorio, { empresaId: 8, id, dados: produto({ nome: "Alteração indevida" }) }),
    /não encontrado nesta empresa/,
  );
  assert.equal(repositorio.registros[0].nome, "Caderno pautado");
});

test("valida custo e preço estritamente para numeric(14,2)", () => {
  assert.equal(lerValorMonetario("12.34", "Preço"), 12.34);
  assert.equal(lerValorMonetario("12,34", "Custo"), 12.34);
  for (const valor of ["12.345", "-0.01", "abc", "1000000000000.00"]) {
    assert.throws(() => lerValorMonetario(valor, "Preço"));
  }
});

test("inativar preserva o registro e seus dados", async () => {
  const repositorio = new RepositorioMemoria();
  const id = await salvarItemCatalogo(repositorio, { empresaId: 7, dados: produto() });
  await salvarItemCatalogo(repositorio, { empresaId: 7, id, dados: produto({ ativo: false }) });
  assert.equal(repositorio.registros.length, 1);
  assert.equal(repositorio.registros[0].id, id);
  assert.equal(repositorio.registros[0].ativo, false);
});

test("migration adiciona identificador de revenda e unicidade empresarial do código de barras", async () => {
  const migration = await readFile(new URL("../src/db/migrations/0006_catalogo_produtos_papelaria.sql", import.meta.url), "utf8");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS codigo_barras text/i);
  assert.match(migration, /produto_revenda boolean NOT NULL DEFAULT false/i);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS itens_empresa_codigo_barras_idx\s+ON itens \(empresa_id, codigo_barras\)/i);
});
