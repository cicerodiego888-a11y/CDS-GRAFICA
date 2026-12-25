import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const raiz = new URL("..", import.meta.url);

async function ler(rel) {
  return readFile(new URL(rel, raiz), "utf8");
}

test("rotas de produtos comerciais existem", async () => {
  for (const rota of [
    "src/app/(app)/produtos-comerciais/page.tsx",
    "src/app/(app)/produtos-comerciais/novo/page.tsx",
    "src/app/(app)/produtos-comerciais/[id]/page.tsx",
    "src/app/(app)/produtos-comerciais/form.tsx",
    "src/app/(app)/produtos-comerciais/actions.ts",
    "src/lib/produtos-comerciais-cadastro.ts",
  ]) {
    await access(new URL(rota, raiz));
  }
});

test("listagem filtra somente produtoRevenda e tem busca", async () => {
  const pagina = await ler("src/app/(app)/produtos-comerciais/page.tsx");
  assert.match(pagina, /produtoRevenda,\s*true/);
  assert.match(pagina, /name="q"/);
  assert.match(pagina, /\/produtos-comerciais\/novo/);
  assert.match(pagina, /Flash/);
  assert.match(pagina, /CadastroPaginacao/);
  assert.match(pagina, /porPagina/);
  assert.equal(pagina.includes("AreaIntro"), false);
  assert.equal(pagina.includes("insert(materiais)"), false);
  assert.equal(pagina.includes("dados simulados"), false);
});

test("action força finalidade comercial e não grava em materiais", async () => {
  const actions = await ler("src/app/(app)/produtos-comerciais/actions.ts");
  assert.match(actions, /salvarProdutoComercialAction/);
  assert.match(actions, /produtoRevenda:\s*true/);
  assert.match(actions, /eq\(itens\.produtoRevenda,\s*true\)/);
  assert.match(actions, /saldoEstoque:\s*0/);
  assert.equal(actions.includes("insert(materiais)"), false);
  assert.equal(actions.includes("movimentacoesEstoque"), false);
  assert.equal(actions.includes("estoqueSaldos"), false);
  const setUpdate = actions.match(/atualizar:[\s\S]*?\.set\(\{([\s\S]*?)\}\)/)?.[1] ?? "";
  assert.ok(setUpdate.includes("produtoRevenda: true"));
  assert.equal(/\bsaldoEstoque\s*:/.test(setUpdate), false);
});

test("serviço valida finalidade e unicidade", async () => {
  const svc = await ler("src/lib/produtos-comerciais-cadastro.ts");
  assert.match(svc, /produtoRevenda:\s*true/);
  assert.match(svc, /NAO_COMERCIAL/);
  assert.match(svc, /salvarItemCatalogo/);
  assert.equal(svc.includes("materiais"), false);
});

test("formulario não oferece campos de produção gráfica", async () => {
  const form = await ler("src/app/(app)/produtos-comerciais/form.tsx");
  assert.match(form, /salvarProdutoComercialAction/);
  assert.equal(form.includes("unidadeProducao"), false);
  assert.equal(form.includes("ficha"), false);
  assert.equal(form.includes("produto_grafico"), false);
  assert.equal(form.includes("saldoEstoque"), false);
});
