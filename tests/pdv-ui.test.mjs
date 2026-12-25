import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const pagina = "src/app/(pdv)/pdv/page.tsx";
const ui = "src/components/pdv-operacao.tsx";
const menu = "src/components/sidebar.tsx";
const css = "src/app/(pdv)/pdv-aprovado.css";
const cdsinho = "src/components/pdv-cdsinho.tsx";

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

test("UI preserva o modelo aprovado e consulta APIs reais", async () => {
  const codigo = await readFile(new URL(`../${ui}`, import.meta.url), "utf8");
  const estilo = await readFile(new URL(`../${css}`, import.meta.url), "utf8");
  assert.match(estilo, /--navy:#0a1f3d/);
  assert.match(estilo, /onda dourada|header \.wave/);
  assert.match(codigo, /Itens da Venda/);
  assert.match(codigo, /Promoções do dia/);
  assert.match(codigo, /FINALIZAR VENDA/);
  assert.match(codigo, /consultarEstacao/);
  assert.match(codigo, /\/api\/pdv\/caixa\/sessoes\/aberta\?terminalId=/);
  assert.match(codigo, /\/api\/pdv\/produtos\?/);
  assert.match(codigo, /\/api\/pdv\/carrinho\/calcular/);
  assert.match(codigo, /\/api\/pdv\/vendas\/finalizar/);
  assert.match(codigo, /\/api\/pdv\/f12\/estado/);
  assert.match(codigo, /produtoId/);
  assert.match(codigo, /quantidade/);
  assert.match(codigo, /produto_comercial/);
  assert.match(codigo, /produto_grafico/);
  assert.match(codigo, /servico_grafico/);
  assert.match(codigo, /Caixa Fechado|caixa fechado|Não há sessão/i);
  assert.match(codigo, /Sem controle de estoque/);
  assert.match(codigo, /totaisConfiaveis|Valores pendentes do servidor|Cálculo|calculoPendente/);
  assert.equal(codigo.includes("from(materiais)"), false);
  assert.equal(codigo.includes("dados simulados"), false);
  assert.equal(codigo.includes("Arroz branco 5 kg"), false);
  assert.match(
    codigo,
    /itens:\s*proximas\.map\(\(l\) => \(\{\s*produtoId:\s*l\.produtoId,\s*quantidade:\s*l\.quantidade,\s*\}\)\)/,
  );
});

test("UI não usa localStorage e não simula TEF/SEFAZ", async () => {
  const codigo = await readFile(new URL(`../${ui}`, import.meta.url), "utf8");
  const pagamento = await readFile(new URL("../src/components/pdv-pagamento.tsx", import.meta.url), "utf8");
  assert.ok(codigo.includes("/api/pdv/carrinho/calcular"));
  assert.equal(codigo.includes("localStorage"), false);
  assert.equal(codigo.includes("transmitNFC"), false);
  assert.equal(codigo.includes("NFC-e autorizada"), false);
  assert.match(pagamento, /não processa PIX externo, TEF/);
});

test("CDSinho usa o pacote oficial e eventos reais", async () => {
  await access(new URL("../public/pdv/cdsinho/cdsinho.js", import.meta.url));
  await access(new URL("../public/pdv/cdsinho/assets/parado.mp4", import.meta.url));
  const codigo = await readFile(new URL(`../${cdsinho}`, import.meta.url), "utf8");
  const uiCodigo = await readFile(new URL(`../${ui}`, import.meta.url), "utf8");
  assert.match(codigo, /\/pdv\/cdsinho\/cdsinho\.js/);
  assert.match(codigo, /CDSinho\.init/);
  assert.match(uiCodigo, /cdsinhoSucesso/);
  assert.match(uiCodigo, /cdsinhoErro/);
  assert.equal(uiCodigo.includes("transmitindoNFCe"), false);
});
