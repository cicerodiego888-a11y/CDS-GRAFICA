import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("login reutiliza a ação de autenticação existente", async () => {
  const page = await readFile(
    new URL("../src/app/login/page.tsx", import.meta.url),
    "utf8",
  );
  const form = await readFile(
    new URL("../src/app/login/login-form.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /LoginForm/);
  assert.match(page, /COOKIE_ULTIMO_EMAIL/);
  assert.match(page, /emailInicial=\{emailInicial\}/);
  assert.match(form, /action=\{action\}/);
  assert.match(form, /emailInicial/);
  assert.match(form, /defaultValue=\{emailInicial\}/);
  assert.match(form, /autoFocus=\{temEmailSalvo\}/);
  assert.match(form, /name="email"/);
  assert.match(form, /name="senha"/);
  assert.match(form, /Mostrar senha/);
});

test("login não expõe credenciais demonstrativas", async () => {
  const page = await readFile(
    new URL("../src/app/login/page.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(page, /admin@cdsgrafica|admin123|superadmin@cdsgrafica/);
  assert.doesNotMatch(page, /Modo demonstração/);
});

test("login usa referência institucional aprovada e composição responsiva", async () => {
  const css = await readFile(
    new URL("../src/app/login/login.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /login-cds-institucional\.png/);
  assert.match(css, /login-shell/);
  assert.match(css, /login-diagonal-edge/);
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /login-waves/);
});
