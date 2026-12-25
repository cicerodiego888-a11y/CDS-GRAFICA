import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const raiz = new URL("..", import.meta.url);
async function ler(rel) {
  return readFile(new URL(rel, raiz), "utf8");
}

test("rotas de produtos/serviços gráficos existem", async () => {
  for (const rota of [
    "src/app/(app)/produtos-servicos-graficos/page.tsx",
    "src/app/(app)/produtos-servicos-graficos/novo/page.tsx",
    "src/app/(app)/produtos-servicos-graficos/[id]/page.tsx",
    "src/app/(app)/produtos-servicos-graficos/form.tsx",
    "src/app/(app)/produtos-servicos-graficos/actions.ts",
    "src/lib/produtos-graficos-cadastro.ts",
  ]) {
    await access(new URL(rota, raiz));
  }
});

test("listagem exclui revenda e tem busca", async () => {
  const pagina = await ler("src/app/(app)/produtos-servicos-graficos/page.tsx");
  assert.match(pagina, /produtoRevenda,\s*false/);
  assert.match(pagina, /name="q"/);
  assert.match(pagina, /produtos-servicos-graficos\/novo/);
  assert.match(pagina, /Flash/);
  assert.match(pagina, /CadastroPaginacao/);
  assert.match(pagina, /porPagina/);
  assert.equal(pagina.includes("AreaIntro"), false);
  assert.equal(pagina.includes("dados simulados"), false);
});

test("action força não comercial e ficha rejeita comercial", async () => {
  const actions = await ler("src/app/(app)/produtos-servicos-graficos/actions.ts");
  assert.match(actions, /salvarProdutoGraficoAction/);
  assert.match(actions, /produtoRevenda:\s*false/);
  assert.match(actions, /eq\(itens\.produtoRevenda,\s*false\)/);
  assert.match(actions, /adicionarFichaGraficaAction/);
  assert.match(actions, /Ficha técnica não é permitida para produto comercial/);
  assert.match(actions, /insert\(materiais\)|materiais\.id/);
  assert.equal(actions.includes("insert(materiais)"), false);
  assert.equal(/\bsaldoEstoque\s*:/.test(actions.match(/atualizar:[\s\S]*?\.set\(\{([\s\S]*?)\}\)/)?.[1] ?? ""), false);
});

test("formulario distingue produto e serviço", async () => {
  const form = await ler("src/app/(app)/produtos-servicos-graficos/form.tsx");
  assert.match(form, /produto_grafico/);
  assert.match(form, /Serviço gráfico/);
  assert.match(form, /unidadeProducao/);
  assert.match(form, /codigoServico/);
  assert.equal(form.includes("produtoRevenda"), true);
});

test("serviço de cadastro bloqueia comercial", async () => {
  const svc = await ler("src/lib/produtos-graficos-cadastro.ts");
  assert.match(svc, /ITEM_COMERCIAL/);
  assert.match(svc, /produtoRevenda:\s*false/);
  assert.match(svc, /salvarItemCatalogo/);
});
