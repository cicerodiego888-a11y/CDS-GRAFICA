import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroPdvCaixa,
  consultarSessaoCaixaAberta,
  statusHttpErroPdvCaixa,
  validarTerminalId,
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

class ConsultaMemoria {
  sessoes = [];

  seed(s) {
    this.sessoes.push({ ...s });
  }

  async buscarAbertaPorTerminal(empresaId, terminalId) {
    const row = this.sessoes.find(
      (s) =>
        s.empresaId === empresaId &&
        s.terminalId === terminalId &&
        s.status === "aberta",
    );
    return row
      ? {
          id: row.id,
          empresaId: row.empresaId,
          terminalId: row.terminalId,
          operadorId: row.operadorId,
          status: "aberta",
          saldoAbertura: row.saldoAbertura,
          abertoEm: row.abertoEm,
        }
      : null;
  }
}

function base() {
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
    id: 20,
    empresaId: 2,
    codigo: "CX-OUTRA",
    nome: "Outra empresa",
    ativo: true,
    criadoEm: new Date(),
  });
  const consulta = new ConsultaMemoria();
  return { terminais, consulta };
}

test("sessão aberta encontrada", async () => {
  const d = base();
  const abertoEm = new Date("2026-12-18T05:00:00.000Z");
  d.consulta.seed({
    id: 3,
    empresaId: 1,
    terminalId: 10,
    operadorId: 9,
    status: "aberta",
    saldoAbertura: 50,
    abertoEm,
  });
  const sessao = await consultarSessaoCaixaAberta(d, { empresaId: 1, terminalId: 10 });
  assert.ok(sessao);
  assert.equal(sessao.id, 3);
  assert.equal(sessao.terminal.id, 10);
  assert.equal(sessao.terminal.codigo, "CX-01");
  assert.equal(sessao.operadorId, 9);
  assert.equal(sessao.status, "aberta");
  assert.equal(sessao.saldoAbertura, 50);
  assert.equal(sessao.abertoEm.toISOString(), abertoEm.toISOString());
});

test("nenhuma sessão aberta retorna null", async () => {
  const d = base();
  const sessao = await consultarSessaoCaixaAberta(d, { empresaId: 1, terminalId: 10 });
  assert.equal(sessao, null);
});

test("terminal inexistente", async () => {
  const d = base();
  await assert.rejects(
    () => consultarSessaoCaixaAberta(d, { empresaId: 1, terminalId: 999 }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "TERMINAL_AUSENTE",
  );
  assert.equal(statusHttpErroPdvCaixa(new ErroPdvCaixa("TERMINAL_AUSENTE", "x")), 404);
});

test("terminalId inválido", () => {
  assert.throws(
    () => validarTerminalId("abc"),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "TERMINAL_INVALIDO",
  );
  assert.throws(
    () => validarTerminalId(-1),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "TERMINAL_INVALIDO",
  );
});

test("sessão de outra empresa não é retornada", async () => {
  const d = base();
  d.consulta.seed({
    id: 8,
    empresaId: 2,
    terminalId: 10,
    operadorId: 1,
    status: "aberta",
    saldoAbertura: 1,
    abertoEm: new Date(),
  });
  // terminal 10 só existe na empresa 1; empresa 2 consulta terminal 20 sem sessão
  const naEmpresa2 = await consultarSessaoCaixaAberta(d, { empresaId: 2, terminalId: 20 });
  assert.equal(naEmpresa2, null);

  // empresa 1 não vê sessão seedada como empresa 2 mesmo com terminalId coincidente
  const naEmpresa1 = await consultarSessaoCaixaAberta(d, { empresaId: 1, terminalId: 10 });
  assert.equal(naEmpresa1, null);
});

test("sessão fechada não é retornada", async () => {
  const d = base();
  d.consulta.seed({
    id: 4,
    empresaId: 1,
    terminalId: 10,
    operadorId: 9,
    status: "fechada",
    saldoAbertura: 50,
    abertoEm: new Date(),
  });
  const sessao = await consultarSessaoCaixaAberta(d, { empresaId: 1, terminalId: 10 });
  assert.equal(sessao, null);
});

test("permissão negada — rota exige pdv.visualizar e empresa da sessão", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const route = readFileSync(resolve("src/app/api/pdv/caixa/sessoes/aberta/route.ts"), "utf8");
  assert.match(route, /temPermissao\(sessaoAuth,\s*"pdv\.visualizar"\)/);
  assert.match(route, /empresaId:\s*sessaoAuth\.empresa\.id/);
  assert.doesNotMatch(route, /empresaId:\s*.*searchParams/);
  assert.doesNotMatch(route, /operadorId:\s*.*searchParams/);
});
