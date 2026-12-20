import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  READY_FILE_NAME,
  adquirirLockInstalacao,
  caminhoReady,
  interpretarSaidaCheck,
  invalidarMarcadorReady,
  lerMarcadorReady,
  montarMarcadorReady,
  orquestrarInstalacao,
  parseOrchestrateArgs,
  escreverMarcadorReadyAtomico,
  exigirCheckPronto,
} from "../scripts/install/orchestrate.mjs";
import { APP_ROLE, upsertDatabaseUrlNoEnv } from "../scripts/install/postgres-provision.mjs";

function tempWorkspace() {
  const dir = mkdtempSync(join(tmpdir(), "cds-orch-"));
  const runtimeDir = join(dir, "runtime");
  const envPath = join(dir, ".env.local");
  mkdirSync(runtimeDir, { recursive: true });
  return { dir, runtimeDir, envPath };
}

function loggerSilent() {
  return { info() {}, warn() {}, error() {} };
}

test("CLI rejeita senha e aceita check/dry-run", () => {
  assert.throws(() => parseOrchestrateArgs(["--password=x"]), /prompt oculto|argumento CLI/i);
  assert.equal(parseOrchestrateArgs(["--check"]).mode, "check");
  assert.equal(parseOrchestrateArgs(["--dry-run", "--host", "127.0.0.1"]).mode, "dry-run");
});

test("interpretar check: pendentes=0 vs pendentes>0", () => {
  const ok = interpretarSaidaCheck("Schema public: inicializado; pendentes=0; PostgreSQL 16.4.");
  assert.equal(ok.pendentes, 0);
  assert.equal(ok.inicializado, true);
  assert.equal(ok.postgresVersion, "16.4.");
  exigirCheckPronto(ok);

  const pend = interpretarSaidaCheck("Schema public: inicializado; pendentes=3; PostgreSQL 16.4");
  assert.throws(() => exigirCheckPronto(pend), /pendentes=3/i);

  const vazio = interpretarSaidaCheck("Schema public: vazio; pronto para bootstrap (sem alteracoes).");
  assert.throws(() => exigirCheckPronto(vazio), /vazio|incompleta/i);
});

