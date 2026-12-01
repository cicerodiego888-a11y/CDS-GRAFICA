import assert from "node:assert/strict";
import test from "node:test";
import { ErroEstoqueGerencial } from "../src/lib/estoque-gerencial.ts";
import { movimentarComercialGerencial } from "../src/lib/estoque-gerencial-movimentacao.ts";

function q4(n) {
  return (Math.round(Number(n) * 10000) / 10000).toFixed(4);
}

class RepoMemoria {
  itens = new Map();
  saldos = new Map();
  movimentos = [];
  proximoSaldoId = 1;
  proximoMovId = 1;
  falharNoMovimento = false;
  legadoSaldoEstoque = new Map();

  constructor() {
    this.itens.set("1:14", { id: 14, ativo: true, produtoRevenda: true });
    this.itens.set("1:15", { id: 15, ativo: true, produtoRevenda: false });
    this.itens.set("1:16", { id: 16, ativo: false, produtoRevenda: true });
    this.itens.set("2:20", { id: 20, ativo: true, produtoRevenda: true });
    this.legadoSaldoEstoque.set(14, 77);
  }

  async comTransacao(acao) {
    try {
      return await acao();
    } finally {
      this.locks?.clear?.();
    }
  }

  async materialDaEmpresa() {
    return null;
  }

  async itemDaEmpresa(empresaId, itemId) {
    const row = this.itens.get(`${empresaId}:${itemId}`);
    return row ? { id: itemId, produtoRevenda: row.produtoRevenda } : null;
  }

  async itemComercialAtivoDaEmpresa(empresaId, itemId) {
    return this.itens.get(`${empresaId}:${itemId}`) ?? null;
  }

  chave(empresaId, itemId) {
    return `${empresaId}:${itemId}`;
  }

  async travarSaldoComercial(empresaId, itemId) {
    const s = this.saldos.get(this.chave(empresaId, itemId));
    return s ? { ...s } : null;
  }

  async criarSaldoComercial(dados) {
    const k = this.chave(dados.empresaId, dados.itemId);
    if (this.saldos.has(k)) throw new Error("unique");
    const saldo = {
      id: this.proximoSaldoId++,
      empresaId: dados.empresaId,
      itemId: dados.itemId,
      saldo: dados.saldo,
      saldoReservado: dados.saldoReservado,
      custoMedio: dados.custoMedio,
    };
    this.saldos.set(k, saldo);
    return { ...saldo };
  }

  async salvarSaldoComercial(saldo) {
    this.saldos.set(this.chave(saldo.empresaId, saldo.itemId), { ...saldo });
  }

  async buscarMovimentoPorChave(empresaId, chave) {
    return this.movimentos.find((m) => m.empresaId === empresaId && m.chaveIdempotencia === chave) ?? null;
  }

  async criarMovimentoComercial(dados) {
    if (this.falharNoMovimento) throw new Error("falha forçada");
    const mov = { ...dados, id: this.proximoMovId++ };
    this.movimentos.push(mov);
    return mov;
  }
}

const sessao = { empresaId: 1, usuarioId: 7 };

test("1. entrada cria saldo gerencial comercial", async () => {
  const repo = new RepoMemoria();
  const r = await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 10, motivo: "reposicao", chaveIdempotencia: "c1",
  });
  assert.equal(r.saldo.saldo, "10.0000");
  assert.equal(r.movimento.tipoMovimento, "entrada");
  assert.equal(repo.legadoSaldoEstoque.get(14), 77);
});

test("2. saída reduz saldo e registra movimento", async () => {
  const repo = new RepoMemoria();
  await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 10, motivo: "a", chaveIdempotencia: "c2a",
  });
  const r = await movimentarComercialGerencial(repo, sessao, "saida", {
    itemId: 14, quantidade: 3, motivo: "baixa", chaveIdempotencia: "c2b",
  });
  assert.equal(r.saldo.saldo, "7.0000");
  assert.equal(repo.movimentos.length, 2);
});

test("3. saída superior ao saldo é rejeitada", async () => {
  const repo = new RepoMemoria();
  await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 2, motivo: "a", chaveIdempotencia: "c3a",
  });
  await assert.rejects(
    () => movimentarComercialGerencial(repo, sessao, "saida", {
      itemId: 14, quantidade: 5, motivo: "excesso", chaveIdempotencia: "c3b",
    }),
    (e) => e.codigo === "SALDO_INSUFICIENTE",
  );
  assert.equal(repo.saldos.get("1:14").saldo, "2.0000");
});

test("4. quantidade inválida é rejeitada", async () => {
  const repo = new RepoMemoria();
  for (const q of [0, -2, "x", ""]) {
    await assert.rejects(
      () => movimentarComercialGerencial(repo, sessao, "entrada", {
        itemId: 14, quantidade: q, motivo: "m", chaveIdempotencia: `q-${q}`,
      }),
      (e) => e.codigo === "QUANTIDADE_INVALIDA",
    );
  }
});

