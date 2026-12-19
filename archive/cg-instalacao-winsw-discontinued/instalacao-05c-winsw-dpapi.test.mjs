/**
 * CG-INSTALACAO-05C — WinSW sob identidade DPAPI (estrutural; sem install/start real).
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXPECTED_SHA =
  "224BC2A25E9A7897CD465FA77E1E042D8FE317E48AB45C6F8AE1F15452F8F99A";

function read(rel) {
  return readFileSync(resolve(root, rel), "utf8");
}

test("05C: preflight recusa não-interativo, sem elevação, identidade, store, ACL, WinSW", () => {
  const pre = read("scripts/windows-service/lib/winsw-dpapi-preflight.ps1");
  assert.match(pre, /Test-CdsSessionInteractive/);
  assert.match(pre, /Test-CdsProcessElevated/);
  assert.match(pre, /Get-CdsCurrentWindowsIdentityName/);
  assert.match(pre, /STORE_AUSENTE/);
  assert.match(pre, /ACL_INSUFICIENTE/);
  assert.match(pre, /WINSW_AUSENTE/);
  assert.match(pre, /WINSW_SHA256_DIVERGENTE/);
  assert.match(pre, /SE_SERVICE_LOGON_AUSENTE/);
  assert.match(pre, /STARTNAME_DIVERGENTE/);
  assert.match(pre, /Assert-CdsWinswDpapiPreflight/);
  assert.match(pre, new RegExp(EXPECTED_SHA, "i"));
  assert.match(pre, /WindowsIdentity\]::GetCurrent/);
});

test("05C: install-service usa WinSW install /p sem senha em args/env/sc/Read-Host", () => {
  const src = read("scripts/windows-service/install-service.ps1");
  assert.match(src, /install \/p/);
  assert.match(src, /Assert-CdsWinswDpapiPreflight/);
  assert.match(src, /NÃO inicia o serviço/i);
  assert.match(src, /start-service\.ps1/);
  assert.match(src, /CDS_SERVICE_PASSWORD|WINSW_PASSWORD/);
  assert.doesNotMatch(src, /Read-Host/);
  assert.doesNotMatch(src, /sc\.exe config\s+CDSGraficaNext\s+obj=/i);
  assert.doesNotMatch(src, /--password|\/password/i);
  assert.doesNotMatch(src, /Start-Process[\s\S]{0,80}install/);
  assert.doesNotMatch(src, /NT AUTHORITY\\LocalService/);
  assert.match(src, /\$serviceExe install \/p/);
});

test("05C: XML sem senha, DATABASE_URL, serviceaccount ou LocalService fixo", () => {
  const xml = read("scripts/windows-service/cds-grafica-next.xml.template");
  assert.match(xml, /CDS_REQUIRE_DB_READY" value="1"/);
  assert.doesNotMatch(xml, /<serviceaccount[\s>]/i);
  assert.doesNotMatch(xml, /<password>/i);
  assert.doesNotMatch(xml, /<env\s+name="DATABASE_URL"/i);
  assert.doesNotMatch(xml.replace(/<!--[\s\S]*?-->/g, ""), /LocalService/);
  assert.doesNotMatch(xml, /CDS_FISCAL_ENCRYPTION|encryption.?key\s*=/i);
  assert.match(xml, /install \/p/);
  assert.match(xml, /NÃO fixar a conta de serviço local/);
  assert.match(xml, /onfailure action="restart"/);
  assert.match(xml, /roll-by-size/);
  assert.match(xml, /\{\{NODE_EXE\}\}/);
  assert.match(xml, /\{\{RUNNER_JS\}\}/);
});

test("05C: install-server — ConfirmInstall não inicia; start exige ConfirmServiceStart", () => {
  const src = read("scripts/windows-service/install-server.ps1");
  assert.match(src, /ConfirmServiceStart/);
  assert.match(src, /concluiu SEM iniciar o serviço/);
  assert.match(src, /start-service\.ps1/);
  assert.match(src, /install \/p/);
  assert.doesNotMatch(src, /\$serviceExe start/);
  assert.doesNotMatch(src, /SkipServiceStart/);
  assert.doesNotMatch(src, /NT AUTHORITY\\LocalService/);
  assert.match(src, /db:install falhou[\s\S]*WinSW NÃO será/);
});

test("05C: start-service bloqueia StartName divergente e exige ação explícita", () => {
  const src = read("scripts/windows-service/start-service.ps1");
  assert.match(src, /ConfirmServiceStart/);
  assert.match(src, /Test-CdsServiceStartNameMatches/);
  assert.match(src, /STARTNAME_DIVERGENTE|StartName/);
  assert.match(src, /NÃO iniciado/);
  assert.match(src, /Sem correção automática/);
  assert.doesNotMatch(src, /Read-Host/);
  assert.doesNotMatch(src, /sc\.exe config.*password/i);
});

test("05C: WinSW presente com SHA-256 esperado (sem instalar)", () => {
  const exe = resolve(root, "tools/winsw/WinSW.exe");
  assert.equal(existsSync(exe), true, "WinSW.exe deve estar em tools/winsw");
  const hash = createHash("sha256").update(readFileSync(exe)).digest("hex").toUpperCase();
  assert.equal(hash, EXPECTED_SHA);
});

test("05C: verify-dpapi-context não imprime chave e não altera store", () => {
  const src = read("scripts/fiscal-key/verify-dpapi-context.mjs");
  assert.match(src, /recuperarChaveFiscal/);
  assert.doesNotMatch(src, /console\.(log|error)\([^)]*\$\{?chave/);
  assert.doesNotMatch(src, /console\.log\(/);
  assert.doesNotMatch(src, /gravarStore|protegerEVerificar|provisionar/);
  assert.match(src, /Não migra escopo DPAPI/);
});

test("05C: runner aceita CDS_SERVER_ENV_FILE (path) e gate READY permanece", () => {
  const runner = read("scripts/server/production-runner.mjs");
  assert.match(runner, /CDS_SERVER_ENV_FILE/);
  assert.match(runner, /CDS_SERVER_RUNTIME_DIR/);
  assert.match(runner, /validarReadyParaServico/);
  assert.match(runner, /CDS_REQUIRE_DB_READY/);
  assert.doesNotMatch(runner, /DATABASE_URL.*=.*xml/i);
});

test("05C: package.json expõe test:instalacao05c e service:start", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts["test:instalacao05c"], /instalacao-05c/);
  assert.match(pkg.scripts["service:start"], /start-service\.ps1/);
});