test("marcador READY só com metadados não sensíveis", () => {
  const marker = montarMarcadorReady({
    database: "cliente_A",
    host: "127.0.0.1",
    port: 5432,
    appRole: APP_ROLE,
    postgresVersion: "16.4",
  });
  assert.equal(marker.status, "ready");
  assert.equal(marker.migrationsPending, 0);
  assert.equal(marker.database, "cliente_A");
  const json = JSON.stringify(marker);
  assert.equal(/password|DATABASE_URL|postgresql:\/\//i.test(json), false);
});

test("fluxo completo: ordem provision → bootstrap → check → ready", async () => {
  const ws = tempWorkspace();
  const order = [];
  const appUrl = `postgresql://${APP_ROLE}:senha@127.0.0.1:5432/cliente_A`;

  const result = await orquestrarInstalacao(
    { mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
    {
      logger: loggerSilent(),
      async runProvision() {
        order.push("provision");
        writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("FOO=1\n", appUrl), "utf8");
        return { ok: true, database: "cliente_A", installId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" };
      },
      async runBootstrap({ url, database }) {
        order.push("bootstrap");
        const u = new URL(url);
        assert.equal(decodeURIComponent(u.username), APP_ROLE);
        assert.notEqual(decodeURIComponent(u.username), "postgres");
        assert.equal(database, "cliente_A");
        assert.equal(decodeURIComponent(u.pathname.replace(/^\//, "")), "cliente_A");
        return { stdout: "Schema public: bootstrap concluido com 19 migrations.\n", status: 0 };
      },
      async runCheck() {
        order.push("check");
        return { stdout: "Schema public: inicializado; pendentes=0; PostgreSQL 16.4\n", status: 0 };
      },
    },
  );

  assert.deepEqual(order, ["provision", "bootstrap", "check"]);
  assert.equal(result.ok, true);
  assert.ok(result.etapas.includes("invalidar_ready"));
  assert.ok(result.etapas.includes("provision"));
  assert.ok(result.etapas.includes("bootstrap"));
  assert.ok(result.etapas.includes("db_check"));
  assert.ok(result.etapas.includes("ready"));
  assert.ok(existsSync(caminhoReady(ws.runtimeDir)));
  const marker = lerMarcadorReady(ws.runtimeDir);
  assert.equal(marker.database, "cliente_A");
  assert.equal(marker.installId, "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
  assert.equal(marker.migrationsPending, 0);
  assert.equal(readFileSync(ws.envPath, "utf8").includes("FOO=1"), true);
  rmSync(ws.dir, { recursive: true, force: true });
});

test("falha no provisionamento interrompe e não cria READY", async () => {
  const ws = tempWorkspace();
  escreverMarcadorReadyAtomico(ws.runtimeDir, montarMarcadorReady({
    database: "old", host: "127.0.0.1", port: 5432,
  }));
  assert.ok(existsSync(caminhoReady(ws.runtimeDir)));

  await assert.rejects(
    () =>
      orquestrarInstalacao(
        { mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
        {
          logger: loggerSilent(),
          async runProvision() {
            return { ok: false };
          },
          async runBootstrap() {
            throw new Error("não deveria bootstrap");
          },
        },
      ),
    /Provisionamento falhou|interrompida/i,
  );
  assert.equal(existsSync(caminhoReady(ws.runtimeDir)), false, "marcador antigo deve ser invalidado");
  rmSync(ws.dir, { recursive: true, force: true });
});

test("falha no bootstrap impede check final/READY", async () => {
  const ws = tempWorkspace();
  const appUrl = `postgresql://${APP_ROLE}:x@127.0.0.1:5432/db`;
  await assert.rejects(
    () =>
      orquestrarInstalacao(
        { mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
        {
          logger: loggerSilent(),
          async runProvision() {
            writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("", appUrl), "utf8");
            return { ok: true, installId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" };
          },
          async runBootstrap() {
            throw new Error("bootstrap explodiu");
          },
          async runCheck() {
            throw new Error("não deveria check");
          },
        },
      ),
    /bootstrap explodiu/,
  );
  assert.equal(existsSync(caminhoReady(ws.runtimeDir)), false);
  rmSync(ws.dir, { recursive: true, force: true });
});

test("migrations pendentes impedem READY", async () => {
  const ws = tempWorkspace();
  const appUrl = `postgresql://${APP_ROLE}:x@127.0.0.1:5432/db`;
  await assert.rejects(
    () =>
      orquestrarInstalacao(
        { mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
        {
          logger: loggerSilent(),
          async runProvision() {
            writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("", appUrl), "utf8");
            return { ok: true, installId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" };
          },
          async runBootstrap() {
            return { stdout: "ok", status: 0 };
          },
          async runCheck() {
            return { stdout: "Schema public: inicializado; pendentes=2; PostgreSQL 16", status: 0 };
          },
        },
      ),
    /pendentes=2/i,
  );
  assert.equal(existsSync(caminhoReady(ws.runtimeDir)), false);
  rmSync(ws.dir, { recursive: true, force: true });
});

test("banco parcial/vazio após bootstrap interrompe", async () => {
  const ws = tempWorkspace();
  const appUrl = `postgresql://${APP_ROLE}:x@127.0.0.1:5432/db`;
  await assert.rejects(
    () =>
      orquestrarInstalacao(
        { mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
        {
          logger: loggerSilent(),
          async runProvision() {
            writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("", appUrl), "utf8");
            return { ok: true, installId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" };
          },
          async runBootstrap() {
            return { stdout: "noop", status: 0 };
          },
          async runCheck() {
            return {
              stdout: "Schema public: vazio; pronto para bootstrap (sem alteracoes).",
              status: 0,
            };
          },
        },
      ),
    /vazio|incompleta/i,
  );
  rmSync(ws.dir, { recursive: true, force: true });
});

test("reexecução em banco pronto não duplica (provision/bootstrap idempotentes)", async () => {
  const ws = tempWorkspace();
  const appUrl = `postgresql://${APP_ROLE}:x@127.0.0.1:5432/db`;
  writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("", appUrl), "utf8");
  let provisions = 0;
  let bootstraps = 0;

  const deps = {
    logger: loggerSilent(),
    async runProvision() {
      provisions += 1;
      return {
        ok: true,
        databaseCriado: false,
        roleCriada: false,
        envEscrito: false,
        installId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      };
    },
    async runBootstrap() {
      bootstraps += 1;
      return { stdout: "Schema public: ja atualizado; nenhuma migration reaplicada.\n", status: 0 };
    },
    async runCheck() {
      return { stdout: "Schema public: inicializado; pendentes=0; PostgreSQL 16\n", status: 0 };
    },
  };

  await orquestrarInstalacao({ mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir }, deps);
  await orquestrarInstalacao({ mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir }, deps);
  assert.equal(provisions, 2);
  assert.equal(bootstraps, 2);
  assert.ok(lerMarcadorReady(ws.runtimeDir));
  rmSync(ws.dir, { recursive: true, force: true });
});

test("marcador antigo não sobrevive a instalação falha", async () => {
  const ws = tempWorkspace();
  escreverMarcadorReadyAtomico(
    ws.runtimeDir,
    montarMarcadorReady({ database: "old", host: "127.0.0.1", port: 5432 }),
  );
  invalidarMarcadorReady(ws.runtimeDir);
  assert.equal(existsSync(join(ws.runtimeDir, READY_FILE_NAME)), false);
  rmSync(ws.dir, { recursive: true, force: true });
});

test("execução concorrente não intercalada (lock)", () => {
  const ws = tempWorkspace();
  const a = adquirirLockInstalacao(ws.runtimeDir);
  assert.throws(() => adquirirLockInstalacao(ws.runtimeDir), /em andamento|lock/i);
  a.release();
  const b = adquirirLockInstalacao(ws.runtimeDir);
  b.release();
  rmSync(ws.dir, { recursive: true, force: true });
});

test("dry-run não chama bootstrap/provision nem cria READY", async () => {
  const ws = tempWorkspace();
  let boot = 0;
  let prov = 0;
  let lockCalls = 0;
  const r = await orquestrarInstalacao(
    { mode: "dry-run", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
    {
      logger: loggerSilent(),
      acquireLock() {
        lockCalls += 1;
        return { release() {} };
      },
      async runProvision() {
        prov += 1;
        return { ok: true };
      },
      async runBootstrap() {
        boot += 1;
        return { status: 0 };
      },
    },
  );
  assert.equal(r.ok, true);
  assert.equal(r.sideEffects, false);
  assert.equal(boot, 0);
  assert.equal(prov, 0);
  assert.equal(lockCalls, 0);
  assert.equal(existsSync(caminhoReady(ws.runtimeDir)), false);
  assert.ok(r.etapas.includes("dry_run_plano"));
  assert.ok(Array.isArray(r.plano) && r.plano.length >= 4);
  rmSync(ws.dir, { recursive: true, force: true });
});

test("03A: dry-run com READY existente preserva conteúdo e hash", async () => {
  const { createHash } = await import("node:crypto");
  const ws = tempWorkspace();
  const marker = montarMarcadorReady({
    database: "cliente_A",
    host: "127.0.0.1",
    port: 5432,
  });
  escreverMarcadorReadyAtomico(ws.runtimeDir, marker);
  const readyPath = caminhoReady(ws.runtimeDir);
  const before = readFileSync(readyPath);
  const hashBefore = createHash("sha256").update(before).digest("hex");

  const envBody = "FOO=1\nDATABASE_URL=\"postgresql://cds_grafica_app:x@127.0.0.1:5432/cliente_A\"\n";
  writeFileSync(ws.envPath, envBody, "utf8");
  const envHashBefore = createHash("sha256").update(readFileSync(ws.envPath)).digest("hex");

  const logs = [];
  const r = await orquestrarInstalacao(
    { mode: "dry-run", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
    {
      logger: {
        info: (m) => logs.push(String(m)),
        warn: (m) => logs.push(String(m)),
        error: (m) => logs.push(String(m)),
      },
      async runProvision() {
        throw new Error("dry-run não deve chamar provision");
      },
      async runBootstrap() {
        throw new Error("dry-run não deve chamar bootstrap");
      },
      async runCheck() {
        throw new Error("dry-run não deve chamar check");
      },
    },
  );

  assert.equal(r.ok, true);
  assert.equal(r.readyPreserved, true);
  assert.equal(existsSync(readyPath), true);
  const after = readFileSync(readyPath);
  assert.equal(createHash("sha256").update(after).digest("hex"), hashBefore);
  assert.equal(readFileSync(readyPath, "utf8"), before.toString("utf8"));
  assert.equal(createHash("sha256").update(readFileSync(ws.envPath)).digest("hex"), envHashBefore);
  assert.equal(readFileSync(ws.envPath, "utf8"), envBody);
  assert.equal(logs.some((l) => /senha administrativa|Senha administrativa/i.test(l)), false);
  assert.ok(logs.some((l) => /preservado/i.test(l)));
  rmSync(ws.dir, { recursive: true, force: true });
});

test("03A: dry-run sem READY não cria marcador e não pede senha", async () => {
  const ws = tempWorkspace();
  writeFileSync(ws.envPath, "KEEP=1\n", "utf8");
  let passwordAsked = false;
  const r = await orquestrarInstalacao(
    { mode: "dry-run", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
    {
      logger: loggerSilent(),
      provisionDeps: {
        readPassword: async () => {
          passwordAsked = true;
          return "should-not-run";
        },
      },
      async runProvision() {
        passwordAsked = true;
        throw new Error("não deve provisionar");
      },
    },
  );
  assert.equal(r.ok, true);
  assert.equal(r.readyPreserved, false);
  assert.equal(existsSync(caminhoReady(ws.runtimeDir)), false);
  assert.equal(passwordAsked, false);
  assert.equal(readFileSync(ws.envPath, "utf8"), "KEEP=1\n");
  rmSync(ws.dir, { recursive: true, force: true });
});

test("03A: falha de argumentos no dry-run não altera arquivos", async () => {
  const { createHash } = await import("node:crypto");
  const ws = tempWorkspace();
  escreverMarcadorReadyAtomico(
    ws.runtimeDir,
    montarMarcadorReady({ database: "db", host: "127.0.0.1", port: 5432 }),
  );
  const readyPath = caminhoReady(ws.runtimeDir);
  const hashBefore = createHash("sha256").update(readFileSync(readyPath)).digest("hex");
  assert.throws(() => parseOrchestrateArgs(["--dry-run", "--password=secret"]), /CLI/i);
  assert.equal(createHash("sha256").update(readFileSync(readyPath)).digest("hex"), hashBefore);
  rmSync(ws.dir, { recursive: true, force: true });
});

test("03A: instalação real continua invalidando READY antes das etapas", async () => {
  const ws = tempWorkspace();
  escreverMarcadorReadyAtomico(
    ws.runtimeDir,
    montarMarcadorReady({ database: "old", host: "127.0.0.1", port: 5432 }),
  );
  assert.ok(existsSync(caminhoReady(ws.runtimeDir)));
  const appUrl = `postgresql://${APP_ROLE}:x@127.0.0.1:5432/db`;
  let sawReadyGoneBeforeProvision = false;
  await orquestrarInstalacao(
    { mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
    {
      logger: loggerSilent(),
      async runProvision() {
        sawReadyGoneBeforeProvision = !existsSync(caminhoReady(ws.runtimeDir));
        writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("", appUrl), "utf8");
        return { ok: true, installId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" };
      },
      async runBootstrap() {
        return { stdout: "ok", status: 0 };
      },
      async runCheck() {
        return { stdout: "Schema public: inicializado; pendentes=0; PostgreSQL 16\n", status: 0 };
      },
    },
  );
  assert.equal(sawReadyGoneBeforeProvision, true);
  assert.ok(lerMarcadorReady(ws.runtimeDir));
  rmSync(ws.dir, { recursive: true, force: true });
});

test("orquestrador não inicia Next", async () => {
  const src = readFileSync(new URL("../scripts/install/orchestrate.mjs", import.meta.url), "utf8");
  assert.equal(/next (dev|start)|production-runner|server:start|electron/i.test(src), false);
  assert.equal(src.includes("drizzle-kit"), false);
  assert.match(src, /bootstrap\.mjs/);
  assert.match(src, /--confirm-database/);
  assert.match(src, /Não inicia Next\/WinSW/);
});

test("orquestrador recusa banco provisionado diferente do DATABASE_URL", async () => {
  const ws = tempWorkspace();
  const appUrl = `postgresql://${APP_ROLE}:x@127.0.0.1:5432/cliente_B`;
  let boot = 0;
  await assert.rejects(
    () =>
      orquestrarInstalacao(
        { mode: "apply", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
        {
          logger: loggerSilent(),
          async runProvision() {
            writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("", appUrl), "utf8");
            return { ok: true, database: "cliente_A", installId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" };
          },
          async runBootstrap() {
            boot += 1;
            return { stdout: "nao deveria", status: 0 };
          },
        },
      ),
    /banco provisionado \(cliente_A\) difere do DATABASE_URL \(cliente_B\)/,
  );
  assert.equal(boot, 0);
  assert.equal(existsSync(caminhoReady(ws.runtimeDir)), false);
  rmSync(ws.dir, { recursive: true, force: true });
});

test("check mode exige READY + pendentes=0", async () => {
  const ws = tempWorkspace();
  const appUrl = `postgresql://${APP_ROLE}:x@127.0.0.1:5432/db`;
  writeFileSync(ws.envPath, upsertDatabaseUrlNoEnv("", appUrl), "utf8");

  await assert.rejects(
    () =>
      orquestrarInstalacao(
        { mode: "check", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
        { logger: loggerSilent(), async runCheck() { return { stdout: "", status: 0 }; } },
      ),
    /READY ausente/i,
  );

  escreverMarcadorReadyAtomico(
    ws.runtimeDir,
    montarMarcadorReady({ database: "db", host: "127.0.0.1", port: 5432 }),
  );
  const ok = await orquestrarInstalacao(
    { mode: "check", envPath: ws.envPath, runtimeDir: ws.runtimeDir },
    {
      logger: loggerSilent(),
      async runCheck() {
        return { stdout: "Schema public: inicializado; pendentes=0; PostgreSQL 16\n", status: 0 };
      },
    },
  );
  assert.equal(ok.ok, true);
  rmSync(ws.dir, { recursive: true, force: true });
});
