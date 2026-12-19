/**
 * CG-INSTALACAO-05F — WinSW (05C) descontinuado operacionalmente.
 * Relatório histórico docs/CG-INSTALACAO-05C-RELATORIO.md preservado.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const archive = path.join(root, "archive", "cg-instalacao-winsw-discontinued");

test("05C descontinuado: operação sem WinSW; artefatos só no arquivo", () => {
  assert.equal(existsSync(path.join(root, "scripts/windows-service")), false);
  assert.equal(existsSync(path.join(root, "tools/winsw", "WinSW.exe")), false);
  assert.equal(existsSync(path.join(archive, "windows-service", "install-service.ps1")), true);
  assert.equal(existsSync(path.join(archive, "windows-service", "lib", "winsw-dpapi-preflight.ps1")), true);
  assert.equal(existsSync(path.join(archive, "winsw", "WinSW.exe")), true);
  assert.equal(existsSync(path.join(root, "docs", "CG-INSTALACAO-05C-RELATORIO.md")), true);

  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts["service:install"], undefined);
  assert.equal(pkg.scripts["service:start"], undefined);
});
