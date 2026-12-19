/**
 * CG-INSTALACAO-05F — layout homolog WinSW (05E) descontinuado operacionalmente.
 * Relatório histórico docs/CG-INSTALACAO-05E-RELATORIO.md preservado.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const archive = path.join(root, "archive", "cg-instalacao-winsw-discontinued");

test("05E descontinuado: homolog WinSW arquivado; sem service:*-homolog", () => {
  assert.equal(existsSync(path.join(root, "scripts/windows-service")), false);
  assert.equal(
    existsSync(path.join(archive, "windows-service", "cds-grafica-next-homolog.xml.template")),
    true,
  );
  assert.equal(existsSync(path.join(archive, "windows-service", "prepare-layout-homolog.ps1")), true);
  assert.equal(existsSync(path.join(root, "docs", "CG-INSTALACAO-05E-RELATORIO.md")), true);

  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.scripts["service:prepare-homolog"], undefined);
  assert.equal(pkg.scripts["service:install-homolog"], undefined);
  assert.equal(pkg.scripts["service:start-homolog"], undefined);

  const archived = readFileSync(
    path.join(archive, "windows-service", "cds-grafica-next-homolog.xml.template"),
    "utf8",
  );
  assert.match(archived, /CDSGraficaNextHomolog/);
  assert.match(archived, /<startmode>Manual<\/startmode>/);
});
