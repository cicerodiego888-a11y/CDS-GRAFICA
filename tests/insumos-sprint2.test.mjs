import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const raiz = new URL("..", import.meta.url);

async function ler(rel) {
  return readFile(new URL(rel, raiz), "utf8");
}

test("rotas de cadastro de insumos existem", async () => {
  for (const rota of [
    "src/app/(app)/insumos/page.tsx",
    "src/app/(app)/insumos/novo/page.tsx",
    "src/app/(app)/insumos/[id]/page.tsx",
    "src/app/(app)/insumos/form.tsx",
    "src/app/(app)/insumos/actions.ts",
    "src/lib/insumos-cadastro.ts",
  ]) {
    await access(new URL(rota, raiz));
  }
});

test("listagem tem busca e link de cadastro", async () => {
  const pagina = await ler("src/app/(app)/insumos/page.tsx");
  assert.match(pagina, /name="q"/);
  assert.match(pagina, /href=\{?["']\/insumos\/novo["']\}?|href="\/insumos\/novo"/);
  assert.match(pagina, /ilike\(materiais\.(nome|codigo)/);
  assert.match(pagina, /Flash/);
  assert.match(pagina, /CadastroPaginacao/);
  assert.match(pagina, /porPagina/);
  assert.equal(pagina.includes("AreaIntro"), false);
  assert.equal(pagina.includes("Finalidade desta área"), false);
  assert.equal(pagina.includes("dados simulados"), false);
  assert.equal(pagina.includes("saldoInicial"), false);
});

test("action grava só em materiais e nunca altera saldo no update", async () => {
  const actions = await ler("src/app/(app)/insumos/actions.ts");
  assert.match(actions, /salvarInsumoAction/);
  assert.match(actions, /insert\(materiais\)/);
  assert.match(actions, /saldo:\s*0/);
  assert.match(actions, /update\(materiais\)\.set\(/);
  assert.equal(actions.includes("saldoInicial"), false);
  assert.equal(actions.includes("movimentacoesEstoque"), false);
  assert.equal(actions.includes("estoqueSaldos"), false);
  assert.equal(actions.includes("insert(itens)"), false);
  const setUpdate = actions.match(/atualizar:[\s\S]*?\.set\(\{([\s\S]*?)\}\)/)?.[1] ?? "";
  assert.ok(setUpdate.includes("codigo:"));
  assert.equal(/\bsaldo\s*:/.test(setUpdate), false);
});

test("serviço de cadastro valida unicidade e não movimenta estoque", async () => {
  const svc = await ler("src/lib/insumos-cadastro.ts");
  assert.match(svc, /CODIGO_DUPLICADO/);
  assert.match(svc, /NOME_OBRIGATORIO/);
  assert.equal(svc.includes("movimentacoes"), false);
  assert.equal(svc.includes("saldoInicial"), false);
});

test("formulario não oferece saldo inicial", async () => {
  const form = await ler("src/app/(app)/insumos/form.tsx");
  assert.match(form, /salvarInsumoAction/);
  assert.match(form, /name="ativo"/);
  assert.equal(form.includes("saldoInicial"), false);
  assert.equal(form.includes("name=\"saldo\""), false);
});
