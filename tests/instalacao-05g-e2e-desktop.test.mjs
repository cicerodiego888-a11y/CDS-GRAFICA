/**
 * CG-INSTALACAO-05G — homologação desktop: isolamento, shutdown, sem WinSW.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(path.join(root, rel), "utf8");
}

test("05G: launcher e wrapper respeitam isolamento CDS_SERVER_*", () => {
  const cdsStart = read("scripts/cds-start.mjs");
  assert.match(cdsStart, /CDS_SERVER_ENV_FILE/);
  assert.match(cdsStart, /CDS_SERVER_RUNTIME_DIR/);
  assert.match(cdsStart, /delete next\.DATABASE_URL/);
  assert.doesNotMatch(cdsStart, /CDS_FISCAL_ENCRYPTION_KEY\s*=/);

  const fiscal = read("scripts/server/start-next-with-fiscal-key.mjs");
  assert.match(fiscal, /CDS_SERVER_ENV_FILE/);
  assert.match(fiscal, /não carregar \.env\.local|Isolamento/);
  assert.match(fiscal, /recuperarChaveFiscal/);
  assert.match(fiscal, /SIGINT/);
  assert.match(fiscal, /SIGTERM/);

  const local = read("electron/local-backend.ts");
  assert.match(local, /CDS_SERVER_ENV_FILE/);
  assert.match(local, /CDS_SERVER_RUNTIME_DIR/);
  assert.match(local, /stopProcessTreeGracefully/);
  assert.match(local, /reclaimDesktopOrphanPid/);
  assert.match(local, /GRACEFUL_WAIT_MS/);
  assert.match(local, /resolveNodeBinary/);
  assert.match(local, /resolveValidatorNodeRuntime/);
  assert.match(local, /timeout:\s*60_000/);
  assert.doesNotMatch(local, /spawnSync\(\s*process\.execPath/);
  assert.doesNotMatch(local, /spawn\(process\.execPath/);

  const main = read("electron/main.ts");
  assert.match(main, /stopProcessTreeGracefully/);
  assert.match(main, /requestSingleInstanceLock/);
  assert.match(main, /before-quit/);
  assert.doesNotMatch(main, /DATABASE_URL/);
  assert.doesNotMatch(main, /from ["']pg["']/);

  const rendererFiles = ["electron/preload.ts", "electron/offline.html", "electron/local-backend.html"];
  for (const rel of rendererFiles) {
    const body = read(rel);
    assert.doesNotMatch(body, /DATABASE_URL/);
    assert.doesNotMatch(body, /from ["']pg["']/);
  }

  assert.equal(existsSync(path.join(root, "scripts/windows-service")), false);
  assert.equal(existsSync(path.join(root, "tools/winsw")), false);
});

test("05G: validador exige um runtime Node real e prioriza CDS_NODE_BINARY", async () => {
  const compile = spawnSync(
    process.execPath,
    [path.join(root, "scripts", "electron-compile.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(compile.status, 0, compile.stderr || compile.stdout);
  const backend = await import(
    pathToFileURL(path.join(root, "dist-electron/local-backend.js")).href + `?t=${Date.now()}`
  );

  const resolved = backend.resolveValidatorNodeRuntime({
    CDS_NODE_BINARY: process.execPath,
    npm_node_execpath: path.join(tmpdir(), "fallback-node.exe"),
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.source, "CDS_NODE_BINARY");
  assert.equal(resolved.version, process.versions.node);

  const invalid = backend.resolveValidatorNodeRuntime({
    CDS_NODE_BINARY: path.join(tmpdir(), "electron.exe"),
    npm_node_execpath: process.execPath,
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "NODE_RUNTIME_INVALIDO");
  assert.equal(invalid.source, "CDS_NODE_BINARY");
});

test("05G: probe isolado usa env/runtime informados e não o READY oficial", async () => {
  const compile = spawnSync(
    process.execPath,
    [path.join(root, "scripts", "electron-compile.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(compile.status, 0, compile.stderr || compile.stdout);

  const backend = await import(
    pathToFileURL(path.join(root, "dist-electron/local-backend.js")).href + `?t=${Date.now()}`
  );

  const isolatedEnv = {
    CDS_SERVER_ENV_FILE: ".env.homolog.inst05",
    CDS_SERVER_RUNTIME_DIR: "runtime/homolog-inst05",
  };
  assert.equal(
    backend.resolveServerEnvFile(root, isolatedEnv),
    path.resolve(root, ".env.homolog.inst05"),
  );
  assert.equal(
    backend.resolveServerRuntimeDir(root, isolatedEnv),
    path.resolve(root, "runtime/homolog-inst05"),
  );
  assert.equal(backend.resolveServerEnvFile(root, {}), path.join(root, ".env.local"));
  assert.equal(backend.resolveServerRuntimeDir(root, {}), path.join(root, "runtime"));

  const probe = await backend.probeLocalPostgres(root, isolatedEnv);
  assert.equal(typeof probe.ok, "boolean");
  assert.doesNotMatch(String(probe.message || ""), /postgresql:\/\//i);
  if (probe.ok) {
    assert.equal(probe.code, "OK");
  } else {
    assert.notEqual(probe.code, "READY_AUSENTE");
    assert.ok(
      [
        "MIGRATIONS_PENDENTES",
        "ESTRUTURA_INCOMPATIVEL",
        "CHECKSUM_DIVERGENTE",
        "JOURNAL_AUSENTE",
        "BANCO_DIVERGENTE",
        "PG_INACESSIVEL",
        "CHECK_FALHOU",
        "READY_INVALIDO",
      ].includes(probe.code),
      probe.message,
    );
  }

  const missing = await backend.probeLocalPostgres(root, {
    CDS_SERVER_ENV_FILE: ".env.homolog.ausente-05g",
    CDS_SERVER_RUNTIME_DIR: "runtime/homolog-inst05",
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "ENV_AUSENTE");
});

test("05G: PID órfão é removido; PID vivo não é apagado", async () => {
  const compile = spawnSync(
    process.execPath,
    [path.join(root, "scripts", "electron-compile.mjs")],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(compile.status, 0, compile.stderr || compile.stdout);

  const backend = await import(
    pathToFileURL(path.join(root, "dist-electron/local-backend.js")).href + `?t=${Date.now()}`
  );
  const dir = mkdtempSync(path.join(tmpdir(), "cds-05g-"));
  const env = { CDS_SERVER_RUNTIME_DIR: dir };
  try {
    writeFileSync(path.join(dir, "cds-grafica-desktop-next.pid"), "999999", "utf8");
    backend.reclaimDesktopOrphanPid(root, env);
    assert.equal(existsSync(path.join(dir, "cds-grafica-desktop-next.pid")), false);

    backend.writeDesktopPid(root, process.pid, env);
    backend.reclaimDesktopOrphanPid(root, env);
    assert.equal(backend.readDesktopPid(root, env), process.pid);
    backend.clearDesktopPid(root, env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("05G: typecheck Electron", () => {
  const tsc = spawnSync(
    process.execPath,
    [path.join(root, "node_modules", "typescript", "bin", "tsc"), "-p", "tsconfig.electron.json", "--noEmit"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(tsc.status, 0, tsc.stderr || tsc.stdout);
});
