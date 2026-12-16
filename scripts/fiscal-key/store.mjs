import { randomBytes } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { restringirAcl } from "./acl.mjs";
import { criarErro } from "./errors.mjs";
import { STORE_FILENAME, validarFormatoStore } from "./formato.mjs";

export function diretorioStorePadrao() {
  if (process.env.CDS_FISCAL_KEY_STORE_DIR) {
    return path.resolve(process.env.CDS_FISCAL_KEY_STORE_DIR);
  }
  const programData = process.env.PROGRAMDATA || "C:\\ProgramData";
  return path.join(programData, "CDS Grafica", "secrets");
}

export function caminhoStore(storeDir = diretorioStorePadrao()) {
  return path.join(storeDir, STORE_FILENAME);
}

export function garantirDiretorioStore(storeDir) {
  mkdirSync(storeDir, { recursive: true });
  restringirAcl(storeDir, { diretorio: true });
}

export function lerStore(storePath) {
  let raw;
  try {
    raw = readFileSync(storePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      throw criarErro("FISCAL_CHAVE_AUSENTE", "O armazenamento protegido da chave fiscal não existe.");
    }
    throw criarErro("FISCAL_CHAVE_LEITURA_FALHOU", "Não foi possível ler o armazenamento protegido da chave fiscal.");
  }
  let store;
  try {
    store = JSON.parse(raw);
  } catch {
    throw criarErro("FISCAL_CHAVE_STORE_CORROMPIDO", "O armazenamento protegido da chave fiscal está corrompido.");
  }
  if (!validarFormatoStore(store)) {
    throw criarErro("FISCAL_CHAVE_STORE_CORROMPIDO", "O armazenamento protegido da chave fiscal está corrompido.");
  }
  return store;
}

export function gravarStoreExclusivo(storePath, store) {
  if (!validarFormatoStore(store)) {
    throw criarErro("FISCAL_CHAVE_STORE_CORROMPIDO", "O armazenamento protegido da chave fiscal está corrompido.");
  }
  const directory = path.dirname(storePath);
  garantirDiretorioStore(directory);
  if (existsSync(storePath)) {
    const error = criarErro("EEXIST", "O armazenamento protegido da chave fiscal já existe.");
    error.code = "EEXIST";
    throw error;
  }

  const temporario = path.join(
    directory,
    `${STORE_FILENAME}.${process.pid}.${randomBytes(8).toString("hex")}.tmp`,
  );
  let descriptor;
  try {
    descriptor = openSync(temporario, "wx", 0o600);
    writeFileSync(descriptor, `${JSON.stringify(store)}\n`, "utf8");
    fsyncSync(descriptor);
    closeSync(descriptor);
    descriptor = undefined;

    const destino = openSync(storePath, "wx", 0o600);
    try {
      writeFileSync(destino, `${JSON.stringify(store)}\n`, "utf8");
      fsyncSync(destino);
    } finally {
      closeSync(destino);
    }
    restringirAcl(storePath, { diretorio: false });
  } catch (error) {
    if (error && error.code === "EEXIST") throw error;
    if (error && typeof error.code === "string" && error.code.startsWith("FISCAL_")) throw error;
    throw criarErro("FISCAL_CHAVE_PERSISTENCIA_FALHOU", "Não foi possível persistir com segurança a chave fiscal.");
  } finally {
    if (descriptor !== undefined) {
      try { closeSync(descriptor); } catch { /* ignore */ }
    }
    try { unlinkSync(temporario); } catch { /* ignore */ }
  }
}
