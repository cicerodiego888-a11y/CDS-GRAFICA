import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { APP_ROLE } from "../scripts/install/postgres-provision.mjs";
import {
  escreverMarcadorReadyAtomico,
  montarMarcadorReady,
} from "../scripts/install/orchestrate.mjs";
import {
  compararIdentidadeMarcadorComUrl,
  gateAtivoNoAmbiente,
  validarEstruturaMarcador,
  validarReadyParaServico,
} from "../scripts/install/ready-gate.mjs";

function ws() {
  const dir = mkdtempSync(join(tmpdir(), "cds-gate-"));
  const runtimeDir = join(dir, "runtime");
  mkdirSync(runtimeDir, { recursive: true });
  const envPath = join(dir, ".env.local");
  return { dir, runtimeDir, envPath };
}

const appUrl = `postgresql://${APP_ROLE}:segredo@127.0.0.1:5432/cliente_A`;

function markerOk(extra = {}) {
  return montarMarcadorReady({
    database: "cliente_A",
    host: "127.0.0.1",
    port: 5432,
    appRole: APP_ROLE,
    ...extra,
  });
}

test("gate inativo sem CDS_REQUIRE_DB_READY (dev local)", async () => {
  assert.equal(gateAtivoNoAmbiente({}), false);
  assert.equal(gateAtivoNoAmbiente({ CDS_REQUIRE_DB_READY: "1" }), true);
  const r = await validarReadyParaServico({ env: {} });
  assert.equal(r.ok, true);
  assert.equal(r.skipped, true);
});

test("READY válido + identidade + conectividade: serviço pode iniciar", async () => {
  const w = ws();
  escreverMarcadorReadyAtomico(w.runtimeDir, markerOk());
  writeFileSync(w.envPath, `DATABASE_URL="${appUrl}"\n`, "utf8");
  const r = await validarReadyParaServico(
    {
      runtimeDir: w.runtimeDir,
      envPath: w.envPath,
      databaseUrl: appUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    },
    {
      async connect() {
        return { ok: true };
      },
      async lerComentarioBanco() {
        return { ok: true, database: "cliente_A", usuario: APP_ROLE, comment: "" };
      },
    },
  );
  assert.equal(r.ok, true);
  assert.equal(r.skipped, undefined);
  rmSync(w.dir, { recursive: true, force: true });
});

test("READY ausente: serviço não inicia", async () => {
  const w = ws();
  const r = await validarReadyParaServico({
    runtimeDir: w.runtimeDir,
    envPath: w.envPath,
    databaseUrl: appUrl,
    env: { CDS_REQUIRE_DB_READY: "1" },
    skipMigrationCheck: true,
  });
  assert.equal(r.ok, false);
  assert.equal(r.codigo, "READY_AUSENTE");
  rmSync(w.dir, { recursive: true, force: true });
});

test("READY inválido: serviço não inicia", async () => {
  const w = ws();
  writeFileSync(
    join(w.runtimeDir, "install-ready.json"),
    JSON.stringify({ status: "broken", migrationsPending: 0 }),
    "utf8",
  );
  const r = await validarReadyParaServico({
    runtimeDir: w.runtimeDir,
    envPath: w.envPath,
    databaseUrl: appUrl,
    env: { CDS_REQUIRE_DB_READY: "1" },
    skipMigrationCheck: true,
  });
  assert.equal(r.ok, false);
  assert.ok(["READY_INVALIDO", "READY_AUSENTE"].includes(r.codigo));
  rmSync(w.dir, { recursive: true, force: true });
});

test("banco inacessível: serviço não inicia", async () => {
  const w = ws();
  escreverMarcadorReadyAtomico(w.runtimeDir, markerOk());
  const r = await validarReadyParaServico(
    {
      runtimeDir: w.runtimeDir,
      envPath: w.envPath,
      databaseUrl: appUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    },
    {
      async connect() {
        return { ok: false, codigo: "BANCO_INACESSIVEL", message: "down" };
      },
    },
  );
  assert.equal(r.ok, false);
  assert.equal(r.codigo, "BANCO_INACESSIVEL");
  rmSync(w.dir, { recursive: true, force: true });
});

