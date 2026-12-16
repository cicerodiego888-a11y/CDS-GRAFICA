import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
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

test("empacotamento: configuração electron-builder thin-client sem segredos", () => {
  assert.equal(existsSync(path.join(root, "electron-builder.yml")), true);
  assert.equal(existsSync(path.join(root, "scripts/electron-pack.mjs")), true);
  assert.equal(existsSync(path.join(root, "scripts/electron-compile.mjs")), true);
  assert.equal(existsSync(path.join(root, "electron/cds-station.example.json")), true);
  assert.equal(existsSync(path.join(root, "docs/CG-ELECTRON-05-INSTALACAO-ESTACAO.md")), true);

  const yml = read("electron-builder.yml");
  assert.match(yml, /target:\s*nsis/);
  assert.match(yml, /dist-electron\/\*\*\/\*/);
  assert.match(yml, /electron\/offline\.html/);
  // Comentários de política podem citar exclusões; o YAML efetivo não declara segredos.
  const ymlBody = yml.split(/\r?\n/).filter((line) => !line.trim().startsWith("#")).join("\n");
  assert.doesNotMatch(ymlBody, /DATABASE_URL/);
  assert.doesNotMatch(ymlBody, /\.env\.local/);
  assert.doesNotMatch(ymlBody, /postgres/i);
  assert.doesNotMatch(ymlBody, /\bnext\b/i);

  const packScript = read("scripts/electron-pack.mjs");
  assert.match(packScript, /mkdtempSync|tmpdir/);
  assert.match(packScript, /electronDist/);
  assert.match(packScript, /dependencies:\s*\{\}/);
  assert.match(packScript, /CSC_IDENTITY_AUTO_DISCOVERY/);
  assert.doesNotMatch(packScript, /DATABASE_URL/);
  assert.doesNotMatch(packScript, /ConfirmInstall/);

  const pkg = JSON.parse(read("package.json"));
  assert.ok(pkg.version, "package.json precisa de version para o builder");
  assert.equal(pkg.scripts["electron:pack"], "node scripts/electron-pack.mjs");
  assert.ok(pkg.devDependencies["electron-builder"]);
  assert.ok(pkg.scripts["electron:dev"], "dev preservado");
  assert.ok(pkg.scripts["electron:open"], "open preservado");
  assert.ok(pkg.scripts["electron:station"], "station preservado");
  assert.ok(pkg.scripts.dev.includes("next"));

  const example = JSON.parse(read("electron/cds-station.example.json"));
  assert.ok(example.serverOrigin);
  assert.equal(Object.keys(example).includes("DATABASE_URL"), false);
});

test("empacotamento: resolução de URL por env e cds-station.json", async () => {
  const compile = spawnSync(
    process.execPath,
    [path.join(root, "scripts", "electron-compile.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(compile.status, 0, compile.stderr || compile.stdout);
  assert.equal(existsSync(path.join(root, "dist-electron/offline.html")), true);

  const { resolveStationServerOrigin } = await loadCompiled("station-config.js");
  const { loadElectronConfig } = await loadCompiled("config.js");

  const fromEnv = resolveStationServerOrigin({
    env: { CDS_ELECTRON_URL: "http://192.168.0.50:3000/login" },
    packaged: true,
  });
  assert.equal(fromEnv.ok, true);
  assert.equal(fromEnv.origin, "http://192.168.0.50:3000");
  assert.equal(fromEnv.source, "env");

  const tmp = mkdtempSync(path.join(os.tmpdir(), "cds-station-config-"));
  try {
    writeFileSync(
      path.join(tmp, "cds-station.json"),
      JSON.stringify({ serverOrigin: "http://10.0.0.8:3000" }),
      "utf8",
    );
    const fromExe = resolveStationServerOrigin({
      env: {},
      packaged: true,
      exeDir: tmp,
    });
    assert.equal(fromExe.ok, true);
    assert.equal(fromExe.origin, "http://10.0.0.8:3000");
    assert.equal(fromExe.source, "exe-config");

    writeFileSync(
      path.join(tmp, "cds-station.json"),
      JSON.stringify({
        DATABASE_URL: "postgres://x",
        serverOrigin: "http://user:pass@10.0.0.1:3000",
      }),
      "utf8",
    );
    const bad = resolveStationServerOrigin({ env: {}, packaged: true, exeDir: tmp });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, "invalid");
    assert.match(bad.message, /senha|usuário|usuario/i);
    assert.doesNotMatch(bad.message, /postgres:\/\//i);
    assert.doesNotMatch(bad.message, /user:pass/i);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const packaged = loadElectronConfig({
    packaged: true,
    env: { CDS_ELECTRON_URL: "http://192.168.1.20:3000", CDS_ELECTRON_SPAWN_NEXT: "1", CDS_ELECTRON_MODE: "dev" },
  });
  assert.equal(packaged.mode, "station");
  assert.equal(packaged.allowSpawnNext, false);
  assert.equal(packaged.packaged, true);
  assert.equal(packaged.serverOrigin, "http://192.168.1.20:3000");
  assert.equal(packaged.configIssue, null);

  const security = read("electron/security.ts");
  assert.match(security, /contextIsolation:\s*true/);
  assert.match(security, /nodeIntegration:\s*false/);
  assert.match(security, /sandbox:\s*true/);

  const main = read("electron/main.ts");
  assert.doesNotMatch(main, /DATABASE_URL/);
  assert.match(main, /app\.isPackaged/);
});

test("empacotamento: artefato gerado (se release/station existir) sem segredos óbvios", () => {
  const unpacked = path.join(root, "release", "station", "win-unpacked");
  if (!existsSync(unpacked)) {
    // Build ainda não rodou neste ambiente — ok; o teste de config acima cobre a política.
    return;
  }

  const asar = path.join(unpacked, "resources", "app.asar");
  const appDir = path.join(unpacked, "resources", "app");
  assert.ok(existsSync(asar) || existsSync(appDir), "pacote Windows deve ter app.asar ou resources/app");

  const exe = path.join(unpacked, "CDS Grafica Estacao.exe");
  assert.equal(existsSync(exe), true, "executável da estação");

  // Garante que o layout unpacked não trouxe monólito Next/Postgres.
  assert.equal(existsSync(path.join(unpacked, "resources", "app", "node_modules", "next")), false);
  assert.equal(existsSync(path.join(unpacked, "resources", "app", "node_modules", "pg")), false);
  assert.equal(existsSync(path.join(unpacked, ".env")), false);
  assert.equal(existsSync(path.join(unpacked, ".env.local")), false);

  const setupCandidates = [
    path.join(root, "release", "station", "CDS Grafica Estacao-0.5.0-win-x64.exe"),
  ];
  const hasSetup = setupCandidates.some((p) => existsSync(p))
    || existsSync(path.join(root, "release", "station"))
      && require("fs").readdirSync(path.join(root, "release", "station")).some((name) =>
        name.endsWith(".exe") && name.includes("Setup") === false && name.includes("Estacao")
      );
  assert.ok(
    hasSetup
      || require("fs").readdirSync(path.join(root, "release", "station")).some((n) => n.endsWith(".exe")),
    "NSIS ou exe de saída esperado em release/station",
  );
});
