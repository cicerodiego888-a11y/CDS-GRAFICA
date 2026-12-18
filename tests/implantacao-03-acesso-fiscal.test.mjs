import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const ler = (relativo) => readFile(path.resolve(process.cwd(), relativo), "utf8");

test("IMPLANTACAO-03: link Configurações fiscais aponta ao Centro com aba fiscal", async () => {
  const fiscalPage = await ler("src/app/(app)/fiscal/page.tsx");
  assert.doesNotMatch(fiscalPage, /configuracoes#fiscal/);
  assert.match(fiscalPage, /href="\/configuracoes-avancadas\?aba=fiscal"/);
  assert.match(fiscalPage, /Configurações fiscais/);
});

test("IMPLANTACAO-03: Centro abre categoria fiscal via ?aba=fiscal sem nova página", async () => {
  const page = await ler("src/app/configuracoes-avancadas/page.tsx");
  const shell = await ler("src/app/configuracoes-avancadas/centro-configuracoes-shell.tsx");
  assert.match(page, /aba\?: string/);
  assert.match(page, /categoriaInicial=\{categoriaInicial\}/);
  assert.match(page, /aba === "fiscal"/);
  assert.match(shell, /categoriaInicial/);
  assert.match(shell, /Plataforma Fiscal/);
});

test("IMPLANTACAO-03: menu Fiscal permanece em /fiscal; Centro só para super_admin", async () => {
  const sidebar = await ler("src/components/sidebar.tsx");
  assert.match(sidebar, /href: "\/fiscal"/);
  assert.match(sidebar, /permissao: "fiscal\.consultar"/);
  assert.match(sidebar, /perfil === "super_admin"/);
  assert.match(sidebar, /href="\/configuracoes-avancadas"/);
  assert.doesNotMatch(sidebar, /configuracoes#fiscal/);
});

test("IMPLANTACAO-03: não há outros links quebrados para #fiscal nas rotas app", async () => {
  const { readdir, readFile: rf } = await import("node:fs/promises");
  const root = path.resolve(process.cwd(), "src");
  const quebrados = [];

  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!/\.(tsx|ts|jsx|js)$/.test(entry.name)) continue;
      const text = await rf(full, "utf8");
      if (text.includes("configuracoes#fiscal")) quebrados.push(path.relative(root, full));
    }
  }

  await walk(root);
  assert.deepEqual(quebrados, []);
});
