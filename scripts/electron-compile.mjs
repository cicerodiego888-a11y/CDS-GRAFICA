import { copyFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { envSemChaveFiscal } from "./lib/env-sem-chave-fiscal.mjs";

/**
 * Compila o shell Electron (tsc) e copia páginas locais para dist-electron/.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const compile = spawnSync(
  process.execPath,
  [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.electron.json"],
  { cwd: root, stdio: "inherit", env: envSemChaveFiscal() },
);

if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

const distDir = path.join(root, "dist-electron");
mkdirSync(distDir, { recursive: true });
for (const fileName of ["offline.html", "configure.html", "local-backend.html"]) {
  copyFileSync(path.join(root, "electron", fileName), path.join(distDir, fileName));
}

console.log("electron:compile ok (dist-electron + páginas locais)");
