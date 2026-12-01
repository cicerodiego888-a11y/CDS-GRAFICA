import assert from "node:assert/strict";
import test from "node:test";
import { access, readFile } from "node:fs/promises";
import { ErroEstoqueGerencial } from "../src/lib/estoque-gerencial.ts";
import { inventariarInsumoGerencial } from "../src/lib/estoque-gerencial-movimentacao.ts";
import { resolverChaveSessaoInventario } from "../src/lib/inventario-sessao.ts";

class RepoInventario {
  constructor(saldo = "10.0000") {
    this.material = { id: 10, ativo: true };
    this.saldo = {
      id: 1, empresaId: 1, materialId: 10, saldo,
      saldoReservado: "0.0000", custoMedio: "0.0000",
    };
    this.movimentos = [];
  }
  async comTransacao(acao) {
    const saldoAntes = this.saldo ? { ...this.saldo } : null;
    const movimentosAntes = this.movimentos.map((m) => ({ ...m }));
    try { return await acao(); } catch (e) {
      this.saldo = saldoAntes;
      this.movimentos = movimentosAntes;
      throw e;
    }
  }
  async materialDaEmpresa(e, m) { return e === 1 && m === 10 ? { id: m } : null; }
  async itemDaEmpresa() { return null; }
  async materialAtivoDaEmpresa(e, m) { return e === 1 && m === 10 ? this.material : null; }
  async travarSaldoInsumo() { return { ...this.saldo }; }
  async criarSaldoInsumo(d) { this.saldo = { id: 1, ...d }; return { ...this.saldo }; }
  async salvarSaldoInsumo(s) { this.saldo = { ...s }; }
  async buscarMovimentoPorChave(e, chave) { return this.movimentos.find((m) => m.empresaId === e && m.chaveIdempotencia === chave) ?? null; }
  async criarMovimento(d) {
    if (this.falhar) throw new Error("falha transacional");
    const m = { ...d, id: this.movimentos.length + 1 };
    this.movimentos.push(m);
    return m;
  }
}

const sessao = { empresaId: 1, usuarioId: 7 };
const entrada = (contagem, abertura = "10.0000", chave = "inv") => ({
  materialId: 10, contagem, saldoEsperadoNaAbertura: abertura,
  motivo: "inventário mensal", chaveIdempotencia: chave,
});

test("Sprint 9: contagem igual não cria ajuste", async () => {
  const repo = new RepoInventario();
  const r = await inventariarInsumoGerencial(repo, sessao, entrada("10.0000"));
  assert.equal(r.diferenca, "0.0000");
  assert.equal(r.movimentoAjuste, null);
  assert.equal(r.movimentoInventario.tipoMovimento, "inventario");
});

test("Sprint 9: contagem maior gera ajuste positivo", async () => {
  const repo = new RepoInventario();
  const r = await inventariarInsumoGerencial(repo, sessao, entrada("13.0000"));
  assert.equal(r.diferenca, "+3.0000");
  assert.equal(r.movimentoAjuste.tipoMovimento, "ajuste");
  assert.equal(repo.saldo.saldo, "13.0000");
});

test("Sprint 9: contagem menor gera ajuste negativo", async () => {
  const repo = new RepoInventario();
  const r = await inventariarInsumoGerencial(repo, sessao, entrada("7.0000"));
  assert.equal(r.diferenca, "-3.0000");
  assert.equal(r.movimentoAjuste.tipoMovimento, "ajuste");
  assert.equal(repo.saldo.saldo, "7.0000");
});

test("Sprint 9: contagem zero é permitida", async () => {
  const repo = new RepoInventario();
  const r = await inventariarInsumoGerencial(repo, sessao, entrada("0.0000"));
  assert.equal(r.saldo.saldo, "0.0000");
  assert.equal(r.diferenca, "-10.0000");
});

test("Sprint 9: quantidade inválida ou negativa é rejeitada", async () => {
  for (const q of ["-1", "abc", "", null]) {
    const repo = new RepoInventario();
    await assert.rejects(
      () => inventariarInsumoGerencial(repo, sessao, entrada(q)),
      (e) => e instanceof ErroEstoqueGerencial && e.codigo === "QUANTIDADE_INVALIDA",
    );
  }
});

test("Sprint 9: material de outra empresa é rejeitado", async () => {
  const repo = new RepoInventario();
  await assert.rejects(
    () => inventariarInsumoGerencial(repo, { empresaId: 2, usuarioId: 7 }, entrada("10.0000")),
    (e) => e.codigo === "VINCULO_EMPRESA",
  );
});

