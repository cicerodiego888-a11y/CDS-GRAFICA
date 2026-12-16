import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { envSemChaveFiscal } from "./lib/env-sem-chave-fiscal.mjs";

/**
 * Modo estação: Electron thin-client contra o Next.js central.
 * Não inicia Next.js. Usa CDS_ELECTRON_URL (default 127.0.0.1:3000 só se ausente).
 * Sem credenciais e sem fallback silencioso para outro host.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const electronBinary = require("electron");

const compile = spawn(
  process.execPath,
  [path.join(root, "scripts", "electron-compile.mjs")],
  { cwd: root, stdio: "inherit", env: envSemChaveFiscal() },
);

compile.on("exit", (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
    return;
  }

  const electron = spawn(electronBinary, ["."], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...envSemChaveFiscal(),
      CDS_ELECTRON_MODE: "station",
      CDS_ELECTRON_SPAWN_NEXT: "0",
      CDS_ELECTRON_URL: process.env.CDS_ELECTRON_URL ?? "http://127.0.0.1:3000",
    },
  });

  electron.on("exit", (electronCode) => {
    process.exit(electronCode ?? 0);
  });
});
