import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  lerQuantidadeEstoque,
  lerCustoUnitario,
  movimentarEstoquePapelaria,
  type ProdutoPapelaria,
  type RepositorioEstoquePapelaria,
} from "../src/lib/estoque-papelaria";

type Movimento = {
  empresaId: number;
  itemId: number;
  usuarioId: number;
  tipo: "entrada" | "saida" | "ajuste";
  quantidade: string;
  custoUnitario: string;
  saldoApos: string;
  origem: string;
  motivo: string;
};

type Auditoria = {
  empresaId: number;
  usuarioId: number;
  itemId: number;
  tipo: string;
  quantidade: string;
  saldoApos: string;
};

class RepositorioPapelariaMemoria implements RepositorioEstoquePapelaria {
  produtos = new Map<string, ProdutoPapelaria>();
  movimentos: Movimento[] = [];
  auditorias: Auditoria[] = [];
  materialSaldo = 80;
  falharMovimento = false;
  private snapshot: { produtos: Map<string, ProdutoPapelaria>; movimentos: Movimento[]; auditorias: Auditoria[] } | null = null;
  private fila: Promise<void> = Promise.resolve();

  adicionar(produto: ProdutoPapelaria) {
    this.produtos.set(`${produto.empresaId}:${produto.id}`, produto);
  }

  async comTransacao<T>(acao: () => Promise<T>): Promise<T> {
    let liberar!: () => void;
    const anterior = this.fila;
    this.fila = new Promise<void>((resolve) => { liberar = resolve; });
    await anterior;
    this.snapshot = {
      produtos: new Map(Array.from(this.produtos, ([chave, produto]) => [chave, { ...produto }])),
      movimentos: [...this.movimentos],
      auditorias: [...this.auditorias],
    };
    try {
      return await acao();
    } catch (erro) {
      this.produtos = this.snapshot.produtos;
      this.movimentos = this.snapshot.movimentos;
      this.auditorias = this.snapshot.auditorias;
      throw erro;
    } finally {
      this.snapshot = null;
      liberar();
    }
  }

  async buscarProdutoComLock(empresaId: number, itemId: number) {
    return this.produtos.get(`${empresaId}:${itemId}`) ?? null;
  }

  async atualizarSaldo(empresaId: number, itemId: number, saldo: string, custoMedio: string) {
    const chave = `${empresaId}:${itemId}`;
    const produto = this.produtos.get(chave);
    if (!produto) return false;
    this.produtos.set(chave, { ...produto, saldoEstoque: saldo, custoMedioEstoque: custoMedio });
    return true;
  }

  async registrarMovimento(params: Movimento) {
    if (this.falharMovimento) throw new Error("Falha intermediária na gravação");
    this.movimentos.push(params);
  }

  async registrarAuditoria(params: Auditoria) {
    this.auditorias.push(params);
  }
}

function produto(overrides: Partial<ProdutoPapelaria> = {}): ProdutoPapelaria {
  return {
    id: 10,
    empresaId: 7,
    nome: "Caderno",
    produtoRevenda: true,
    unidadeComercial: "un",
    saldoEstoque: "5.0000",
    custoMedioEstoque: "4.00",
    ...overrides,
  };
}

test("entrada aumenta o saldo correto e custo médio", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  const resultado = await movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada",
    quantidadeInformada: "10", custoInformado: "6", motivo: "Compra",
  });
  assert.equal(resultado.saldoApos, "15.0000");
  assert.equal(resultado.custoMedio, "5.33");
});

test("quantidade no limite numeric(14,4) mantém os quatro decimais exatos", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto({ saldoEstoque: "9999999999.9998", custoMedioEstoque: "0.01" }));
  const resultado = await movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada",
    quantidadeInformada: "0.0001", custoInformado: "0.02", motivo: "Entrada de precisão",
  });
  assert.equal(resultado.saldoApos, "9999999999.9999");
  assert.equal(repo.movimentos[0].quantidade, "0.0001");
});

test("custo médio aplica arredondamento decimal de numeric(14,2)", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto({ saldoEstoque: "1.0000", custoMedioEstoque: "0.00" }));
  const resultado = await movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada",
    quantidadeInformada: "1", custoInformado: "0.01", motivo: "Arredondamento",
  });
  assert.equal(resultado.custoMedio, "0.01");
});

test("saída reduz o saldo correto", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto({ saldoEstoque: "12.0000" }));
  const resultado = await movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "saida",
    quantidadeInformada: "3.5", motivo: "Venda manual",
  });
  assert.equal(resultado.saldoApos, "8.5000");
});

test("entrada sem custo unitário é rejeitada sem alterar saldo, custo ou histórico", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  await assert.rejects(movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada",
    quantidadeInformada: "10", custoInformado: "", motivo: "Compra",
  }), /Entrada exige custo unitário informado/);
  const atual = repo.produtos.get("7:10");
  assert.equal(atual?.saldoEstoque, "5.0000");
  assert.equal(atual?.custoMedioEstoque, "4.00");
  assert.equal(repo.movimentos.length, 0);
});

test("entrada com custo inválido é rejeitada", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  for (const custo of ["-1", "abc", "12.345", "1000000000000.00"]) {
    await assert.rejects(movimentarEstoquePapelaria(repo, {
      empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada",
      quantidadeInformada: "10", custoInformado: custo, motivo: "Compra",
    }));
  }
  assert.equal(repo.produtos.get("7:10")?.saldoEstoque, "5.0000");
  assert.equal(repo.produtos.get("7:10")?.custoMedioEstoque, "4.00");
  assert.equal(repo.movimentos.length, 0);
});

