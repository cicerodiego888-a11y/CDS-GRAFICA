import assert from "node:assert/strict";
import test from "node:test";
import { ErroEstoqueGerencial } from "../src/lib/estoque-gerencial.ts";
import { movimentarInsumoGerencial } from "../src/lib/estoque-gerencial-movimentacao.ts";

function q4(n) {
  return (Math.round(Number(n) * 10000) / 10000).toFixed(4);
}

class RepoMemoria {
  materiais = new Map(); // key empresa:id -> {id, ativo}
  saldos = new Map(); // key empresa:material -> saldo
  movimentos = [];
  proximoSaldoId = 1;
  proximoMovId = 1;
  falharNoMovimento = false;
  locks = new Map();
  legadoMateriaisSaldo = new Map(); // não deve mudar
  legadoFiscal = 0;

  constructor() {
    this.materiais.set("1:10", { id: 10, ativo: true });
    this.materiais.set("1:11", { id: 11, ativo: false });
    this.materiais.set("2:20", { id: 20, ativo: true });
    this.legadoMateriaisSaldo.set(10, 99);
    this.legadoMateriaisSaldo.set(20, 50);
  }

  async comTransacao(acao) {
    try {
      return await acao();
    } finally {
      this.locks.clear();
      for (const list of (this._waiters?.values?.() ?? [])) {
        for (const w of list) w();
      }
      if (this._waiters) this._waiters.clear();
    }
  }

  async materialDaEmpresa(empresaId, materialId) {
    const row = this.materiais.get(`${empresaId}:${materialId}`);
    return row ? { id: materialId } : null;
  }

  async materialAtivoDaEmpresa(empresaId, materialId) {
    return this.materiais.get(`${empresaId}:${materialId}`) ?? null;
  }

  async itemDaEmpresa() {
    return null;
  }

  chaveSaldo(empresaId, materialId) {
    return `${empresaId}:${materialId}`;
  }

  async travarSaldoInsumo(empresaId, materialId) {
    const k = this.chaveSaldo(empresaId, materialId);
    const s = this.saldos.get(k);
    if (!s) return null;
    while (this.locks.get(k)) {
      await new Promise((r) => setTimeout(r, 5));
    }
    this.locks.set(k, true);
    return { ...s };
  }

  liberar(empresaId, materialId) {
    this.locks.delete(this.chaveSaldo(empresaId, materialId));
  }

  async criarSaldoInsumo(dados) {
    const k = this.chaveSaldo(dados.empresaId, dados.materialId);
    if (this.saldos.has(k)) throw new Error("unique");
    const saldo = {
      id: this.proximoSaldoId++,
      empresaId: dados.empresaId,
      materialId: dados.materialId,
      saldo: dados.saldo,
      saldoReservado: dados.saldoReservado,
      custoMedio: dados.custoMedio,
    };
    this.saldos.set(k, saldo);
    return { ...saldo };
  }

  async salvarSaldoInsumo(saldo) {
    const k = this.chaveSaldo(saldo.empresaId, saldo.materialId);
    this.saldos.set(k, { ...saldo });
    this.liberar(saldo.empresaId, saldo.materialId);
  }

  async buscarMovimentoPorChave(empresaId, chave) {
    return this.movimentos.find((m) => m.empresaId === empresaId && m.chaveIdempotencia === chave) ?? null;
  }

  async criarMovimento(dados) {
    if (this.falharNoMovimento) {
      throw new Error("falha forçada no movimento");
    }
    const mov = { ...dados, id: this.proximoMovId++ };
    this.movimentos.push(mov);
    return mov;
  }
}

const sessao = { empresaId: 1, usuarioId: 7 };

test("1. entrada cria movimento e saldo gerencial", async () => {
  const repo = new RepoMemoria();
  const r = await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10,
    quantidade: 5,
    motivo: "compra gerencial",
    chaveIdempotencia: "e1",
  });
  assert.equal(r.saldo.saldo, "5.0000");
  assert.equal(r.movimento.tipoMovimento, "entrada");
  assert.equal(r.movimento.saldoApos, "5.0000");
  assert.equal(repo.movimentos.length, 1);
});

