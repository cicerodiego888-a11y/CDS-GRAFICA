import assert from "node:assert/strict";
import test from "node:test";
import { ErroEstoqueGerencial } from "../src/lib/estoque-gerencial.ts";
import { movimentarGraficoGerencial } from "../src/lib/estoque-gerencial-movimentacao.ts";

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
    this.itens.set("1:15", { id: 15, ativo: true, produtoRevenda: false, tipo: "produto_grafico" });
    this.itens.set("1:16", { id: 16, ativo: true, produtoRevenda: false, tipo: "servico" });
    this.itens.set("1:17", { id: 17, ativo: true, produtoRevenda: false, tipo: "servico_impressao" });
    this.itens.set("1:14", { id: 14, ativo: true, produtoRevenda: true, tipo: "produto" });
    this.itens.set("1:18", { id: 18, ativo: false, produtoRevenda: false, tipo: "produto_grafico" });
    this.itens.set("2:30", { id: 30, ativo: true, produtoRevenda: false, tipo: "produto_grafico" });
    this.legadoSaldoEstoque.set(15, 88);
  }

  async comTransacao(acao) {
    return acao();
  }

  async materialDaEmpresa() {
    return null;
  }

  async itemDaEmpresa(empresaId, itemId) {
    const row = this.itens.get(`${empresaId}:${itemId}`);
    return row ? { id: itemId, produtoRevenda: row.produtoRevenda } : null;
  }

  async itemGraficoAtivoDaEmpresa(empresaId, itemId) {
    return this.itens.get(`${empresaId}:${itemId}`) ?? null;
  }

  chave(empresaId, itemId) {
    return `${empresaId}:${itemId}`;
  }

  async travarSaldoGrafico(empresaId, itemId) {
    const s = this.saldos.get(this.chave(empresaId, itemId));
    return s ? { ...s } : null;
  }

  async criarSaldoGrafico(dados) {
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

  async salvarSaldoGrafico(saldo) {
    this.saldos.set(this.chave(saldo.empresaId, saldo.itemId), { ...saldo });
  }

  async buscarMovimentoPorChave(empresaId, chave) {
    return this.movimentos.find((m) => m.empresaId === empresaId && m.chaveIdempotencia === chave) ?? null;
  }

  async criarMovimentoGrafico(dados) {
    if (this.falharNoMovimento) throw new Error("falha forçada");
    const mov = { ...dados, id: this.proximoMovId++ };
    this.movimentos.push(mov);
    return mov;
  }
}

const sessao = { empresaId: 1, usuarioId: 7 };

test("1. entrada cria saldo gerencial gráfico", async () => {
  const repo = new RepoMemoria();
  const r = await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 10, motivo: "producao", chaveIdempotencia: "g1",
  });
  assert.equal(r.saldo.saldo, "10.0000");
  assert.equal(r.movimento.tipoMovimento, "entrada");
  assert.equal(repo.legadoSaldoEstoque.get(15), 88);
});

test("2. saída reduz saldo e registra movimento", async () => {
  const repo = new RepoMemoria();
  await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 10, motivo: "a", chaveIdempotencia: "g2a",
  });
  const r = await movimentarGraficoGerencial(repo, sessao, "saida", {
    itemId: 15, quantidade: 3, motivo: "baixa", chaveIdempotencia: "g2b",
  });
  assert.equal(r.saldo.saldo, "7.0000");
  assert.equal(repo.movimentos.length, 2);
});

test("3. saída superior ao saldo é rejeitada", async () => {
  const repo = new RepoMemoria();
  await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 2, motivo: "a", chaveIdempotencia: "g3a",
  });
  await assert.rejects(
    () => movimentarGraficoGerencial(repo, sessao, "saida", {
      itemId: 15, quantidade: 5, motivo: "excesso", chaveIdempotencia: "g3b",
    }),
    (e) => e.codigo === "SALDO_INSUFICIENTE",
  );
  assert.equal(repo.saldos.get("1:15").saldo, "2.0000");
});

test("4. quantidade inválida é rejeitada", async () => {
  const repo = new RepoMemoria();
  for (const q of [0, -2, "x", ""]) {
    await assert.rejects(
      () => movimentarGraficoGerencial(repo, sessao, "entrada", {
        itemId: 15, quantidade: q, motivo: "m", chaveIdempotencia: `gq-${q}`,
      }),
      (e) => e.codigo === "QUANTIDADE_INVALIDA",
    );
  }
});

