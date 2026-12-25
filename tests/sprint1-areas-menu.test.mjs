import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const rotas = [
  "src/app/(app)/insumos/page.tsx",
  "src/app/(app)/produtos-comerciais/page.tsx",
  "src/app/(app)/produtos-servicos-graficos/page.tsx",
  "src/app/(app)/estoque-gerencial/page.tsx",
];

test("as quatro areas da sprint 1 existem como paginas reais", async () => {
  for (const rota of rotas) {
    await access(new URL(`../${rota}`, import.meta.url));
    const codigo = await readFile(new URL(`../${rota}`, import.meta.url), "utf8");
    assert.match(codigo, /PageHeader/);
    assert.equal(codigo.includes("dados simulados"), false);
  }
});

test("listagens de cadastro nao exibem finalidade, indicadores nem recursos", async () => {
  for (const rota of [
    "src/app/(app)/insumos/page.tsx",
    "src/app/(app)/produtos-comerciais/page.tsx",
    "src/app/(app)/produtos-servicos-graficos/page.tsx",
  ]) {
    const codigo = await readFile(new URL(`../${rota}`, import.meta.url), "utf8");
    assert.equal(codigo.includes("AreaIntro"), false);
    assert.equal(codigo.includes("AreaResumo"), false);
    assert.equal(codigo.includes("AreaRecursos"), false);
    assert.equal(codigo.includes("Finalidade desta área"), false);
    assert.match(codigo, /name="q"/);
    assert.match(codigo, /SituacaoCadastro/);
    assert.match(codigo, /AcoesCadastro/);
    assert.match(codigo, /CadastroPaginacao/);
    assert.match(codigo, /lerPaginacaoCadastro/);
    assert.match(codigo, /CADASTRO_LIMITE_MAXIMO|calcularPaginacaoCadastro/);
  }
});

test("estoque gerencial preserva o quadro de finalidade da area", async () => {
  const codigo = await readFile(new URL("../src/app/(app)/estoque-gerencial/page.tsx", import.meta.url), "utf8");
  assert.match(codigo, /AreaIntro|finalidade/i);
  assert.match(codigo, /pendente/i);
});

test("menu principal expoe as quatro areas e preserva a Central de Entradas", async () => {
  const menu = await readFile(new URL("../src/components/sidebar.tsx", import.meta.url), "utf8");
  assert.match(menu, /href: "\/insumos"/);
  assert.match(menu, /href: "\/produtos-comerciais"/);
  assert.match(menu, /href: "\/produtos-servicos-graficos"/);
  assert.match(menu, /href: "\/estoque-gerencial"/);
  assert.match(menu, /href: "\/central-entradas-nfe"/);
  assert.match(menu, /Central de Entradas NF-e/);
});

test("estoque gerencial declara independencia fiscal e nao mistura contextos na consulta", async () => {
  const pagina = await readFile(new URL("../src/app/(app)/estoque-gerencial/page.tsx", import.meta.url), "utf8");
  assert.match(pagina, /contexto,\s*"gerencial"/);
  assert.match(pagina, /independente da emissão|Não depende de documentos fiscais/i);
  assert.match(pagina, /Não mistura saldo gerencial com saldo fiscal/i);
  assert.equal(pagina.includes("emitirNFe"), false);
});