test("Sprint 9: confirmação duplicada não duplica ajuste", async () => {
  const repo = new RepoInventario();
  await inventariarInsumoGerencial(repo, sessao, entrada("12.0000"));
  const r2 = await inventariarInsumoGerencial(repo, sessao, entrada("12.0000"));
  assert.equal(r2.idempotente, true);
  assert.equal(repo.movimentos.filter((m) => m.tipoMovimento === "ajuste").length, 1);
});

test("Sprint 9: chave da sessão persiste em reload e só gira ao encerrar", () => {
  const dados = new Map();
  const armazenamento = {
    getItem: (chave) => dados.get(chave) ?? null,
    setItem: (chave, valor) => dados.set(chave, valor),
  };
  let sequencia = 0;
  const gerar = () => `sessao-${++sequencia}`;

  const primeira = resolverChaveSessaoInventario(armazenamento, "1:10", undefined, gerar);
  const reload = resolverChaveSessaoInventario(armazenamento, "1:10", undefined, gerar);
  assert.equal(reload, primeira);

  const seguinte = resolverChaveSessaoInventario(armazenamento, "1:10", primeira, gerar);
  const reloadAposConclusao = resolverChaveSessaoInventario(armazenamento, "1:10", primeira, gerar);
  assert.notEqual(seguinte, primeira);
  assert.equal(reloadAposConclusao, seguinte);
  assert.notEqual(resolverChaveSessaoInventario(armazenamento, "1:11", undefined, gerar), seguinte);
});

test("Sprint 9: inventário exige chave estável fornecida pelo formulário", async () => {
  const repo = new RepoInventario();
  await assert.rejects(
    () => inventariarInsumoGerencial(repo, sessao, { ...entrada("10.0000"), chaveIdempotencia: "" }),
    (e) => e instanceof ErroEstoqueGerencial && e.codigo === "CHAVE_INVALIDA",
  );
});

test("Sprint 9: falha transacional não deixa saldo ou movimento parcial", async () => {
  const repo = new RepoInventario();
  const saldoAntes = repo.saldo.saldo;
  repo.falhar = true;
  await assert.rejects(() => inventariarInsumoGerencial(repo, sessao, entrada("12.0000")));
  assert.equal(repo.saldo.saldo, saldoAntes);
  assert.equal(repo.movimentos.length, 0);
});

test("Sprint 9: alteração concorrente do saldo é detectada", async () => {
  const repo = new RepoInventario();
  await assert.rejects(
    () => inventariarInsumoGerencial(repo, sessao, entrada("12.0000", "9.0000")),
    (e) => e.codigo === "VERSAO_SALDO_ALTERADA",
  );
});

test("Sprint 9: histórico registra contagem, diferença e saldo final", async () => {
  const repo = new RepoInventario();
  const r = await inventariarInsumoGerencial(repo, sessao, entrada("13.0000"));
  const payload = JSON.parse(r.movimentoInventario.payloadCanonico);
  assert.equal(payload.contagem, "13.0000");
  assert.equal(payload.diferenca, "+3.0000");
  assert.equal(r.movimentoInventario.saldoApos, "13.0000");
});

test("Sprint 9: isolamento legado e fiscal permanece intacto", async () => {
  const repo = new RepoInventario();
  repo.legado = 99;
  repo.fiscal = 42;
  await inventariarInsumoGerencial(repo, sessao, entrada("12.0000"));
  assert.equal(repo.legado, 99);
  assert.equal(repo.fiscal, 42);
});

test("Sprint 9: arquivos e contratos existem sem migration 0014", async () => {
  await access("src/lib/estoque-gerencial-movimentacao.ts");
  await access("src/app/(app)/estoque-gerencial/page.tsx");
  await access("src/app/(app)/estoque-gerencial/inventario-insumo-form.tsx");
  await access("src/app/(app)/estoque-gerencial/actions.ts");
  const form = await readFile("src/app/(app)/estoque-gerencial/inventario-insumo-form.tsx", "utf8");
  assert.match(form, /sessionStorage/);
  assert.match(form, /chaveEncerrada/);
  assert.match(form, /confirmarRef\.current\.disabled = false/);
  const migration = await readFile("src/db/migrations/0013_estoque_gerencial_independente.sql", "utf8");
  assert.match(migration, /'inventario'/);
  assert.match(migration, /'ajuste'/);
  await assert.rejects(() => access("src/db/migrations/0014_estoque_gerencial_insumos.sql"));
});
