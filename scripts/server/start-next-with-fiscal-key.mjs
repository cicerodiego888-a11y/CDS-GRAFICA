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

const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");
const args = modo === "start"
  ? [nextCli, "start", "--hostname", process.env.CDS_SERVER_HOST || "0.0.0.0", "--port", process.env.CDS_SERVER_PORT || "3000"]
  : [nextCli, "dev"];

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
