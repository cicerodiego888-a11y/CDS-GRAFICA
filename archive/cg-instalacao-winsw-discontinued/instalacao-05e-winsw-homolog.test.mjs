/**
 * CG-INSTALACAO-05E — layout WinSW de homologação isolado (sem install/start SCM).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(resolve(root, rel), "utf8");
}

function stripXmlComments(xml) {
  return xml.replace(/<!--[\s\S]*?-->/g, "");
}

test("05E: template homolog — id distinto, Manual, env isolado, sem credenciais", () => {
  const xml = read("scripts/windows-service/cds-grafica-next-homolog.xml.template");
  const active = stripXmlComments(xml);
  assert.match(active, /<id>CDSGraficaNextHomolog<\/id>/);
  assert.doesNotMatch(active, /<id>CDSGraficaNext<\/id>/);
  assert.match(active, /<startmode>Manual<\/startmode>/);
  assert.doesNotMatch(active, /delayedAutoStart/);
  assert.doesNotMatch(active, /startmode>Automatic/);
  assert.match(active, /CDS_REQUIRE_DB_READY" value="1"/);
  assert.match(active, /CDS_SERVER_ENV_FILE" value="\{\{ENV_FILE\}\}"/);
  assert.match(active, /CDS_SERVER_RUNTIME_DIR" value="\{\{RUNTIME_DIR\}\}"/);
  assert.doesNotMatch(active, /<env\s+name="DATABASE_URL"/i);
  assert.doesNotMatch(active, /<serviceaccount[\s>]/i);
  assert.doesNotMatch(active, /<password>/i);
  assert.doesNotMatch(active, /postgresql:\/\//i);
});

test("05E: produção permanece Automatic e com id CDSGraficaNext", () => {
  const prod = read("scripts/windows-service/cds-grafica-next.xml.template");
  const active = stripXmlComments(prod);
  assert.match(active, /<id>CDSGraficaNext<\/id>/);
  assert.match(active, /<startmode>Automatic<\/startmode>/);
  assert.doesNotMatch(active, /CDS_SERVER_ENV_FILE/);
  assert.doesNotMatch(active, /homolog-inst05/);
});

test("05E: install-service-homolog usa /p, demand start, StartName e não inicia", () => {
  const src = read("scripts/windows-service/install-service-homolog.ps1");
  assert.match(src, /CDSGraficaNextHomolog/);
  assert.match(src, /install \/p/);
  assert.match(src, /start= demand/);
  assert.doesNotMatch(src, /start=\s*delayed-auto/);
  assert.match(src, /Test-CdsServiceStartNameMatches/);
  assert.match(src, /ExpectedServiceAccount/);
  assert.match(src, /NÃO inicia/);
  assert.match(src, /start-service-homolog\.ps1/);
  assert.doesNotMatch(src, /\$serviceExe start/);
  assert.match(src, /CDSGraficaNext/); // aviso de não alterar produção
  assert.match(src, /NÃO é alterada|não o altera/i);
});

test("05E: start-service-homolog exige confirmação e READY isolado", () => {
  const src = read("scripts/windows-service/start-service-homolog.ps1");
  assert.match(src, /ConfirmServiceStart/);
  assert.match(src, /homolog-inst05/);
  assert.match(src, /install-ready\.json/);
  assert.match(src, /cds_Grafica/);
  assert.match(src, /Test-CdsServiceStartNameMatches/);
  assert.match(src, /CDSGraficaNextHomolog/);
  assert.match(src, /Start homolog recusado/);
});

test("05E: runner lê CDS_SERVER_ENV_FILE e CDS_SERVER_RUNTIME_DIR", () => {
  const runner = read("scripts/server/production-runner.mjs");
  assert.match(runner, /CDS_SERVER_ENV_FILE/);
  assert.match(runner, /CDS_SERVER_RUNTIME_DIR/);
  assert.match(runner, /validarReadyParaServico/);
  assert.match(runner, /serverEnvFile/);
});

test("05E: package.json expõe prepare/install/start homolog e test:instalacao05e", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts["service:prepare-homolog"], /prepare-layout-homolog\.ps1/);
  assert.match(pkg.scripts["service:install-homolog"], /install-service-homolog\.ps1/);
  assert.match(pkg.scripts["service:start-homolog"], /start-service-homolog\.ps1/);
  assert.match(pkg.scripts["test:instalacao05e"], /instalacao-05e/);
});

test("05E: prepare-layout-homolog gera XML isolado sem registrar SCM", () => {
  assert.equal(existsSync(resolve(root, ".env.homolog.inst05")), true);
  assert.equal(
    existsSync(resolve(root, "runtime/homolog-inst05/install-ready.json")),
    true,
  );

  const result = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      resolve(root, "scripts/windows-service/prepare-layout-homolog.ps1"),
    ],
    { encoding: "utf8", windowsHide: true, cwd: root },
  );
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);

  const xmlPath = resolve(root, "runtime/windows-service-homolog/CDSGraficaNextHomolog.xml");
  assert.equal(existsSync(xmlPath), true);
  const xml = readFileSync(xmlPath, "utf8");
  const active = stripXmlComments(xml);

  assert.match(active, /CDSGraficaNextHomolog/);
  assert.match(active, /<startmode>Manual<\/startmode>/);
  assert.doesNotMatch(active, /delayedAutoStart|startmode>Automatic/);
  assert.match(active, /\.env\.homolog\.inst05/);
  assert.match(active, /homolog-inst05/);
  assert.match(active, /CDS_REQUIRE_DB_READY" value="1"/);
  assert.doesNotMatch(active, /<env\s+name="DATABASE_URL"/i);
  assert.doesNotMatch(active, /postgresql:\/\/[^"\s]+@/i);
  assert.doesNotMatch(xml, /password\s*=/i);

  // Produção intacta
  const prodTemplate = read("scripts/windows-service/cds-grafica-next.xml.template");
  assert.match(prodTemplate, /<id>CDSGraficaNext<\/id>/);
  assert.match(result.stdout || "", /NAO instalado|NAO registrado/i);
});