test("custo unitário não vazio aceita zero e duas casas", () => {
  assert.equal(lerCustoUnitario("0", true), "0.00");
  assert.equal(lerCustoUnitario("12.34", true), "12.34");
  assert.throws(() => lerCustoUnitario("", true), /Entrada exige custo unitário informado/);
});

test("ajuste exige justificativa", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  await assert.rejects(movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "ajuste",
    quantidadeInformada: "1", sinal: "positivo", motivo: "",
  }), /Motivo da movimentação é obrigatório/);
});

test("motivo vazio ou somente espaços é rejeitado em entrada, saída e ajuste", async () => {
  const tipos = [
    { tipo: "entrada" as const, custoInformado: "5" },
    { tipo: "saida" as const },
    { tipo: "ajuste" as const, sinal: "positivo" as const },
  ];
  for (const caso of tipos) {
    for (const motivo of ["", "   ", " \t "]) {
      const repo = new RepositorioPapelariaMemoria();
      repo.adicionar(produto());
      await assert.rejects(movimentarEstoquePapelaria(repo, {
        empresaId: 7,
        itemId: 10,
        usuarioId: 3,
        tipo: caso.tipo,
        quantidadeInformada: "1",
        custoInformado: "custoInformado" in caso ? caso.custoInformado : undefined,
        sinal: "sinal" in caso ? caso.sinal : undefined,
        motivo,
      }), /Motivo da movimentação é obrigatório/);
      assert.equal(repo.produtos.get("7:10")?.saldoEstoque, "5.0000");
      assert.equal(repo.movimentos.length, 0);
    }
  }
});

test("motivo válido é persistido com espaços externos removidos", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  await movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "saida",
    quantidadeInformada: "1", motivo: "  Consumo interno  ",
  });
  assert.equal(repo.movimentos[0].motivo, "Consumo interno");
});

test("saída que deixa saldo negativo é rejeitada", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto({ saldoEstoque: "2.0000" }));
  await assert.rejects(movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "saida",
    quantidadeInformada: "3", motivo: "Saída",
  }), /estoque negativo/);
  assert.equal(repo.produtos.get("7:10")?.saldoEstoque, "2.0000");
  assert.equal(repo.movimentos.length, 0);
});

test("produto de outra empresa não pode ser movimentado", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto({ empresaId: 7 }));
  await assert.rejects(movimentarEstoquePapelaria(repo, {
    empresaId: 8, itemId: 10, usuarioId: 3, tipo: "entrada",
    quantidadeInformada: "1", custoInformado: "5", motivo: "Entrada",
  }), /não encontrado nesta empresa/);
});

test("item que não é revenda não usa o fluxo", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto({ produtoRevenda: false }));
  await assert.rejects(movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada",
    quantidadeInformada: "1", custoInformado: "5", motivo: "Entrada",
  }), /não é produto de revenda/);
});

test("falha intermediária não deixa saldo ou histórico parcialmente alterado", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  repo.falharMovimento = true;
  await assert.rejects(movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada",
    quantidadeInformada: "4", custoInformado: "5", motivo: "Entrada",
  }), /Falha intermediária/);
  assert.equal(repo.produtos.get("7:10")?.saldoEstoque, "5.0000");
  assert.equal(repo.movimentos.length, 0);
  assert.equal(repo.auditorias.length, 0);
});

test("movimentações concorrentes preservam o saldo correto", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto({ saldoEstoque: "0.0000" }));
  await Promise.all([
    movimentarEstoquePapelaria(repo, { empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada", quantidadeInformada: "2", custoInformado: "4", motivo: "Entrada A" }),
    movimentarEstoquePapelaria(repo, { empresaId: 7, itemId: 10, usuarioId: 3, tipo: "entrada", quantidadeInformada: "3", custoInformado: "4", motivo: "Entrada B" }),
  ]);
  assert.equal(repo.produtos.get("7:10")?.saldoEstoque, "5.0000");
  assert.equal(repo.movimentos.length, 2);
});

test("histórico registra usuário, empresa, origem e motivo", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  await movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 42, tipo: "ajuste",
    quantidadeInformada: "1.25", sinal: "positivo", motivo: "Inventário",
  });
  assert.deepEqual(repo.movimentos[0], {
    empresaId: 7, itemId: 10, usuarioId: 42, tipo: "ajuste",
    quantidade: "1.2500", custoUnitario: "4.00", saldoApos: "6.2500",
    origem: "manual", motivo: "Inventário",
  });
  assert.equal(repo.auditorias[0].usuarioId, 42);
  assert.equal(repo.auditorias[0].empresaId, 7);
});

test("estoque de materiais gráficos permanece inalterado", async () => {
  const repo = new RepositorioPapelariaMemoria();
  repo.adicionar(produto());
  await movimentarEstoquePapelaria(repo, {
    empresaId: 7, itemId: 10, usuarioId: 3, tipo: "saida",
    quantidadeInformada: "2", motivo: "Saída manual",
  });
  assert.equal(repo.materialSaldo, 80);
});

test("quantidade aceita até quatro casas e rejeita precisão maior", () => {
  assert.equal(lerQuantidadeEstoque("12.1234"), "12.1234");
  assert.throws(() => lerQuantidadeEstoque("12.1234000005"));
  assert.throws(() => lerQuantidadeEstoque("-1"));
});

test("migration estende movimento sem alterar materiais", async () => {
  const migration = await readFile(new URL("../src/db/migrations/0007_estoque_produtos_papelaria.sql", import.meta.url), "utf8");
  assert.match(migration, /saldo_estoque numeric\(14,4\)/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS item_id integer/i);
  assert.match(migration, /ALTER COLUMN material_id DROP NOT NULL/i);
  assert.match(migration, /movimentacoes_estoque_entidade_chk/i);
  assert.equal((migration.match(/conrelid = 'movimentacoes_estoque'::regclass/g) ?? []).length, 2);
});
