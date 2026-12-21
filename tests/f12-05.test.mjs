import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ErroF12Configuracao,
  estadoF12Configuracao,
  parseF12Ativo,
  parseF12TerminalId,
  statusHttpErroF12Configuracao,
} from "../src/lib/f12-configuracao.ts";

const root = process.cwd();

async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

test("estado NULL e booleanos retornam configuracao explicita", () => {
  assert.deepEqual(estadoF12Configuracao(null), { configurado: false, ativo: null });
  assert.deepEqual(estadoF12Configuracao(false), { configurado: true, ativo: false });
  assert.deepEqual(estadoF12Configuracao(true), { configurado: true, ativo: true });
});

test("validacao de estado e terminal rejeita valores invalidos", () => {
  assert.equal(parseF12Ativo(false), false);
  assert.equal(parseF12Ativo(true), true);
  assert.equal(parseF12TerminalId("42"), 42);
  assert.equal(parseF12TerminalId(7), 7);
  assert.throws(() => parseF12Ativo(null), (error) => error.codigo === "F12_ATIVO_INVALIDO");
  assert.throws(() => parseF12TerminalId("0"), (error) => error.codigo === "TERMINAL_INVALIDO");
  assert.throws(() => parseF12TerminalId("1.2"), (error) => error.codigo === "TERMINAL_INVALIDO");
  assert.equal(statusHttpErroF12Configuracao(new ErroF12Configuracao("TERMINAL_AUSENTE", "")), 404);
});

test("contratos de API usam empresa autenticada e fontes novas sem fallback de caixa", async () => {
  const erp = await ler("src/app/api/erp/f12/estado/route.ts");
  const pdv = await ler("src/app/api/pdv/f12/estado/route.ts");
  const sessoes = await ler("src/app/api/pdv/f12/sessoes/route.ts");
  const repositorio = await ler("src/lib/f12-configuracao-db.ts");

  assert.match(erp, /sessao\.empresa\.id/);
  assert.match(erp, /configuracoes\.consultar/);
  assert.match(erp, /configuracoes\.alterar/);
  assert.match(erp, /consultarF12Erp|alterarF12Erp/);
  assert.doesNotMatch(erp, /caixaSessaoId|pdvCaixaSessoes|body\.empresaId/);

  assert.match(pdv, /terminalId/);
  assert.match(pdv, /sessao\.empresa\.id/);
  assert.match(pdv, /pdv\.visualizar/);
  assert.match(pdv, /caixa\.abrir/);
  assert.match(pdv, /consultarF12Terminal|alterarF12Terminal/);
  assert.doesNotMatch(pdv, /caixaSessaoId|pdvCaixaSessoes|body\.empresaId/);

  assert.match(sessoes, /410/);
  assert.doesNotMatch(sessoes, /listarSessoesF12Abertas|pdv-f12-db/);
  assert.match(repositorio, /empresas\.f12ErpAtivo/);
  assert.match(repositorio, /pdvTerminais\.f12Ativo/);
  assert.match(repositorio, /registrarAuditoria/);
  assert.doesNotMatch(repositorio, /pdvCaixaSessoes|f12AtivoSnapshot/);
});
