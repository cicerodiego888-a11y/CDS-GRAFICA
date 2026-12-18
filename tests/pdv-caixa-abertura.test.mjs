import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroPdvCaixa,
  abrirCaixaSessao,
  statusHttpErroPdvCaixa,
  validarValorAbertura,
} from "../src/lib/pdv-caixa.ts";

class TerminaisMemoria {
  terminais = new Map();

  seed(t) {
    this.terminais.set(`${t.empresaId}:${t.id}`, { ...t });
  }

  async codigoEmUso() {
    return false;
  }
  async criar() {
    throw new Error("não usado");
  }
  async listar() {
    return [];
  }
  async buscarPorId(empresaId, id) {
    return this.terminais.get(`${empresaId}:${id}`) ?? null;
  }
  async atualizarAtivo() {
    return null;
  }
}

class CaixaMemoria {
  sessoes = [];
  movimentos = [];
  proximoSessao = 1;
  proximoMov = 1;
  falharMovimento = false;
  /** Simula unique parcial: uma aberta por (empresaId, terminalId). */
  get abertas() {
    return this.sessoes.filter((s) => s.status === "aberta");
  }

  async abrirAtomicamente(dados) {
    const conflito = this.abertas.find(
      (s) => s.empresaId === dados.empresaId && s.terminalId === dados.terminalId,
    );
    if (conflito) {
      throw new ErroPdvCaixa(
        "SESSAO_JA_ABERTA",
        "Já existe uma sessão de caixa aberta neste terminal.",
      );
    }

    // Unidade atômica em memória: só persiste se ambas as etapas ok.
    const sessao = {
      id: this.proximoSessao++,
      empresaId: dados.empresaId,
      terminalId: dados.terminalId,
      operadorId: dados.operadorId,
      status: "aberta",
      saldoAbertura: dados.saldoAbertura,
      abertoEm: new Date("2026-12-18T04:00:00.000Z"),
    };

    if (this.falharMovimento) {
      throw new ErroPdvCaixa(
        "MOVIMENTO_ABERTURA_FALHOU",
        "Falha ao registrar movimento de abertura.",
      );
    }

    const movimento = {
      id: this.proximoMov++,
      empresaId: dados.empresaId,
      tipo: "abertura",
      valor: dados.saldoAbertura,
      descricao: dados.descricaoMovimento,
      usuarioId: dados.operadorId,
      caixaSessaoId: sessao.id,
      criadoEm: new Date("2026-12-18T04:00:00.000Z"),
    };

    this.sessoes.push(sessao);
    this.movimentos.push(movimento);
    return { sessao: { ...sessao }, movimento: { ...movimento } };
  }
}

function deps(overrides = {}) {
  const terminais = new TerminaisMemoria();
  terminais.seed({
    id: 10,
    empresaId: 1,
    codigo: "CX-01",
    nome: "Caixa 1",
    ativo: true,
    criadoEm: new Date(),
  });
  terminais.seed({
    id: 11,
    empresaId: 1,
    codigo: "CX-02",
    nome: "Caixa 2",
    ativo: true,
    criadoEm: new Date(),
  });
  terminais.seed({
    id: 12,
    empresaId: 1,
    codigo: "OFF",
    nome: "Inativo",
    ativo: false,
    criadoEm: new Date(),
  });
  const caixa = new CaixaMemoria();
  return { terminais, caixa, ...overrides };
}

test("abertura válida cria sessão e movimento de abertura juntos", async () => {
  const d = deps();
  const r = await abrirCaixaSessao(d, {
    empresaId: 1,
    operadorId: 5,
    terminalId: 10,
    valorAbertura: 100.5,
  });
  assert.equal(r.sessao.status, "aberta");
  assert.equal(r.sessao.terminalId, 10);
  assert.equal(r.sessao.operadorId, 5);
  assert.equal(r.sessao.empresaId, 1);
  assert.equal(r.sessao.saldoAbertura, 100.5);
  assert.equal(r.movimento.tipo, "abertura");
  assert.equal(r.movimento.valor, 100.5);
  assert.equal(r.movimento.caixaSessaoId, r.sessao.id);
  assert.equal(r.movimento.usuarioId, 5);
  assert.match(r.movimento.descricao, /CX-01/);
  assert.equal(d.caixa.sessoes.length, 1);
  assert.equal(d.caixa.movimentos.length, 1);
});

