import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { dinheiroEsperadoCentavos } from "../src/lib/caixa-fechamento-ui.ts";
import { ErroPdvCaixa } from "../src/lib/pdv-caixa.ts";
import {
  consultarMovimentacoesCaixa,
  registrarMovimentacaoCaixa,
  validarMotivoMovimentacao,
  validarTipoMovimentacao,
  validarValorMovimentacao,
} from "../src/lib/pdv-caixa-movimentacao.ts";

const ler = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

class TerminaisMemoria {
  terminais = new Map();
  seed(t) {
    this.terminais.set(`${t.empresaId}:${t.id}`, { ...t });
  }
  async buscarPorId(empresaId, id) {
    return this.terminais.get(`${empresaId}:${id}`) ?? null;
  }
}

/**
 * Repositório em memória que reproduz o contrato do -db:
 * sessão aberta por empresa+terminal, lock lógico, sangria ≤ esperado.
 */
class MovimentacaoMemoria {
  sessoes = [];
  movimentos = [];
  proximoId = 1;

  seedSessao(s) {
    this.sessoes.push({ status: "aberta", ...s });
  }

  async sessaoAbertaId(empresaId, terminalId) {
    const s = this.sessoes.find(
      (x) => x.empresaId === empresaId && x.terminalId === terminalId && x.status === "aberta",
    );
    return s?.id ?? null;
  }

  async registrarAtomico(dados) {
    const sessao = this.sessoes.find(
      (x) => x.empresaId === dados.empresaId && x.terminalId === dados.terminalId && x.status === "aberta",
    );
    if (!sessao) throw new ErroPdvCaixa("SESSAO_AUSENTE", "Nenhuma sessão de caixa aberta neste terminal.");

    if (dados.tipo === "sangria") {
      const movs = this.movimentos.filter((m) => m.caixaSessaoId === sessao.id && m.empresaId === dados.empresaId);
      const dinheiro = movs
        .filter((m) => m.tipo === "entrada" && String(m.formaPagamento).toLowerCase() === "dinheiro")
        .reduce((a, m) => a + m.valor, 0);
      const sup = movs.filter((m) => m.tipo === "suprimento").reduce((a, m) => a + m.valor, 0);
      const sang = movs.filter((m) => m.tipo === "sangria").reduce((a, m) => a + m.valor, 0);
      const esperado = Math.round((sessao.saldoAbertura + dinheiro + sup - sang) * 100) / 100;
      if (dados.valor > esperado + 1e-9) {
        throw new ErroPdvCaixa(
          "SANGRIA_EXCEDE_DISPONIVEL",
          `Sangria maior que o dinheiro esperado. Disponível: ${esperado.toFixed(2)}`,
        );
      }
    }

    const mov = {
      id: this.proximoId++,
      empresaId: dados.empresaId,
      tipo: dados.tipo,
      valor: dados.valor,
      formaPagamento: "Dinheiro",
      descricao: `${dados.tipo === "sangria" ? "Sangria" : "Suprimento"} — ${dados.motivo}`,
      usuarioId: dados.operadorId,
      caixaSessaoId: sessao.id,
      criadoEm: new Date().toISOString(),
    };
    this.movimentos.push(mov);
    return {
      caixaSessaoId: sessao.id,
      movimento: { id: mov.id, tipo: dados.tipo, valor: dados.valor, descricao: mov.descricao, criadoEm: mov.criadoEm },
    };
  }

  async listarPorSessao(empresaId, caixaSessaoId) {
    return this.movimentos
      .filter((m) => m.empresaId === empresaId && m.caixaSessaoId === caixaSessaoId)
      .map((m) => ({ ...m, usuarioNome: "Operador" }));
  }
}

function cenario() {
  const terminais = new TerminaisMemoria();
  terminais.seed({ empresaId: 10, id: 5, codigo: "PDV-01", nome: "Caixa 1", ativo: true });
  terminais.seed({ empresaId: 20, id: 7, codigo: "PDV-02", nome: "Caixa 2", ativo: true });
  const mov = new MovimentacaoMemoria();
  mov.seedSessao({ id: 100, empresaId: 10, terminalId: 5, operadorId: 1, saldoAbertura: 100 });
  mov.seedSessao({ id: 200, empresaId: 20, terminalId: 7, operadorId: 2, saldoAbertura: 50 });
  mov.seedSessao({ id: 300, empresaId: 10, terminalId: 5, operadorId: 1, saldoAbertura: 10, status: "fechada" });
  mov.movimentos.push(
    { id: 1, empresaId: 10, tipo: "entrada", valor: 80, formaPagamento: "Dinheiro", caixaSessaoId: 100 },
    { id: 2, empresaId: 10, tipo: "entrada", valor: 40, formaPagamento: "PIX", caixaSessaoId: 100 },
    { id: 3, empresaId: 20, tipo: "entrada", valor: 30, formaPagamento: "Dinheiro", caixaSessaoId: 200 },
  );
  const deps = { terminais, movimentacao: mov };
  return { deps, mov };
}

const base = { empresaId: 10, operadorId: 1, terminalId: 5 };

test("sangria válida registra movimento vinculado à sessão", async () => {
  const { deps, mov } = cenario();
  const r = await registrarMovimentacaoCaixa(deps, { ...base, tipo: "sangria", valor: 50, motivo: "troco" });
  assert.equal(r.caixaSessaoId, 100);
  assert.equal(r.movimento.tipo, "sangria");
  assert.equal(r.movimento.valor, 50);
  assert.equal(mov.movimentos.at(-1).caixaSessaoId, 100);
});

