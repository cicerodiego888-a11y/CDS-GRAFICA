/**
 * CG-INSTALACAO-05D — interpretação SeServiceLogonRight / SeDenyServiceLogonRight.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(resolve(root, rel), "utf8");
}

const archivePreflight =
  "archive/cg-instalacao-winsw-discontinued/windows-service/lib/winsw-dpapi-preflight.ps1";
const archiveSelftest =
  "archive/cg-instalacao-winsw-discontinued/windows-service/lib/winsw-dpapi-preflight-05d-selftest.ps1";

test("05D: preflight (arquivo 05F) exporta helpers SID/nome/grupo/negação", () => {
  const src = read(archivePreflight);
  assert.match(src, /Interpret-CdsServiceLogonPolicy/);
  assert.match(src, /Split-CdsSeceditRightValue/);
  assert.match(src, /Convert-CdsSeceditPrincipalToSid/);
  assert.match(src, /Get-CdsEffectivePrincipalSids/);
  assert.match(src, /SeDenyServiceLogonRight/);
  assert.match(src, /ExportFailed/);
  assert.match(src, /SE_SERVICE_LOGON_UNKNOWN/);
  assert.match(src, /SE_SERVICE_LOGON_AUSENTE/);
  assert.match(src, /SE_SERVICE_LOGON_OK/);
  // Falha de exportação não vira ABSENT
  assert.match(src, /ExportFailed[\s\S]*SE_SERVICE_LOGON_UNKNOWN/);
  assert.doesNotMatch(
    src,
    /if \(\$p\.ExitCode -ne 0[\s\S]{0,200}Status = "ABSENT"/,
  );
});

test("05D: selftest PowerShell cobre nome, SID, grupo, negação, export fail", () => {
  const script = resolve(root, archiveSelftest);
  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script],
    { encoding: "utf8", windowsHide: true, cwd: root },
  );
  const out = `${result.stdout || ""}\n${result.stderr || ""}`;
  assert.equal(result.status, 0, out);
  assert.match(out, /PASS conta_exportada_como_nome/);
  assert.match(out, /PASS conta_exportada_como_sid/);
  assert.match(out, /PASS permissao_herdada_por_grupo/);
  assert.match(out, /PASS negacao_direta/);
  assert.match(out, /PASS negacao_por_grupo/);
  assert.match(out, /PASS falha_exportacao_unknown/);
  assert.match(out, /PASS conta_desconhecida_unknown/);
  assert.match(out, /PASS tokens_irresolviveis_unknown/);
  assert.match(out, /PASS ausencia_real_absent/);
  assert.match(out, /SUMMARY failed=0/);
});
