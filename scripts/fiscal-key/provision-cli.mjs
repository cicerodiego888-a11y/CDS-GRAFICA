import path from "node:path";
import { provisionarChaveFiscal } from "./provisioner.mjs";
import { diretorioStorePadrao } from "./store.mjs";

function arg(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

const storeDir = arg("--store-dir");
const backupDir = arg("--backup-dir");
const autorizarReal = process.argv.includes("--autorizar-store-real");
const padrao = diretorioStorePadrao();

if (!storeDir || !backupDir) {
  console.error("Uso: node scripts/fiscal-key/provision-cli.mjs --store-dir <dir> --backup-dir <dir>");
  process.exit(2);
}

const storeResolvido = path.resolve(storeDir);
if (storeResolvido === path.resolve(padrao) && !autorizarReal) {
  console.error("Provisionamento do store real recusado nesta execução.");
  process.exit(2);
}

try {
  const resultado = await provisionarChaveFiscal({
    storeDir: storeResolvido,
    backupDir: path.resolve(backupDir),
    permitirGeracao: true,
  });
  console.log(JSON.stringify({
    sucesso: resultado.sucesso,
    origem: resultado.origem,
    store: storeResolvido,
    backup: Boolean(resultado.backup),
  }));
} catch (error) {
  console.error(error.code || "FISCAL_CHAVE_PROVISIONAMENTO_FALHOU");
  process.exit(1);
}
