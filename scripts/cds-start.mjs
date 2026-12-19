/**
 * CG-INSTALACAO-05F/05G — comando oficial de inicialização desktop local.
 * Compila o shell Electron e sobe o app em modo desktop (Next via inicializador fiscal).
 * Isolamento de homologação (opcional): CDS_SERVER_ENV_FILE + CDS_SERVER_RUNTIME_DIR.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { envSemChaveFiscal } from "./lib/env-sem-chave-fiscal.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const electronBinary = require("electron");

function envDesktop() {
  const env = envSemChaveFiscal();
  const next = {
    ...env,
    CDS_ELECTRON_MODE: "desktop",
    CDS_ELECTRON_SPAWN_NEXT: "1",
    CDS_ELECTRON_URL: process.env.CDS_ELECTRON_URL ?? "http://127.0.0.1:3000",
    CDS_NODE_BINARY: process.execPath,
  };
  if (process.env.CDS_SERVER_ENV_FILE) {
    next.CDS_SERVER_ENV_FILE = process.env.CDS_SERVER_ENV_FILE;
  }
  if (process.env.CDS_SERVER_RUNTIME_DIR) {
    next.CDS_SERVER_RUNTIME_DIR = process.env.CDS_SERVER_RUNTIME_DIR;
  }
  delete next.DATABASE_URL;
  delete next.CDS_FISCAL_ENCRYPTION_KEY;
  return next;
}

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
    env: envDesktop(),
  });

  electron.on("exit", (electronCode) => {
    process.exit(electronCode ?? 0);
  });
});
