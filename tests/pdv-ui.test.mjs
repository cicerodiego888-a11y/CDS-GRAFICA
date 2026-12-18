import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const pagina = "src/app/(app)/pdv/page.tsx";
const ui = "src/components/pdv-operacao.tsx";
const menu = "src/components/sidebar.tsx";

test("página PDV existe e exige pdv.visualizar", async () => {
  await access(new URL(`../${pagina}`, import.meta.url));
  const codigo = await readFile(new URL(`../${pagina}`, import.meta.url), "utf8");
  assert.match(codigo, /exigirPermissao\("pdv\.visualizar"\)/);
  assert.match(codigo, /PdvOperacao/);
  assert.equal(codigo.includes("dados simulados"), false);
});

test("menu expõe PDV com permissão pdv.visualizar", async () => {
  const codigo = await readFile(new URL(`../${menu}`, import.meta.url), "utf8");
  assert.match(codigo, /href: "\/pdv"/);
  assert.match(codigo, /permissao: "pdv\.visualizar"/);
});

test("UI consulta terminais, caixa, produtos e recalcula carrinho no servidor", async () => {
  const codigo = await readFile(new URL(`../${ui}`, import.meta.url), "utf8");
  assert.match(codigo, /\/api\/pdv\/terminais\?apenasAtivos=1/);
  assert.match(codigo, /\/api\/pdv\/caixa\/sessoes\/aberta\?terminalId=/);
  assert.match(codigo, /\/api\/pdv\/produtos\?/);
  assert.match(codigo, /\/api\/pdv\/carrinho\/calcular/);
  assert.match(codigo, /produtoId/);
  assert.match(codigo, /quantidade/);
  assert.match(codigo, /produto_comercial/);
  assert.match(codigo, /produto_grafico/);
  assert.match(codigo, /servico_grafico/);
  assert.match(codigo, /Caixa fechado|caixa fechado|Não há sessão/i);
  assert.match(codigo, /Sem controle de estoque/);
  assert.match(codigo, /totaisConfiaveis|Valores pendentes do servidor/);
  assert.equal(codigo.includes("from(materiais)"), false);
  assert.equal(codigo.includes("dados simulados"), false);
  // Payload do cálculo: só produtoId + quantidade
  assert.match(
    codigo,
    /itens:\s*proximas\.map\(\(l\) => \(\{\s*produtoId:\s*l\.produtoId,\s*quantidade:\s*l\.quantidade,\s*\}\)\)/,
  );
});

test("UI não abre/fecha caixa nem persiste venda", async () => {
  const codigo = await readFile(new URL(`../${ui}`, import.meta.url), "utf8");
  assert.equal(codigo.includes('method: "POST"') && codigo.includes("/api/pdv/caixa/sessoes\""), false);
  assert.ok(codigo.includes("/api/pdv/carrinho/calcular"));
  assert.equal(codigo.includes("finalizarVenda"), false);
  assert.equal(codigo.includes("localStorage"), false);
});