test("2. entrada repetida soma corretamente", async () => {
  const repo = new RepoMemoria();
  await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10, quantidade: 5, motivo: "a", chaveIdempotencia: "e2a",
  });
  const r = await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10, quantidade: 3.5, motivo: "b", chaveIdempotencia: "e2b",
  });
  assert.equal(r.saldo.saldo, "8.5000");
  assert.equal(repo.movimentos.length, 2);
});

test("3. saída reduz saldo e registra movimento", async () => {
  const repo = new RepoMemoria();
  await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10, quantidade: 10, motivo: "a", chaveIdempotencia: "e3a",
  });
  const r = await movimentarInsumoGerencial(repo, sessao, "saida", {
    materialId: 10, quantidade: 4, motivo: "consumo", chaveIdempotencia: "e3b",
  });
  assert.equal(r.saldo.saldo, "6.0000");
  assert.equal(r.movimento.tipoMovimento, "saida");
  assert.equal(r.movimento.saldoAnterior, "10.0000");
});

test("4. saída maior que o saldo é rejeitada", async () => {
  const repo = new RepoMemoria();
  await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10, quantidade: 2, motivo: "a", chaveIdempotencia: "e4a",
  });
  await assert.rejects(
    () => movimentarInsumoGerencial(repo, sessao, "saida", {
      materialId: 10, quantidade: 3, motivo: "excesso", chaveIdempotencia: "e4b",
    }),
    (e) => e instanceof ErroEstoqueGerencial && e.codigo === "SALDO_INSUFICIENTE",
  );
  assert.equal(repo.saldos.get("1:10").saldo, "2.0000");
  assert.equal(repo.movimentos.length, 1);
});

test("5. quantidade zero, negativa ou inválida é rejeitada", async () => {
  const repo = new RepoMemoria();
  for (const q of [0, -1, "abc", "", null]) {
    await assert.rejects(
      () => movimentarInsumoGerencial(repo, sessao, "entrada", {
        materialId: 10, quantidade: q, motivo: "x", chaveIdempotencia: `q-${q}`,
      }),
      (e) => e.codigo === "QUANTIDADE_INVALIDA",
    );
  }
  assert.equal(repo.movimentos.length, 0);
});

test("6. empresa não pode movimentar material de outra empresa", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => movimentarInsumoGerencial(repo, sessao, "entrada", {
      materialId: 20, quantidade: 1, motivo: "invasao", chaveIdempotencia: "e6",
    }),
    (e) => e.codigo === "VINCULO_EMPRESA",
  );
});

test("7. falha no lançamento não deixa saldo ou movimento parcial", async () => {
  const repo = new RepoMemoria();
  // wrap comTransacao para rollback simulado
  const originalSalvar = repo.salvarSaldoInsumo.bind(repo);
  repo.comTransacao = async (acao) => {
    const snapSaldos = new Map([...repo.saldos.entries()].map(([k, v]) => [k, { ...v }]));
    const snapMov = repo.movimentos.slice();
    const snapIds = { s: repo.proximoSaldoId, m: repo.proximoMovId };
    try {
      return await acao();
    } catch (e) {
      repo.saldos = snapSaldos;
      repo.movimentos = snapMov;
      repo.proximoSaldoId = snapIds.s;
      repo.proximoMovId = snapIds.m;
      throw e;
    }
  };
  repo.salvarSaldoInsumo = async (saldo) => {
    await originalSalvar(saldo);
    repo.falharNoMovimento = true;
  };
  await assert.rejects(
    () => movimentarInsumoGerencial(repo, sessao, "entrada", {
      materialId: 10, quantidade: 7, motivo: "rollback", chaveIdempotencia: "e7",
    }),
  );
  assert.equal(repo.saldos.size, 0);
  assert.equal(repo.movimentos.length, 0);
  assert.equal(repo.legadoMateriaisSaldo.get(10), 99);
});

