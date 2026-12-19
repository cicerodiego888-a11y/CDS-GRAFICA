/**
 * CG-INSTALACAO-05 — Homologação E2E.
 * Sem INSTALACAO02_ADMIN_URL / ambiente descartável: não executa instalação real
 * e não simula aprovação. cds_Grafica oficial nunca é alvo descartável.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(root, ".env.local"), quiet: true });

test("05 pré-verificação: INSTALACAO02_ADMIN_URL e isolamento do oficial", (t) => {
  const admin = process.env.INSTALACAO02_ADMIN_URL || null;
  const official = process.env.DATABASE_URL || null;

  if (official) {
    const db = decodeURIComponent(new URL(official).pathname.replace(/^\//, ""));
    assert.equal(db, "cds_Grafica");
    assert.equal(decodeURIComponent(new URL(official).username), "cds_grafica_app");
  }

  if (!admin) {
    t.diagnostic(
      "IMPEDIMENTO E2E: INSTALACAO02_ADMIN_URL ausente. " +
        "Homologação real PostgreSQL NÃO executada. " +
        "cds_Grafica oficial NÃO usado como descartável. " +
        "Não simular aprovação integrada.",
    );
    assert.ok(true, "impedimento registrado — homologação real interrompida");
    return;
  }

  const parsed = new URL(admin);
  const adminDb = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.notEqual(adminDb, "cds_Grafica", "admin URL não pode apontar ao oficial como alvo de teste destrutivo");
  assert.ok(["127.0.0.1", "localhost", "::1"].includes(parsed.hostname));
  t.diagnostic(`Ambiente admin presente (db=${adminDb}) — executar provision/bootstrap reais fora deste gate de ausência.`);
});

test("05 pré-verificação: WinSW descontinuado (05F); READY gate e arquivo histórico", (t) => {
  t.diagnostic(
    "05F: WinSW operacional removido. Artefatos históricos em archive/cg-instalacao-winsw-discontinued/.",
  );
  assert.equal(existsSync(resolve(root, "scripts/windows-service")), false);
  assert.equal(existsSync(resolve(root, "tools/winsw/WinSW.exe")), false);
  assert.equal(existsSync(resolve(root, "scripts/install/ready-gate.mjs")), true);
  const xml = readFileSync(
    resolve(
      root,
      "archive/cg-instalacao-winsw-discontinued/windows-service/cds-grafica-next.xml.template",
    ),
    "utf8",
  );
  assert.match(xml, /CDS_REQUIRE_DB_READY" value="1"/);
  assert.doesNotMatch(xml, /<env name="DATABASE_URL"/);
});

test("05 segurança estrutural: sem transporte de senha admin", () => {
  const server = readFileSync(
    resolve(
      root,
      "archive/cg-instalacao-winsw-discontinued/windows-service/install-server.ps1",
    ),
    "utf8",
  );
  assert.match(server, /CDS_ADMIN_PASSWORD/);
  assert.match(server, /UserInteractive/);
  assert.doesNotMatch(server, /--admin-password|--password=/i);
  const provision = readFileSync(resolve(root, "scripts/install/postgres-provision.mjs"), "utf8");
  assert.match(provision, /nunca CLI/i);
  assert.match(provision, /não pode ser passada por argumento CLI/i);
  assert.match(provision, /Prompt oculto requer TTY/i);
});
