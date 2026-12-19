import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  openSync,
  closeSync,
  constants,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) return;
    await sleep(50);
  }
  throw new Error(`Timeout aguardando: ${label}`);
}

async function load(relative) {
  return import(pathToFileURL(path.join(root, relative)).href + `?t=${Date.now()}`);
}

test("04.1 logger: rotação por tamanho e retenção de históricos", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "cds-logrot-"));
  try {
    const { createLogger } = await load("scripts/server/lib/logger.mjs");
    const logger = createLogger(temp, "app.log", { maxBytes: 200, maxFiles: 3 });
    for (let index = 0; index < 40; index += 1) {
      logger.info(`linha-de-log-para-forcar-rotacao-${index}-${"x".repeat(40)}`);
    }

    const files = readdirSync(temp).filter((name) => name.startsWith("app.log")).sort();
    assert.ok(files.includes("app.log"));
    assert.ok(files.some((name) => name === "app.log.1"));
    assert.ok(files.length <= 4); // atual + até 3 históricos
    assert.equal(files.includes("app.log.4"), false);

    const current = readFileSync(path.join(temp, "app.log"), "utf8");
    const archived = readFileSync(path.join(temp, "app.log.1"), "utf8");
    assert.match(current + archived, /linha-de-log-para-forcar-rotacao/);
    assert.ok(current.length > 0);
    assert.ok(archived.length > 0);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("04.1 redact: não expoe usuario/senha/URL completa", async () => {
  const { redactSecrets, describeDatabaseUrlPresence } = await load("scripts/server/lib/redact.mjs");
  const raw = 'falha em postgresql://cds_grafica_app:Segredo#123@192.168.0.13:5432/cds_grafica DATABASE_URL="postgresql://u:p@h/db"';
  const redacted = redactSecrets(raw);
  assert.doesNotMatch(redacted, /Segredo#123/);
  assert.doesNotMatch(redacted, /:p@/);
  assert.match(redacted, /\*\*\*/);
  assert.match(redacted, /DATABASE_URL=\*\*\*/);

  const presence = describeDatabaseUrlPresence("postgresql://cds_grafica_app:Segredo@127.0.0.1:5432/cds_grafica");
  assert.equal(presence.configured, true);
  assert.match(presence.summary, /127\.0\.0\.1/);
  assert.doesNotMatch(presence.summary, /Segredo/);
  assert.doesNotMatch(presence.summary, /cds_grafica_app/);
});

test("04.1 logger: redige segredos ao gravar", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "cds-logsec-"));
  try {
    const { createLogger } = await load("scripts/server/lib/logger.mjs");
    const logger = createLogger(temp, "secure.log", { maxBytes: 1_000_000, maxFiles: 2 });
    logger.error("erro de conexao", {
      detail: "postgresql://user:SuperSecret@db.internal:5432/app",
    });
    const text = readFileSync(path.join(temp, "secure.log"), "utf8");
    assert.doesNotMatch(text, /SuperSecret/);
    assert.match(text, /\*\*\*/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("04.1 lock: ativo nunca é removido; órfão e abrupto recuperam", async () => {
  const temp = mkdtempSync(path.join(tmpdir(), "cds-lock-"));
  try {
    const {
      acquireProcessLock,
      reclaimOrphanLock,
      isPidAlive,
    } = await load("scripts/server/lib/process-lock.mjs");

    const first = acquireProcessLock(temp);
    assert.equal(isPidAlive(process.pid), true);
    assert.throws(() => reclaimOrphanLock(temp), (error) => error && error.code === "EALREADY");
    assert.throws(() => acquireProcessLock(temp), (error) => error && error.code === "EALREADY");
    first.release();

    // Órfão: lock/pid com processo inexistente.
    writeFileSync(path.join(temp, "cds-grafica-next.pid"), "999999", "utf8");
    const fd = openSync(path.join(temp, "cds-grafica-next.lock"), constants.O_CREAT | constants.O_EXCL | constants.O_RDWR);
    closeSync(fd);
    const recovered = acquireProcessLock(temp);
    assert.ok(existsSync(path.join(temp, "cds-grafica-next.pid")));
    recovered.release();

    // Encerramento abrupto do runner: lock órfão deve ser recuperável.
    const runtime = mkdtempSync(path.join(tmpdir(), "cds-run-"));
    const logs = mkdtempSync(path.join(tmpdir(), "cds-logs-"));
    const env = {
      ...process.env,
      CDS_SERVER_TEST_CHILD: "1",
      CDS_SERVER_HEALTH_INTERVAL_MS: "0",
      CDS_SERVER_RUNTIME_DIR: runtime,
      CDS_SERVER_LOG_DIR: logs,
    };
    const child = spawn(process.execPath, [path.join(root, "scripts/server/production-runner.mjs")], {
      cwd: root,
      env,
      stdio: "ignore",
      windowsHide: true,
    });
    const pidPath = path.join(runtime, "cds-grafica-next.pid");
    await waitFor(() => existsSync(pidPath), 5_000, "pid do runner");
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
    } else {
      child.kill("SIGKILL");
    }
    await waitFor(() => child.exitCode != null || !isPidAlive(child.pid), 5_000, "runner morto");
    const afterCrash = acquireProcessLock(runtime);
    afterCrash.release();
    rmSync(runtime, { recursive: true, force: true });
    rmSync(logs, { recursive: true, force: true });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("04.1 winSW/xml: sem DATABASE_URL no env; identidade via install /p (05C)", () => {
  const template = readFileSync(path.join(root, "scripts/windows-service/cds-grafica-next.xml.template"), "utf8");
  assert.doesNotMatch(template, /<env\s+name="DATABASE_URL"/i);
  assert.doesNotMatch(template, /<serviceaccount[\s>]/i);
  assert.doesNotMatch(template.replace(/<!--[\s\S]*?-->/g, ""), /LocalService/);
  assert.match(template, /DATABASE_URL/);
  assert.match(template, /NUNCA adicionar/i);
  assert.match(template, /install \/p/);
  assert.match(template, /elemento serviceaccount/);

  const install = readFileSync(path.join(root, "scripts/windows-service/install-service.ps1"), "utf8");
  assert.match(install, /install \/p/);
  assert.match(install, /DATABASE_URL/);
  assert.match(install, /XML/);
  assert.doesNotMatch(install, /sc\.exe config\s+CDSGraficaNext\s+obj=/i);
});

test("04.1 concorrencia: inicializacao simultanea deixa apenas uma instancia", async () => {
  const runtime = mkdtempSync(path.join(tmpdir(), "cds-race-"));
  const logs = mkdtempSync(path.join(tmpdir(), "cds-race-logs-"));
  const env = {
    ...process.env,
    CDS_SERVER_TEST_CHILD: "1",
    CDS_SERVER_HEALTH_INTERVAL_MS: "0",
    CDS_SERVER_RUNTIME_DIR: runtime,
    CDS_SERVER_LOG_DIR: logs,
  };

  const start = () => spawn(process.execPath, [path.join(root, "scripts/server/production-runner.mjs")], {
    cwd: root,
    env,
    stdio: "ignore",
    windowsHide: true,
  });

  const first = start();
  const pidPath = path.join(runtime, "cds-grafica-next.pid");
  await waitFor(() => existsSync(pidPath), 5_000, "primeira instancia");

  const second = start();
  const secondCode = await new Promise((resolve) => second.on("exit", (code) => resolve(code ?? 1)));
  assert.equal(secondCode, 2);
  assert.equal(first.exitCode, null);

  spawnSync(process.execPath, [path.join(root, "scripts/server/stop-production.mjs")], {
    cwd: root,
    env,
    encoding: "utf8",
  });
  await waitFor(() => first.exitCode != null || !existsSync(pidPath), 8_000, "stop primeira");
  if (first.exitCode == null) {
    spawnSync("taskkill", ["/pid", String(first.pid), "/t", "/f"], { windowsHide: true });
  }
  rmSync(runtime, { recursive: true, force: true });
  rmSync(logs, { recursive: true, force: true });
});
