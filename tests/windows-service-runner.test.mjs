/**
 * Runner de produção (lock/logger) — preservado após descontinuidade do WinSW (05F).
 * Scripts WinSW operacionais foram arquivados em archive/cg-instalacao-winsw-discontinued/.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) return;
    await sleep(100);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

test("production-runner: artefatos presentes e WinSW operacional ausente", () => {
  for (const relative of [
    "scripts/server/production-runner.mjs",
    "scripts/server/stop-production.mjs",
    "scripts/server/lib/logger.mjs",
    "scripts/server/lib/process-lock.mjs",
  ]) {
    assert.equal(existsSync(path.join(root, relative)), true, relative);
  }

  assert.equal(existsSync(path.join(root, "scripts/windows-service")), false);
  assert.equal(existsSync(path.join(root, "tools/winsw")), false);

  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.scripts["server:start"], "node scripts/server/production-runner.mjs");
  assert.equal(pkg.scripts["server:stop"], "node scripts/server/stop-production.mjs");
  assert.equal(pkg.scripts["cds:start"], "node scripts/cds-start.mjs");
  for (const key of Object.keys(pkg.scripts)) {
    assert.doesNotMatch(key, /^service:/);
  }
  assert.ok(pkg.scripts["electron:station"]);
  assert.ok(pkg.scripts["electron:dev"]);

  const nextConfig = read("next.config.ts");
  assert.match(nextConfig, /output:\s*"standalone"/);
});

test("production-runner: logger e lock exclusivos", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "cds-svc-"));
  try {
    const { createLogger } = await import(pathToFileURL(path.join(root, "scripts/server/lib/logger.mjs")).href);
    const { acquireProcessLock } = await import(pathToFileURL(path.join(root, "scripts/server/lib/process-lock.mjs")).href);

    const logger = createLogger(temp, "test.log");
    logger.info("hello-log");
    const logText = readFileSync(path.join(temp, "test.log"), "utf8");
    assert.match(logText, /hello-log/);

    const first = acquireProcessLock(temp, "t.lock");
    assert.throws(() => acquireProcessLock(temp, "t.lock"), (error) => error && error.code === "EALREADY");
    first.release();
    const second = acquireProcessLock(temp, "t.lock");
    second.release();
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("production-runner: start/stop, logs, duplicata e recuperação controlada", async () => {
  const tempRuntime = mkdtempSync(path.join(tmpdir(), "cds-runtime-"));
  const tempLogs = mkdtempSync(path.join(tmpdir(), "cds-logs-"));
  const env = {
    ...process.env,
    CDS_SERVER_TEST_CHILD: "1",
    CDS_SERVER_HEALTH_INTERVAL_MS: "0",
    CDS_SERVER_PORT: "3099",
    CDS_SERVER_RUNTIME_DIR: tempRuntime,
    CDS_SERVER_LOG_DIR: tempLogs,
  };

  const pidPath = path.join(tempRuntime, "cds-grafica-next.pid");
  const logFile = path.join(tempLogs, "cds-grafica-next.log");

  const startRunner = () => spawn(process.execPath, [path.join(root, "scripts/server/production-runner.mjs")], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const first = startRunner();
  let firstOut = "";
  first.stdout.on("data", (chunk) => { firstOut += chunk.toString(); });
  first.stderr.on("data", (chunk) => { firstOut += chunk.toString(); });

  try {
    await waitFor(() => existsSync(pidPath), 5_000, "pid file");

    const duplicate = startRunner();
    const dupCode = await new Promise((resolve) => duplicate.on("exit", (code) => resolve(code ?? 1)));
    assert.equal(dupCode, 2);

    await waitFor(() => {
      if (existsSync(logFile) && readFileSync(logFile, "utf8").includes("iniciando Next.js em produção")) return true;
      return firstOut.includes("iniciando Next.js em produção");
    }, 5_000, "log de inicialização");

    const stop = spawnSync(process.execPath, [path.join(root, "scripts/server/stop-production.mjs")], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    assert.equal(stop.status, 0, stop.stdout + stop.stderr);

    await waitFor(() => first.exitCode != null || !existsSync(pidPath), 8_000, "encerramento do primeiro runner");

    const second = startRunner();
    let secondOut = "";
    second.stdout.on("data", (chunk) => { secondOut += chunk.toString(); });
    second.stderr.on("data", (chunk) => { secondOut += chunk.toString(); });
    await waitFor(() => existsSync(pidPath), 5_000, "pid após recuperação");
    const combined = secondOut + (existsSync(logFile) ? readFileSync(logFile, "utf8") : "");
    assert.match(combined, /iniciando Next\.js|test-child/);

    const stopFinal = spawnSync(process.execPath, [path.join(root, "scripts/server/stop-production.mjs")], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    assert.equal(stopFinal.status, 0, stopFinal.stdout + stopFinal.stderr);
    await waitFor(() => !existsSync(pidPath), 5_000, "stop final");
    if (second.exitCode == null) {
      try { second.kill(); } catch { /* ignore */ }
    }
  } finally {
    spawnSync(process.execPath, [path.join(root, "scripts/server/stop-production.mjs")], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    if (first.exitCode == null) {
      try { first.kill(); } catch { /* ignore */ }
    }
    rmSync(tempRuntime, { recursive: true, force: true });
    rmSync(tempLogs, { recursive: true, force: true });
  }
});

test("production-runner: health degradado não causa exit imediato", () => {
  const runner = read("scripts/server/production-runner.mjs");
  assert.match(runner, /health degradado/);
  assert.match(runner, /possível falha de banco|possivel falha de banco/);
  assert.doesNotMatch(runner, /process\.exit\([^)]*health/);
  assert.match(runner, /permanecer vivo/i);
});