test("identidade do banco incompatível: serviço não inicia", () => {
  const marker = markerOk();
  const bad = compararIdentidadeMarcadorComUrl(
    marker,
    `postgresql://${APP_ROLE}:x@127.0.0.1:5432/outro_db`,
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.codigo, "IDENTIDADE_INCOMPATIVEL");

  const badRole = compararIdentidadeMarcadorComUrl(
    marker,
    "postgresql://postgres:x@127.0.0.1:5432/cliente_A",
  );
  assert.equal(badRole.ok, false);
});

test("migrations pendentes: serviço não inicia", async () => {
  const w = ws();
  escreverMarcadorReadyAtomico(w.runtimeDir, markerOk());
  const r = await validarReadyParaServico(
    {
      runtimeDir: w.runtimeDir,
      envPath: w.envPath,
      databaseUrl: appUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
    },
    {
      async connect() {
        return { ok: true };
      },
      async lerComentarioBanco() {
        return { ok: true, database: "cliente_A", usuario: APP_ROLE, comment: "" };
      },
      runCheck() {
        return {
          ok: false,
          codigo: "MIGRATIONS_PENDENTES",
          message: "pendentes=2",
        };
      },
    },
  );
  assert.equal(r.ok, false);
  assert.equal(r.codigo, "MIGRATIONS_PENDENTES");
  rmSync(w.dir, { recursive: true, force: true });
});

test("estrutura do marcador rejeita pendentes≠0", () => {
  const m = markerOk();
  m.migrationsPending = 3;
  const v = validarEstruturaMarcador(m);
  assert.equal(v.ok, false);
  assert.equal(v.codigo, "MIGRATIONS_PENDENTES");
});

test("READY com installId de outra instalação: serviço não inicia", async () => {
  const w = ws();
  escreverMarcadorReadyAtomico(
    w.runtimeDir,
    markerOk({ installId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }),
  );
  writeFileSync(w.envPath, `DATABASE_URL="${appUrl}"\n`, "utf8");
  writeFileSync(
    join(w.runtimeDir, "install-identity.json"),
    `${JSON.stringify({
      identityFormat: "cds-install-v1",
      installId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      database: "cliente_A",
    }, null, 2)}\n`,
    "utf8",
  );
  const r = await validarReadyParaServico(
    {
      runtimeDir: w.runtimeDir,
      envPath: w.envPath,
      databaseUrl: appUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    },
    {
      async connect() {
        return { ok: true };
      },
      async lerComentarioBanco() {
        return {
          ok: true,
          database: "cliente_A",
          usuario: APP_ROLE,
          comment: "cds-install:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        };
      },
    },
  );
  assert.equal(r.ok, false);
  assert.equal(r.codigo, "IDENTIDADE_INCOMPATIVEL");
  rmSync(w.dir, { recursive: true, force: true });
});

test("gate não vazasegredos na mensagem de identidade", () => {
  const marker = markerOk();
  const r = compararIdentidadeMarcadorComUrl(
    marker,
    `postgresql://${APP_ROLE}:SuperSegredo@127.0.0.1:5432/outro`,
  );
  assert.equal(r.ok, false);
  assert.equal(String(r.message).includes("SuperSegredo"), false);
});

test("production-runner importa gate e XML define CDS_REQUIRE_DB_READY", () => {
  const runner = readFileSync(
    new URL("../scripts/server/production-runner.mjs", import.meta.url),
    "utf8",
  );
  assert.match(runner, /validarReadyParaServico/);
  assert.match(runner, /CDS_REQUIRE_DB_READY/);
  assert.match(runner, /gate READY inativo/);

  const xml = readFileSync(
    new URL(
      "../archive/cg-instalacao-winsw-discontinued/windows-service/cds-grafica-next.xml.template",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(xml, /CDS_REQUIRE_DB_READY" value="1"/);
  assert.doesNotMatch(xml, /<env name="DATABASE_URL"/);
  assert.doesNotMatch(xml, /--password|--admin-password/i);
});
