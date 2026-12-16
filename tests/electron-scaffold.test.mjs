import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

function read(relativePath) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

test("scaffold Electron: arquivos e dependência presentes", () => {
  for (const relative of [
    "electron/main.ts",
    "electron/preload.ts",
    "electron/config.ts",
    "electron/security.ts",
    "electron/ipc.ts",
    "scripts/electron-dev.mjs",
    "scripts/electron-open.mjs",
    "tsconfig.electron.json",
  ]) {
    assert.equal(existsSync(path.join(root, relative)), true, relative);
  }

  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.main, "dist-electron/main.js");
  assert.ok(pkg.devDependencies.electron);
  assert.equal(pkg.scripts["electron:dev"], "node scripts/electron-dev.mjs");
  assert.equal(pkg.scripts["electron:open"], "node scripts/electron-open.mjs");
  assert.equal(pkg.scripts["electron:compile"], "node scripts/electron-compile.mjs");
  assert.ok(pkg.scripts.dev.includes("next"));
});

test("scaffold Electron: webPreferences isolam o renderer", () => {
  const security = read("electron/security.ts");
  assert.match(security, /contextIsolation:\s*true/);
  assert.match(security, /nodeIntegration:\s*false/);
  assert.match(security, /sandbox:\s*true/);
  assert.match(security, /webSecurity:\s*true/);

  const preload = read("electron/preload.ts");
  assert.match(preload, /contextBridge\.exposeInMainWorld\("cdsDesktop"/);
  assert.match(preload, /getConnection/);
  assert.doesNotMatch(preload, /\brequire\s*\(/);
  assert.doesNotMatch(preload, /from ["']node:fs["']/);
  assert.doesNotMatch(preload, /from ["']fs["']/);
  assert.doesNotMatch(preload, /from ["']pg["']/);
  assert.doesNotMatch(preload, /DATABASE_URL/);

  const main = read("electron/main.ts");
  assert.doesNotMatch(main, /DATABASE_URL/);
  assert.doesNotMatch(main, /from ["']pg["']/);
  assert.match(main, /createSecureWebPreferences/);
  assert.match(main, /registerDesktopIpc/);
});

test("scaffold Electron: compile TypeScript do shell", () => {
  const result = spawnSync(
    process.execPath,
    [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.electron.json"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(existsSync(path.join(root, "dist-electron/main.js")), true);
  assert.equal(existsSync(path.join(root, "dist-electron/preload.js")), true);

  const compiledPreload = read("dist-electron/preload.js");
  assert.match(compiledPreload, /contextBridge/);
  assert.match(compiledPreload, /cdsDesktop/);
});