test("5. item de outra empresa é rejeitado", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => movimentarComercialGerencial(repo, sessao, "entrada", {
      itemId: 20, quantidade: 1, motivo: "x", chaveIdempotencia: "c5",
    }),
    (e) => e.codigo === "VINCULO_EMPRESA",
  );
});

test("6. item com produtoRevenda=false é rejeitado", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => movimentarComercialGerencial(repo, sessao, "entrada", {
      itemId: 15, quantidade: 1, motivo: "grafico", chaveIdempotencia: "c6",
    }),
    (e) => e instanceof ErroEstoqueGerencial && e.codigo === "VINCULO_GRUPO",
  );
});

test("7. idempotência impede duplicação", async () => {
  const repo = new RepoMemoria();
  const a = await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 4, motivo: "idem", chaveIdempotencia: "mesma",
  });
  const b = await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 4, motivo: "idem", chaveIdempotencia: "mesma",
  });
  assert.equal(b.idempotente, true);
  assert.equal(a.movimento.id, b.movimento.id);
  assert.equal(repo.saldos.get("1:14").saldo, "4.0000");
  assert.equal(repo.movimentos.length, 1);
});

test("8. falha transacional não deixa parcial", async () => {
  const repo = new RepoMemoria();
  const original = repo.salvarSaldoComercial.bind(repo);
  repo.comTransacao = async (acao) => {
    const snapS = new Map([...repo.saldos.entries()].map(([k, v]) => [k, { ...v }]));
    const snapM = repo.movimentos.slice();
    try {
      return await acao();
    } catch (e) {
      repo.saldos = snapS;
      repo.movimentos = snapM;
      throw e;
    }
  };
  repo.salvarSaldoComercial = async (saldo) => {
    await original(saldo);
    repo.falharNoMovimento = true;
  };
  await assert.rejects(
    () => movimentarComercialGerencial(repo, sessao, "entrada", {
      itemId: 14, quantidade: 9, motivo: "rb", chaveIdempotencia: "c8",
    }),
  );
  assert.equal(repo.saldos.size, 0);
  assert.equal(repo.movimentos.length, 0);
  assert.equal(repo.legadoSaldoEstoque.get(14), 77);
});

test("9. concorrência não permite saldo negativo", async () => {
  const repo = new RepoMemoria();
  const filas = new Map();
  repo.travarSaldoComercial = async (empresaId, itemId) => {
    const k = repo.chave(empresaId, itemId);
    const anterior = filas.get(k) ?? Promise.resolve();
    let liberar;
    const atual = new Promise((resolve) => { liberar = resolve; });
    filas.set(k, anterior.then(() => atual));
    await anterior;
    repo._liberar = liberar;
    const s = repo.saldos.get(k);
    return s ? { ...s } : null;
  };
  repo.salvarSaldoComercial = async (saldo) => {
    repo.saldos.set(repo.chave(saldo.empresaId, saldo.itemId), { ...saldo });
    repo._liberar?.();
    repo._liberar = null;
  };
  const baseTx = async (acao) => {
    try {
      return await acao();
    } catch (e) {
      repo._liberar?.();
      repo._liberar = null;
      throw e;
    }
  };
  repo.comTransacao = baseTx;

  await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 10, motivo: "base", chaveIdempotencia: "c9a",
  });
  const resultados = await Promise.allSettled([
    movimentarComercialGerencial(repo, sessao, "saida", {
      itemId: 14, quantidade: 7, motivo: "a", chaveIdempotencia: "c9b",
    }),
    movimentarComercialGerencial(repo, sessao, "saida", {
      itemId: 14, quantidade: 7, motivo: "b", chaveIdempotencia: "c9c",
    }),
  ]);
  assert.equal(resultados.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(resultados.filter((r) => r.status === "rejected").length, 1);
  assert.equal(q4(repo.saldos.get("1:14").saldo), "3.0000");
});

test("10. itens.saldo_estoque legado permanece inalterado", async () => {
  const repo = new RepoMemoria();
  await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 12, motivo: "x", chaveIdempotencia: "c10",
  });
  assert.equal(repo.legadoSaldoEstoque.get(14), 77);
});

test("11. histórico apresenta movimentos persistidos", async () => {
  const repo = new RepoMemoria();
  await movimentarComercialGerencial(repo, sessao, "entrada", {
    itemId: 14, quantidade: 8, motivo: "ent", chaveIdempotencia: "c11a",
  });
  await movimentarComercialGerencial(repo, sessao, "saida", {
    itemId: 14, quantidade: 2, motivo: "sai", chaveIdempotencia: "c11b",
  });
  assert.deepEqual(repo.movimentos.map((m) => m.tipoMovimento), ["entrada", "saida"]);
  assert.equal(repo.movimentos[1].saldoApos, "6.0000");
});
