import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

function read(relativePath) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

async function loadCompiled(relativeJs) {
  const absolute = path.join(root, "dist-electron", relativeJs);
  return import(pathToFileURL(absolute).href + `?t=${Date.now()}`);
}

test("estação: arquivos e script presentes", () => {
  for (const relative of [
    "electron/url.ts",
    "electron/availability.ts",
    "electron/offline.html",
    "scripts/electron-station.mjs",
  ]) {
    assert.equal(existsSync(path.join(root, relative)), true, relative);
  }
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.scripts["electron:station"], "node scripts/electron-station.mjs");
  assert.ok(pkg.scripts.dev.includes("next"));
});

test("estação: URL valida protocolo e rejeita credenciais", async () => {
  const compile = require("child_process").spawnSync(
    process.execPath,
    [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.electron.json"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(compile.status, 0, compile.stderr || compile.stdout);

  const { parseServerOrigin, DEFAULT_SERVER_ORIGIN, isLoopbackOrigin } = await loadCompiled("url.js");
  assert.equal(parseServerOrigin(undefined), DEFAULT_SERVER_ORIGIN);
  assert.equal(parseServerOrigin("http://192.168.0.50:3000/login"), "http://192.168.0.50:3000");
  assert.equal(isLoopbackOrigin("http://127.0.0.1:3000"), true);
  assert.equal(isLoopbackOrigin("http://192.168.0.50:3000"), false);
  assert.throws(() => parseServerOrigin("ftp://192.168.0.50:3000"), /http/);
  assert.throws(() => parseServerOrigin("http://user:pass@192.168.0.50:3000"), /senha|usuário|usuario/i);
});

test("estação: disponibilidade distingue rede de health degradado", async () => {
  const { probeServerAvailability, canLoadApplication } = await loadCompiled("availability.js");

  const onlineServer = createServer((req, res) => {
    if (req.url === "/api/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => onlineServer.listen(0, "127.0.0.1", resolve));
  const onlinePort = onlineServer.address().port;
  const online = await probeServerAvailability({
    origin: `http://127.0.0.1:${onlinePort}`,
    readinessPath: "/api/health",
    timeoutMs: 2000,
  });
  assert.equal(online.kind, "online");
  assert.equal(canLoadApplication(online), true);
  await new Promise((resolve) => onlineServer.close(resolve));

  const degradedServer = createServer((req, res) => {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false }));
  });
  await new Promise((resolve) => degradedServer.listen(0, "127.0.0.1", resolve));
  const degradedPort = degradedServer.address().port;
  const degraded = await probeServerAvailability({
    origin: `http://127.0.0.1:${degradedPort}`,
    readinessPath: "/api/health",
    timeoutMs: 2000,
  });
  assert.equal(degraded.kind, "reachable_degraded");
  assert.equal(canLoadApplication(degraded), true);
  assert.match(degraded.message, /banco|interno|health/i);
  await new Promise((resolve) => degradedServer.close(resolve));

  const unreachable = await probeServerAvailability({
    origin: "http://127.0.0.1:9",
    readinessPath: "/api/health",
    timeoutMs: 800,
  });
  assert.equal(unreachable.kind, "unreachable");
  assert.equal(canLoadApplication(unreachable), false);
});

test("estação: modo estação não permite spawn e não faz fallback silencioso", () => {
  const configSource = read("electron/config.ts");
  assert.match(configSource, /spawnsLocalBackend\(mode\) && env\.CDS_ELECTRON_SPAWN_NEXT === "1"/);
  assert.match(configSource, /!packaged/);
  assert.match(configSource, /"station"/);
  assert.match(configSource, /"desktop"/);

  const main = read("electron/main.ts");
  assert.match(main, /sem fallback silencioso/i);
  assert.match(main, /showOfflinePage/);
  assert.match(main, /reachable_degraded/);
  assert.match(main, /spawnNextWithFiscalKey/);
  assert.doesNotMatch(main, /DATABASE_URL/);
  assert.doesNotMatch(main, /from ["']pg["']/);

  const stationScript = read("scripts/electron-station.mjs");
  assert.match(stationScript, /CDS_ELECTRON_MODE:\s*"station"/);
  assert.match(stationScript, /CDS_ELECTRON_SPAWN_NEXT:\s*"0"/);
});

test("estação: preload permanece mínimo e allowlisted", () => {
  const preload = read("electron/preload.ts");
  assert.match(preload, /getConnection/);
  assert.match(preload, /retryConnection/);
  assert.doesNotMatch(preload, /from ["']node:fs["']/);
  assert.doesNotMatch(preload, /from ["']pg["']/);
  assert.doesNotMatch(preload, /DATABASE_URL/);
});
