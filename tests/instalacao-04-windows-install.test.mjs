/**
 * CG-INSTALACAO-04 — evidências históricas WinSW + gate READY do runner.
 * Em 05F o WinSW operacional foi arquivado; assertions usam o arquivo de auditoria.
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const archiveSvc = "archive/cg-instalacao-winsw-discontinued/windows-service";

function read(rel) {
  return readFileSync(resolve(root, rel), "utf8");
}

test("04 histórico: WinSW arquivado (05F); sem Inno/NSIS", () => {
  assert.equal(existsSync(resolve(root, "scripts/windows-service")), false);
  assert.equal(existsSync(resolve(root, archiveSvc, "install-server.ps1")), true);
  assert.equal(existsSync(resolve(root, archiveSvc, "install-service.ps1")), true);
  assert.equal(existsSync(resolve(root, "setup.iss")), false);
  assert.equal(existsSync(resolve(root, "installer.nsi")), false);
  assert.equal(existsSync(resolve(root, "docs/CG-INSTALACAO-04-RELATORIO.md")), true);
});

test("04 histórico (arquivo): install-server ordem stop → db → check → WinSW", () => {
  const src = read(`${archiveSvc}/install-server.ps1`);
  const iStop = src.indexOf("Interrompendo antes do provisionamento");
  const iDb = src.indexOf("Executando pnpm db:install (requer TTY");
  const iCheck = src.indexOf("Executando pnpm db:install --check");
  const iWinsw = src.indexOf("Instalando/atualizando serviço WinSW");
  const iStartGate = src.indexOf("ConfirmServiceStart: validando StartName");
  assert.ok(iStop > 0, "stop");
  assert.ok(iDb > iStop, "db:install após stop");
  assert.ok(iCheck > iDb, "check após db:install");
  assert.ok(iWinsw > iCheck, "WinSW após check");
  assert.ok(iStartGate > iWinsw, "start explícito após WinSW");

  assert.match(src, /db:install falhou[\s\S]*WinSW NÃO será/);
  assert.match(src, /--check falhou[\s\S]*WinSW NÃO será/);
  assert.match(src, /CDS_ADMIN_PASSWORD/);
  assert.match(src, /UserInteractive/);
  assert.match(src, /ConfirmServiceStart/);
  assert.doesNotMatch(src, /\$serviceExe start/);
});

test("04 histórico (arquivo): install-service /p e não inicia", () => {
  const src = read(`${archiveSvc}/install-service.ps1`);
  assert.match(src, /Get-Service -Name "CDSGraficaNext"/);
  assert.match(src, /uninstall/);
  assert.match(src, /NÃO inicia/);
  assert.match(src, /CDS_REQUIRE_DB_READY/);
  assert.match(src, /install \/p/);
  assert.doesNotMatch(src, /\$serviceExe start/);
});

test("04: package.json sem service:*; cds:start e test:instalacao04", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.scripts["service:install-server"], undefined);
  assert.equal(pkg.scripts["cds:start"], "node scripts/cds-start.mjs");
  assert.match(pkg.scripts["test:instalacao04"], /instalacao-04/);
});

test("runner: gate só com flag; test-child não bloqueia sem READY em dev", () => {
  const runner = read("scripts/server/production-runner.mjs");
  assert.match(runner, /CDS_SERVER_TEST_CHILD/);
  assert.match(runner, /gateAtivoNoAmbiente/);
  assert.match(runner, /desenvolvimento \/ sem CDS_REQUIRE_DB_READY/);
});

test("04 histórico: nenhum segredo em template/arquivo WinSW", () => {
  const xml = read(`${archiveSvc}/cds-grafica-next.xml.template`);
  const server = read(`${archiveSvc}/install-server.ps1`);
  for (const body of [xml, server]) {
    assert.doesNotMatch(body, /DATABASE_URL=/);
    assert.doesNotMatch(body, /postgresql:\/\/[^:]+:[^@]+@/);
    assert.doesNotMatch(body, /--password|--admin-password/i);
  }
});