test("sangria superior ao dinheiro esperado é bloqueada", async () => {
  const { deps } = cenario();
  // esperado = 100 + 80(dinheiro) + 0 − 0 = 180; PIX não entra na gaveta
  await assert.rejects(
    registrarMovimentacaoCaixa(deps, { ...base, tipo: "sangria", valor: 200, motivo: "excesso" }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "SANGRIA_EXCEDE_DISPONIVEL",
  );
});

test("sangria no limite exato do esperado é aceita", async () => {
  const { deps } = cenario();
  const r = await registrarMovimentacaoCaixa(deps, { ...base, tipo: "sangria", valor: 180, motivo: "limite" });
  assert.equal(r.movimento.valor, 180);
});

test("suprimento válido aumenta o esperado e permite sangria maior depois", async () => {
  const { deps } = cenario();
  const excede = (e) => e instanceof ErroPdvCaixa && e.codigo === "SANGRIA_EXCEDE_DISPONIVEL";
  await assert.rejects(
    registrarMovimentacaoCaixa(deps, { ...base, tipo: "sangria", valor: 190, motivo: "antes" }),
    excede,
  );
  await registrarMovimentacaoCaixa(deps, { ...base, tipo: "suprimento", valor: 30, motivo: "reforço" });
  const r = await registrarMovimentacaoCaixa(deps, { ...base, tipo: "sangria", valor: 200, motivo: "depois" });
  assert.equal(r.movimento.valor, 200);
});

test("movimento fica vinculado à sessão correta do terminal", async () => {
  const { deps, mov } = cenario();
  await registrarMovimentacaoCaixa(deps, { ...base, tipo: "suprimento", valor: 10, motivo: "troco" });
  const itens = await consultarMovimentacoesCaixa(deps, { empresaId: 10, terminalId: 5 });
  assert.equal(itens.length, 3); // 2 entradas semeadas + 1 suprimento
  const novo = itens.find((m) => m.tipo === "suprimento");
  assert.equal(novo?.valor, 10);
  assert.equal(mov.movimentos.at(-1).caixaSessaoId, 100);
});

test("isolamento entre empresas e terminais", async () => {
  const { deps } = cenario();
  // empresa 20 não sangra na sessão da empresa 10
  await assert.rejects(
    registrarMovimentacaoCaixa(deps, { empresaId: 20, operadorId: 2, terminalId: 7, tipo: "sangria", valor: 999, motivo: "x" }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "SANGRIA_EXCEDE_DISPONIVEL",
  );
  // terminal de outra empresa não resolve sessão
  await assert.rejects(
    registrarMovimentacaoCaixa(deps, { empresaId: 10, operadorId: 1, terminalId: 7, tipo: "sangria", valor: 1, motivo: "x" }),
    (e) => e instanceof ErroPdvCaixa,
  );
});

test("sessão fechada não aceita movimentação", async () => {
  const { deps } = cenario();
  // terminal 5 tem sessão aberta (100) e fechada (300); registrar usa a aberta.
  // Para provar o bloqueio, esvaziamos a aberta:
  const mov = deps.movimentacao;
  mov.sessoes.find((s) => s.id === 100).status = "fechada";
  await assert.rejects(
    registrarMovimentacaoCaixa(deps, { ...base, tipo: "suprimento", valor: 5, motivo: "tarde" }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "SESSAO_AUSENTE",
  );
});

test("validações de entrada: tipo, valor e motivo", () => {
  assert.equal(validarTipoMovimentacao("sangria"), "sangria");
  assert.equal(validarTipoMovimentacao("suprimento"), "suprimento");
  assert.throws(() => validarTipoMovimentacao("saida"), /TIPO_MOVIMENTACAO_INVALIDO|inválido/i);
  assert.equal(validarValorMovimentacao("10,50"), 10.5);
  assert.throws(() => validarValorMovimentacao("0"), /maior que zero|VALOR_INVALIDO/i);
  assert.throws(() => validarValorMovimentacao("-5"), ErroPdvCaixa);
  assert.equal(validarMotivoMovimentacao("  troco  "), "troco");
  assert.throws(() => validarMotivoMovimentacao("   "), /motivo/i);
});

test("fórmula do esperado reflete suprimentos e sangrias vinculados", () => {
  // esperado = abertura + dinheiro + suprimentos − sangrias (somente sessão)
  const esperado = dinheiroEsperadoCentavos({
    saldoInicial: 100,
    totalDinheiro: 80,
    suprimentos: 30,
    sangrias: 50,
  });
  assert.equal(esperado, 16000);
});

test("rota, serviço e UI implementados sem aceitar caixaSessaoId do renderer", async () => {
  const rota = await ler("src/app/api/pdv/caixa/sessoes/movimentacoes/route.ts");
  const servico = await ler("src/lib/pdv-caixa-movimentacao.ts");
  const db = await ler("src/lib/pdv-caixa-movimentacao-db.ts");
  const ui = await ler("src/components/caixa-fechamento.tsx");

  assert.match(rota, /caixa\.movimentar/);
  assert.match(rota, /carregarResumoFechamentoCaixa/, "POST deve devolver resumo atualizado");
  assert.doesNotMatch(servico, /body\.caixaSessaoId|entrada\.caixaSessaoId/);
  assert.match(db, /status, "aberta"|status.*aberta/);
  assert.match(db, /SANGRIA_EXCEDE_DISPONIVEL/);
  assert.match(db, /for\("update"\)/);
  assert.match(ui, /Movimentações do caixa/);
  assert.match(ui, /setResumoVivo/);
  assert.match(ui, /sessoes\/movimentacoes/);
});
