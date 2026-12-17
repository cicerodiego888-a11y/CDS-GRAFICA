import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { recuperarChaveFiscal } from "../fiscal-key/provisioner.mjs";
import { caminhoStore, diretorioStorePadrao } from "../fiscal-key/store.mjs";
import { redactSecrets } from "./lib/redact.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const modo = process.argv.includes("--start") ? "start" : "dev";

function envLocalContemChaveFiscal() {
  const envPath = path.join(root, ".env.local");
  if (!existsSync(envPath)) return false;
  return readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .some((line) => /^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/.test(line));
}

if (envLocalContemChaveFiscal()) {
  console.error("[cds-fiscal-key] .env.local contém CDS_FISCAL_ENCRYPTION_KEY. A chave não pode residir nesse arquivo.");
  process.exit(1);
}

loadEnv({ path: path.join(root, ".env.local"), quiet: true });

const childEnv = { ...process.env };
delete childEnv.CDS_FISCAL_ENCRYPTION_KEY;

const storePath = caminhoStore(diretorioStorePadrao());
if (existsSync(storePath)) {
  try {
    childEnv.CDS_FISCAL_ENCRYPTION_KEY = recuperarChaveFiscal();
    console.error("[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.");
  } catch (error) {
    console.error("[cds-fiscal-key] recuperação recusada:", error.code || "FISCAL_CHAVE_PROVISIONAMENTO_FALHOU");
    process.exit(1);
  }
} else {
  console.error("[cds-fiscal-key] store ausente; Next inicia sem chave fiscal.");
}

function argValor(nome) {
  const index = process.argv.indexOf(nome);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");
const host = argValor("--hostname") || process.env.CDS_SERVER_HOST || (modo === "start" ? "0.0.0.0" : "127.0.0.1");
const port = argValor("--port") || process.env.CDS_SERVER_PORT || process.env.PORT || "3000";
const args = modo === "start"
  ? [nextCli, "start", "--hostname", host, "--port", port]
  : [nextCli, "dev", "--hostname", host, "--port", port];

const child = spawn(process.execPath, args, {
  cwd: root,
  env: childEnv,
  stdio: "inherit",
  windowsHide: true,
});

child.on("exit", (code, signal) => {
  if (signal) {
    console.error(redactSecrets(`[cds-fiscal-key] Next encerrou por sinal ${signal}`));
  }
  process.exit(code ?? 1);
});
