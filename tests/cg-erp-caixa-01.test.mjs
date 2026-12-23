import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  permissaoPdvTerminal,
  temPermissaoPdvTerminal,
} from "../src/lib/pdv-terminais.ts";

test("menu Gerenciamento de Caixa entra só no ERP", async () => {
  const sidebar = await readFile(new URL("../src/components/sidebar.tsx", import.meta.url), "utf8");
  const pdv = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const layoutPdv = await readFile(new URL("../src/app/(pdv)/layout.tsx", import.meta.url), "utf8");
  assert.match(sidebar, /href: "\/gerenciamento-caixa"/);
  assert.match(sidebar, /Gerenciamento de Caixa/);
  assert.match(sidebar, /permissao: "pdv.visualizar"/);
  assert.doesNotMatch(pdv, /Gerenciamento de Caixa/);
  assert.doesNotMatch(pdv, /\/gerenciamento-caixa/);
  assert.doesNotMatch(layoutPdv, /Sidebar/);
});

test("tela reutiliza as APIs existentes de terminais e não cria endpoint duplicado", async () => {
  const pagina = await readFile(new URL("../src/app/(app)/gerenciamento-caixa/page.tsx", import.meta.url), "utf8");
  const ui = await readFile(new URL("../src/components/gerenciamento-caixa-terminais.tsx", import.meta.url), "utf8");
  const db = await readFile(new URL("../src/lib/gerenciamento-caixa-db.ts", import.meta.url), "utf8");
  assert.match(pagina, /exigirPermissao\("pdv.visualizar"\)/);
  assert.match(pagina, /caixa\.abrir/);
  assert.match(ui, /\/api\/pdv\/terminais/);
  assert.match(ui, /method: "POST"/);
  assert.match(ui, /\/ativo/);
  assert.match(ui, /method: "PATCH"/);
  assert.doesNotMatch(ui, /empresaId/);
  assert.match(ui, /Nome deste PDV/);
  assert.match(ui, /\/api\/pdv\/terminais/);
  assert.match(db, /pdvCaixaSessoes/);
  assert.match(db, /movimentosCaixa/);
  assert.doesNotMatch(db, /\.insert\(|\.update\(|\.delete\(/);
  assert.equal(pagina.includes("dados simulados"), false);
});

test("permissões de consulta e gestão de terminais permanecem as existentes", () => {
  assert.equal(permissaoPdvTerminal("consultar"), "pdv.visualizar");
  assert.equal(permissaoPdvTerminal("gerenciar"), "caixa.abrir");
  assert.equal(temPermissaoPdvTerminal(["pdv.visualizar"], "consultar"), true);
  assert.equal(temPermissaoPdvTerminal(["pdv.visualizar"], "gerenciar"), false);
  assert.equal(temPermissaoPdvTerminal(["pdv.visualizar", "caixa.abrir"], "gerenciar"), true);
});

test("PDV continua listando terminais ativos pela API existente", async () => {
  const pdv = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const abertura = await readFile(new URL("../src/components/caixa-abertura.tsx", import.meta.url), "utf8");
  assert.match(pdv, /\/api\/pdv\/terminais\?apenasAtivos=1/);
  assert.match(abertura, /\/api\/pdv\/terminais\?apenasAtivos=1/);
});
