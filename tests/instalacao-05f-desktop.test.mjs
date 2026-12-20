/**
 * CG-INSTALACAO-05F — desktop local Electron → Next (fiscal) → PostgreSQL local.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

function read(rel) {
  return readFileSync(path.join(root, rel), "utf8");
}

test("05F: comando oficial cds:start e artefatos desktop", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.scripts["cds:start"], "node scripts/cds-start.mjs");
  assert.equal(existsSync(path.join(root, "scripts/cds-start.mjs")), true);
  assert.equal(existsSync(path.join(root, "electron/local-backend.ts")), true);
  assert.equal(existsSync(path.join(root, "electron/local-backend.html")), true);

  const cdsStart = read("scripts/cds-start.mjs");
  assert.match(cdsStart, /CDS_ELECTRON_MODE:\s*"desktop"/);
  assert.match(cdsStart, /CDS_ELECTRON_SPAWN_NEXT:\s*"1"/);
  assert.match(cdsStart, /envSemChaveFiscal/);
  assert.doesNotMatch(cdsStart, /CDS_FISCAL_ENCRYPTION_KEY\s*=/);

  for (const key of Object.keys(pkg.scripts)) {
    assert.doesNotMatch(key, /^service:/);
  }
  assert.equal(existsSync(path.join(root, "scripts/windows-service")), false);
  assert.equal(existsSync(path.join(root, "tools/winsw")), false);
});

test("05F: Electron usa inicializador fiscal e não embute pg/DATABASE_URL no main", () => {
  const main = read("electron/main.ts");
  assert.match(main, /spawnNextWithFiscalKey/);
  assert.match(main, /probeLocalPostgres/);
  assert.match(main, /requestSingleInstanceLock/);
  assert.match(main, /local-backend\.html/);
  assert.doesNotMatch(main, /DATABASE_URL/);
  assert.doesNotMatch(main, /from ["']pg["']/);
  assert.doesNotMatch(main, /next\/dist\/bin\/next/);

  const local = read("electron/local-backend.ts");
  assert.match(local, /start-next-with-fiscal-key\.mjs/);
  assert.match(local, /127\.0\.0\.1/);
  assert.match(local, /validate-desktop-start\.mjs/);
  assert.match(local, /DATABASE_URL/);
  assert.match(local, /install-ready\.json/);
  assert.match(local, /CDS_SERVER_ENV_FILE/);
  assert.match(local, /CDS_SERVER_RUNTIME_DIR/);
  assert.match(local, /resolveNodeBinary/);
  assert.doesNotMatch(local, /spawn\(process\.execPath/);
});

test("05F: config desktop permite spawn; empacotado permanece estação", async () => {
  const compile = spawnSync(
    process.execPath,
    [path.join(root, "scripts", "electron-compile.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(compile.status, 0, compile.stderr || compile.stdout);
  assert.equal(existsSync(path.join(root, "dist-electron/local-backend.html")), true);
  assert.equal(existsSync(path.join(root, "dist-electron/local-backend.js")), true);

  const { loadElectronConfig } = await import(
    pathToFileURL(path.join(root, "dist-electron/config.js")).href + `?t=${Date.now()}`
  );
  const { resolveNextStartMode } = await import(
    pathToFileURL(path.join(root, "dist-electron/local-backend.js")).href + `?t=${Date.now()}`
  );

  const desktop = loadElectronConfig({
    packaged: false,
    env: {
      CDS_ELECTRON_MODE: "desktop",
      CDS_ELECTRON_SPAWN_NEXT: "1",
      CDS_ELECTRON_URL: "http://127.0.0.1:3000",
    },
  });
  assert.equal(desktop.mode, "desktop");
  assert.equal(desktop.allowSpawnNext, true);
  assert.equal(desktop.serverOrigin, "http://127.0.0.1:3000");

  const station = loadElectronConfig({
    packaged: false,
    env: { CDS_ELECTRON_MODE: "station", CDS_ELECTRON_SPAWN_NEXT: "0" },
  });
  assert.equal(station.mode, "station");
  assert.equal(station.allowSpawnNext, false);

  const packaged = loadElectronConfig({
    packaged: true,
    env: {
      CDS_ELECTRON_MODE: "desktop",
      CDS_ELECTRON_SPAWN_NEXT: "1",
      CDS_ELECTRON_URL: "http://192.168.0.10:3000",
    },
  });
  assert.equal(packaged.mode, "station");
  assert.equal(packaged.allowSpawnNext, false);

  assert.equal(resolveNextStartMode(root, false), "dev");
});

test("05F: typecheck Electron e fiscal-key scripts intactos", () => {
  const tsc = spawnSync(
    process.execPath,
    [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.electron.json", "--noEmit"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(tsc.status, 0, tsc.stderr || tsc.stdout);

  assert.equal(existsSync(path.join(root, "scripts/server/start-next-with-fiscal-key.mjs")), true);
  const fiscal = read("scripts/server/start-next-with-fiscal-key.mjs");
  assert.match(fiscal, /recuperarChaveFiscal/);
  assert.doesNotMatch(fiscal, /WinSW/);
});
