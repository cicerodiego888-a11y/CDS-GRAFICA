import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

async function loadCompiled(relativeJs) {
  const absolute = path.join(root, "dist-electron", relativeJs);
  return import(pathToFileURL(absolute).href + `?t=${Date.now()}`);
}

function compileShell() {
  const compile = spawnSync(
    process.execPath,
    [path.join(root, "scripts", "electron-compile.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(compile.status, 0, compile.stderr || compile.stdout);
  assert.equal(existsSync(path.join(root, "dist-electron/configure.html")), true);
}

test("05.1: arquivos de configuração obrigatória presentes", () => {
  assert.equal(existsSync(path.join(root, "electron/configure.html")), true);
  assert.equal(existsSync(path.join(root, "electron/station-config.ts")), true);
  const configure = read("electron/configure.html");
  assert.match(configure, /CDS_ELECTRON_URL/);
  assert.match(configure, /cds-station\.json/);
  assert.match(configure, /Tentar novamente/);
  assert.doesNotMatch(configure, /DATABASE_URL/);
  assert.doesNotMatch(configure, /postgres/i);

  const main = read("electron/main.ts");
  assert.match(main, /configure\.html/);
  assert.match(main, /showConfigurePage/);
  assert.match(main, /loadShellConfig/);
  assert.doesNotMatch(main, /DATABASE_URL/);
});

test("05.1: desenvolvimento preserva default loopback; produção exige config", async () => {
  compileShell();
  const { loadElectronConfig } = await loadCompiled("config.js");
  const { resolveStationServerOrigin, sanitizeConfigErrorMessage } = await loadCompiled("station-config.js");

  const dev = loadElectronConfig({ packaged: false, env: {} });
  assert.equal(dev.packaged, false);
  assert.equal(dev.serverOrigin, "http://127.0.0.1:3000");
  assert.equal(dev.serverOriginSource, "default");
  assert.equal(dev.configIssue, null);

  const prodMissing = loadElectronConfig({
    packaged: true,
    env: {},
    exeDir: os.tmpdir(),
    userDataDir: path.join(os.tmpdir(), "cds-no-user-data-" + Date.now()),
  });
  assert.equal(prodMissing.packaged, true);
  assert.equal(prodMissing.mode, "station");
  assert.equal(prodMissing.allowSpawnNext, false);
  assert.equal(prodMissing.serverOrigin, null);
  assert.equal(prodMissing.serverOriginSource, "none");
  assert.equal(prodMissing.configIssue?.kind, "missing");
  assert.match(prodMissing.configIssue.message, /configura/i);
  assert.doesNotMatch(prodMissing.configIssue.message, /127\.0\.0\.1/);

  const prodEnv = loadElectronConfig({
    packaged: true,
    env: { CDS_ELECTRON_URL: "http://192.168.0.50:3000" },
  });
  assert.equal(prodEnv.serverOrigin, "http://192.168.0.50:3000");
  assert.equal(prodEnv.serverOriginSource, "env");
  assert.equal(prodEnv.configIssue, null);

  const exeDir = mkdtempSync(path.join(os.tmpdir(), "cds05-exe-"));
  const userDir = mkdtempSync(path.join(os.tmpdir(), "cds05-user-"));
  try {
    writeFileSync(
      path.join(exeDir, "cds-station.json"),
      JSON.stringify({ serverOrigin: "http://10.0.0.8:3000" }),
    );
    const prodExe = loadElectronConfig({
      packaged: true,
      env: {},
      exeDir,
      userDataDir: userDir,
    });
    assert.equal(prodExe.serverOrigin, "http://10.0.0.8:3000");
    assert.equal(prodExe.serverOriginSource, "exe-config");

    writeFileSync(
      path.join(userDir, "cds-station.json"),
      JSON.stringify({ serverOrigin: "http://10.9.9.9:3000" }),
    );
    const prodUserOnly = loadElectronConfig({
      packaged: true,
      env: {},
      exeDir: mkdtempSync(path.join(os.tmpdir(), "cds05-empty-")),
      userDataDir: userDir,
    });
    assert.equal(prodUserOnly.serverOrigin, "http://10.9.9.9:3000");
    assert.equal(prodUserOnly.serverOriginSource, "user-config");

    const precedence = resolveStationServerOrigin({
      packaged: true,
      env: { CDS_ELECTRON_URL: "http://192.168.1.1:3000" },
      exeDir,
      userDataDir: userDir,
    });
    assert.equal(precedence.ok, true);
    assert.equal(precedence.origin, "http://192.168.1.1:3000");
    assert.equal(precedence.source, "env");

    writeFileSync(path.join(exeDir, "cds-station.json"), "{broken");
    const invalidJson = resolveStationServerOrigin({
      packaged: true,
      env: {},
      exeDir,
      userDataDir: userDir,
    });
    assert.equal(invalidJson.ok, false);
    assert.equal(invalidJson.reason, "invalid");
    assert.match(invalidJson.message, /JSON|inválid|invalid/i);
    assert.doesNotMatch(invalidJson.message, /broken/);

    writeFileSync(
      path.join(exeDir, "cds-station.json"),
      JSON.stringify({ serverOrigin: "ftp://10.0.0.1:3000" }),
    );
    const invalidUrl = resolveStationServerOrigin({
      packaged: true,
      env: {},
      exeDir,
      userDataDir: null,
    });
    assert.equal(invalidUrl.ok, false);
    assert.equal(invalidUrl.reason, "invalid");
    assert.match(invalidUrl.message, /http/i);

    const leaked = sanitizeConfigErrorMessage(
      new Error("URL do servidor inválida: http://user:secret@10.0.0.1:3000"),
    );
    assert.doesNotMatch(leaked, /secret/);
    assert.doesNotMatch(leaked, /user:secret/);

    // Retry após corrigir: simula recarregar config com arquivo válido.
    writeFileSync(
      path.join(exeDir, "cds-station.json"),
      JSON.stringify({ serverOrigin: "http://10.1.1.1:3000" }),
    );
    const afterFix = loadElectronConfig({
      packaged: true,
      env: {},
      exeDir,
      userDataDir: null,
    });
    assert.equal(afterFix.configIssue, null);
    assert.equal(afterFix.serverOrigin, "http://10.1.1.1:3000");
    assert.equal(afterFix.serverOriginSource, "exe-config");
  } finally {
    rmSync(exeDir, { recursive: true, force: true });
    rmSync(userDir, { recursive: true, force: true });
  }
});

test("05.1: segurança Electron permanece e pack inclui configure.html", () => {
  const security = read("electron/security.ts");
  assert.match(security, /contextIsolation:\s*true/);
  assert.match(security, /nodeIntegration:\s*false/);
  assert.match(security, /sandbox:\s*true/);

  const pack = read("scripts/electron-pack.mjs");
  assert.match(pack, /configure\.html/);
  const yml = read("electron-builder.yml");
  assert.match(yml, /configure\.html/);
});