test("8. duas saídas concorrentes não produzem saldo negativo", async () => {
  const repo = new RepoMemoria();
  const filas = new Map();

  repo.travarSaldoInsumo = async (empresaId, materialId) => {
    const k = repo.chaveSaldo(empresaId, materialId);
    const anterior = filas.get(k) ?? Promise.resolve();
    let liberar;
    const atual = new Promise((resolve) => { liberar = resolve; });
    filas.set(k, anterior.then(() => atual));
    await anterior;
    repo._liberarFila = liberar;
    const s = repo.saldos.get(k);
    return s ? { ...s } : null;
  };
  repo.salvarSaldoInsumo = async (saldo) => {
    const k = repo.chaveSaldo(saldo.empresaId, saldo.materialId);
    repo.saldos.set(k, { ...saldo });
    repo._liberarFila?.();
    repo._liberarFila = null;
  };
  const originalTx = repo.comTransacao.bind(repo);
  repo.comTransacao = async (acao) => {
    try {
      return await originalTx(acao);
    } catch (e) {
      repo._liberarFila?.();
      repo._liberarFila = null;
      throw e;
    }
  };

  await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10, quantidade: 10, motivo: "base", chaveIdempotencia: "e8a",
  });

  const resultados = await Promise.allSettled([
    movimentarInsumoGerencial(repo, sessao, "saida", {
      materialId: 10, quantidade: 7, motivo: "c1", chaveIdempotencia: "e8b",
    }),
    movimentarInsumoGerencial(repo, sessao, "saida", {
      materialId: 10, quantidade: 7, motivo: "c2", chaveIdempotencia: "e8c",
    }),
  ]);

  const ok = resultados.filter((r) => r.status === "fulfilled");
  const falha = resultados.filter((r) => r.status === "rejected");
  assert.equal(ok.length, 1);
  assert.equal(falha.length, 1);
  assert.equal(falha[0].reason.codigo, "SALDO_INSUFICIENTE");
  const saldo = Number(repo.saldos.get("1:10").saldo);
  assert.ok(saldo >= 0);
  assert.equal(q4(saldo), "3.0000");
});

test("9. saldo legado permanece inalterado na memória de isolamento", async () => {
  const repo = new RepoMemoria();
  await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10, quantidade: 12, motivo: "x", chaveIdempotencia: "e9",
  });
  assert.equal(repo.legadoMateriaisSaldo.get(10), 99);
  assert.equal(repo.legadoFiscal, 0);
});

test("10. histórico apresenta os movimentos persistidos", async () => {
  const repo = new RepoMemoria();
  await movimentarInsumoGerencial(repo, sessao, "entrada", {
    materialId: 10, quantidade: 8, motivo: "ent", chaveIdempotencia: "e10a",
  });
  await movimentarInsumoGerencial(repo, sessao, "saida", {
    materialId: 10, quantidade: 3, motivo: "sai", chaveIdempotencia: "e10b",
  });
  const hist = repo.movimentos.filter((m) => m.materialId === 10);
  assert.equal(hist.length, 2);
  assert.deepEqual(hist.map((m) => m.tipoMovimento), ["entrada", "saida"]);
  assert.equal(hist[1].saldoApos, "5.0000");
  assert.equal(hist[0].usuarioId, 7);
  assert.equal(hist[0].motivo, "ent");
});

test("motivo obrigatório e material inativo rejeitados", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => movimentarInsumoGerencial(repo, sessao, "entrada", {
      materialId: 10, quantidade: 1, motivo: "  ", chaveIdempotencia: "m1",
    }),
    (e) => e.codigo === "MOTIVO_OBRIGATORIO",
  );
  await assert.rejects(
    () => movimentarInsumoGerencial(repo, sessao, "entrada", {
      materialId: 11, quantidade: 1, motivo: "inativo", chaveIdempotencia: "m2",
    }),
    (e) => e.codigo === "MATERIAL_INATIVO",
  );
});