test("terminal inexistente", async () => {
  const d = deps();
  await assert.rejects(
    () => abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 999, valorAbertura: 0 }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "TERMINAL_AUSENTE",
  );
  assert.equal(d.caixa.sessoes.length, 0);
  assert.equal(statusHttpErroPdvCaixa(new ErroPdvCaixa("TERMINAL_AUSENTE", "x")), 404);
});

test("terminal inativo", async () => {
  const d = deps();
  await assert.rejects(
    () => abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 12, valorAbertura: 10 }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "TERMINAL_INATIVO",
  );
  assert.equal(d.caixa.sessoes.length, 0);
  assert.equal(statusHttpErroPdvCaixa(new ErroPdvCaixa("TERMINAL_INATIVO", "x")), 409);
});

test("valor negativo ou inválido", () => {
  assert.throws(
    () => validarValorAbertura(-1),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "VALOR_NEGATIVO",
  );
  assert.throws(
    () => validarValorAbertura("abc"),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "VALOR_INVALIDO",
  );
  assert.throws(
    () => validarValorAbertura(null),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "VALOR_INVALIDO",
  );
  assert.equal(validarValorAbertura("0"), 0);
  assert.equal(validarValorAbertura("15,50"), 15.5);
});

test("permissão negada — rota exige caixa.abrir (asserção estrutural)", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const route = readFileSync(resolve("src/app/api/pdv/caixa/sessoes/route.ts"), "utf8");
  assert.match(route, /temPermissao\(sessao,\s*"caixa\.abrir"\)/);
  assert.match(route, /empresaId:\s*sessao\.empresa\.id/);
  assert.match(route, /operadorId:\s*sessao\.usuario\.id/);
  assert.doesNotMatch(route, /empresaId:\s*body\./);
  assert.doesNotMatch(route, /operadorId:\s*body\./);
});

test("empresa/operador do body não substituem a sessão (serviço só usa args explícitos)", async () => {
  const d = deps();
  const r = await abrirCaixaSessao(d, {
    empresaId: 1,
    operadorId: 77,
    terminalId: 10,
    valorAbertura: 0,
  });
  assert.equal(r.sessao.empresaId, 1);
  assert.equal(r.sessao.operadorId, 77);
  assert.equal(r.movimento.usuarioId, 77);
});

test("segunda abertura no mesmo terminal retorna conflito", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 20 });
  await assert.rejects(
    () => abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 5 }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "SESSAO_JA_ABERTA",
  );
  assert.equal(d.caixa.sessoes.length, 1);
  assert.equal(d.caixa.movimentos.length, 1);
  assert.equal(statusHttpErroPdvCaixa(new ErroPdvCaixa("SESSAO_JA_ABERTA", "x")), 409);
});

test("dois terminais diferentes podem ter sessões abertas simultaneamente", async () => {
  const d = deps();
  const a = await abrirCaixaSessao(d, {
    empresaId: 1,
    operadorId: 5,
    terminalId: 10,
    valorAbertura: 10,
  });
  const b = await abrirCaixaSessao(d, {
    empresaId: 1,
    operadorId: 6,
    terminalId: 11,
    valorAbertura: 20,
  });
  assert.notEqual(a.sessao.id, b.sessao.id);
  assert.equal(d.caixa.abertas.length, 2);
  assert.equal(d.caixa.movimentos.length, 2);
});

test("falha na criação do movimento provoca rollback da sessão", async () => {
  const d = deps();
  d.caixa.falharMovimento = true;
  await assert.rejects(
    () => abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "MOVIMENTO_ABERTURA_FALHOU",
  );
  assert.equal(d.caixa.sessoes.length, 0, "sessão não deve persistir sem movimento");
  assert.equal(d.caixa.movimentos.length, 0);
});
