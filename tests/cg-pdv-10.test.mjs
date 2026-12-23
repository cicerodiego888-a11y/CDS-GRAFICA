import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ler = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const ui = "src/components/pdv-operacao.tsx";
const abertura = "src/components/caixa-abertura.tsx";
const paginaAbertura = "src/app/(pdv)/pdv/abertura/page.tsx";

test("PDV não lista nem seleciona terminais — terminal vem só da estação", async () => {
  const codigo = await ler(ui);
  assert.doesNotMatch(codigo, /\/api\/pdv\/terminais/);
  assert.doesNotMatch(codigo, /setTerminais|terminais\.map|terminais\.length/);
  assert.doesNotMatch(codigo, /overlay === "terminal"/);
  assert.doesNotMatch(codigo, /setOverlay\("terminal"\)/);
  assert.match(codigo, /consultarEstacao/);
  assert.match(codigo, /situacao === "vinculada"/);
  assert.match(codigo, /setTerminalId\(terminal\.id\)/);
});

test("estação sem vínculo bloqueia caixa e venda com mensagem de aprovação ERP", async () => {
  const codigo = await ler(ui);
  assert.match(codigo, /identificação e aprovação pelo ERP/);
  assert.match(codigo, /Estação não identificada/);
  // terminalId só é definido dentro do ramo situacao === "vinculada"
  const idxVinculo = codigo.indexOf('situacao === "vinculada"');
  const idxSet = codigo.indexOf("setTerminalId(terminal.id)");
  assert.ok(idxVinculo > -1 && idxSet > idxVinculo);
});

test("Abertura de caixa resolve terminal exclusivamente pela estação", async () => {
  const codigo = await ler(abertura);
  const pagina = await ler(paginaAbertura);
  assert.doesNotMatch(codigo, /\/api\/pdv\/terminais/);
  assert.doesNotMatch(codigo, /<select/);
  assert.doesNotMatch(codigo, /terminalIdInicial/);
  assert.doesNotMatch(pagina, /terminalIdInicial|searchParams/);
  assert.match(codigo, /consultarEstacao/);
  assert.match(codigo, /situacao === "vinculada"/);
  assert.match(codigo, /aprovação pelo ERP/);
});

test("origem da venda removida da interface", async () => {
  const codigo = await ler(ui);
  assert.doesNotMatch(codigo, /Origem da Venda|origem-strip|LOJA FÍSICA/);
  // origemCatalogo por produto é regra interna de estoque — deve permanecer
  assert.match(codigo, /origemCatalogo/);
});

test("identidade visual do terminal preservada sem seletor", async () => {
  const codigo = await ler(ui);
  assert.match(codigo, /Terminal: \$\{terminalSelecionado\.codigo\}/);
  assert.match(codigo, /Terminal do PDV|terminal vinculado/i);
});
