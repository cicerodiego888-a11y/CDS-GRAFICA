import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ui = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");

test("Venda por Valor removida por completo da interface", () => {
  assert.doesNotMatch(ui, /VENDA POR VALOR|Venda por Valor|venda por valor/i);
  assert.doesNotMatch(ui, /valorBtn|valorOverlay|valorTitle|valorConfirm|valorCancel/);
  assert.doesNotMatch(ui, /Digite o valor \+ qtd de itens/);
  assert.doesNotMatch(ui, /data-act="valor"/);
  assert.doesNotMatch(ui, /setOverlay\("valor"\)/);
});

test("F2 não abre mais Venda por Valor", () => {
  assert.doesNotMatch(ui, /e\.key === "F2"/);
  // F2 não pode estar associado a nenhum overlay de valor
  assert.doesNotMatch(ui, /F2[\s\S]{0,80}setOverlay\("valor"\)/);
});

test("cabeçalho não sugere seleção ou troca de empresa por venda", () => {
  assert.doesNotMatch(ui, /Empresa da venda/);
  assert.doesNotMatch(ui, /overlay === "company"/);
  assert.doesNotMatch(ui, /setOverlay\("company"\)/);
  // empresa continua identificada apenas como dado da instalação/sessão
  assert.match(ui, /Empresa: \{empresaNome\}/);
});

test("terminal preservado para identificação operacional", async () => {
  const codigo = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  // CG-PDV-10: terminal exibido, mas sem seletor — vem exclusivamente da estação
  assert.match(codigo, /Terminal do PDV|terminal vinculado/i);
  assert.match(codigo, /Terminal: \$\{terminalSelecionado\.codigo\}/);
  assert.match(codigo, /consultarEstacao/);
  assert.doesNotMatch(codigo, /overlay === "terminal"|\/api\/pdv\/terminais\?apenasAtivos/);
});

test("venda normal por produto preservada", () => {
  assert.match(ui, /Itens da Venda/);
  assert.match(ui, /Código de barras \/ Código interno \/ PLU \/ Nome/);
  assert.match(ui, /FINALIZAR VENDA/);
  assert.match(ui, /lancarDaBusca/);
});