test("5. item de outra empresa é rejeitado", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => movimentarGraficoGerencial(repo, sessao, "entrada", {
      itemId: 30, quantidade: 1, motivo: "x", chaveIdempotencia: "g5",
    }),
    (e) => e.codigo === "VINCULO_EMPRESA",
  );
});

test("6. produtoRevenda=true é rejeitado", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => movimentarGraficoGerencial(repo, sessao, "entrada", {
      itemId: 14, quantidade: 1, motivo: "comercial", chaveIdempotencia: "g6",
    }),
    (e) => e instanceof ErroEstoqueGerencial && e.codigo === "VINCULO_GRUPO",
  );
});

test("7. serviço gráfico é rejeitado para estoque físico", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => movimentarGraficoGerencial(repo, sessao, "entrada", {
      itemId: 16, quantidade: 1, motivo: "srv", chaveIdempotencia: "g7a",
    }),
    (e) => e.codigo === "SERVICO_SEM_ESTOQUE_FISICO",
  );
  await assert.rejects(
    () => movimentarGraficoGerencial(repo, sessao, "entrada", {
      itemId: 17, quantidade: 1, motivo: "imp", chaveIdempotencia: "g7b",
    }),
    (e) => e.codigo === "SERVICO_SEM_ESTOQUE_FISICO",
  );
});

test("8. idempotência impede duplicação", async () => {
  const repo = new RepoMemoria();
  const a = await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 4, motivo: "idem", chaveIdempotencia: "mesma-g",
  });
  const b = await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 4, motivo: "idem", chaveIdempotencia: "mesma-g",
  });
  assert.equal(b.idempotente, true);
  assert.equal(a.movimento.id, b.movimento.id);
  assert.equal(repo.saldos.get("1:15").saldo, "4.0000");
  assert.equal(repo.movimentos.length, 1);
});

test("9. falha transacional não deixa parcial", async () => {
  const repo = new RepoMemoria();
  const original = repo.salvarSaldoGrafico.bind(repo);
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
  repo.salvarSaldoGrafico = async (saldo) => {
    await original(saldo);
    repo.falharNoMovimento = true;
  };
  await assert.rejects(
    () => movimentarGraficoGerencial(repo, sessao, "entrada", {
      itemId: 15, quantidade: 9, motivo: "rb", chaveIdempotencia: "g9",
    }),
  );
  assert.equal(repo.saldos.size, 0);
  assert.equal(repo.movimentos.length, 0);
  assert.equal(repo.legadoSaldoEstoque.get(15), 88);
});

test("10. concorrência não permite saldo negativo", async () => {
  const repo = new RepoMemoria();
  const filas = new Map();
  repo.travarSaldoGrafico = async (empresaId, itemId) => {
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
  repo.salvarSaldoGrafico = async (saldo) => {
    repo.saldos.set(repo.chave(saldo.empresaId, saldo.itemId), { ...saldo });
    repo._liberar?.();
    repo._liberar = null;
  };
  repo.comTransacao = async (acao) => {
    try {
      return await acao();
    } catch (e) {
      repo._liberar?.();
      repo._liberar = null;
      throw e;
    }
  };

  await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 10, motivo: "base", chaveIdempotencia: "g10a",
  });
  const resultados = await Promise.allSettled([
    movimentarGraficoGerencial(repo, sessao, "saida", {
      itemId: 15, quantidade: 7, motivo: "a", chaveIdempotencia: "g10b",
    }),
    movimentarGraficoGerencial(repo, sessao, "saida", {
      itemId: 15, quantidade: 7, motivo: "b", chaveIdempotencia: "g10c",
    }),
  ]);
  assert.equal(resultados.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(resultados.filter((r) => r.status === "rejected").length, 1);
  assert.equal(q4(repo.saldos.get("1:15").saldo), "3.0000");
});

test("11. saldos legados permanecem inalterados", async () => {
  const repo = new RepoMemoria();
  await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 12, motivo: "x", chaveIdempotencia: "g11",
  });
  assert.equal(repo.legadoSaldoEstoque.get(15), 88);
});

test("12. histórico apresenta movimentos persistidos", async () => {
  const repo = new RepoMemoria();
  await movimentarGraficoGerencial(repo, sessao, "entrada", {
    itemId: 15, quantidade: 8, motivo: "ent", chaveIdempotencia: "g12a",
  });
  await movimentarGraficoGerencial(repo, sessao, "saida", {
    itemId: 15, quantidade: 2, motivo: "sai", chaveIdempotencia: "g12b",
  });
  assert.deepEqual(repo.movimentos.map((m) => m.tipoMovimento), ["entrada", "saida"]);
  assert.equal(repo.movimentos[1].saldoApos, "6.0000");
});
