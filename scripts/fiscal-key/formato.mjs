import { criarErro } from "./errors.mjs";

export const FISCAL_KEY_BYTES = 32;
export const STORE_FILENAME = "cds-fiscal-key.v1";
export const BACKUP_FILENAME = "cds-fiscal-key-backup.v1";
export const RECOVERY_FILENAME = "cds-fiscal-key-recovery.v1";
export const DPAPI_ENTROPY_LABEL = "cds-grafica-fiscal-key-v1";
export const STORE_ALGORITHM = "windows-dpapi-current-user";

export function validarChaveFiscal(valor) {
  if (typeof valor !== "string" || valor.length === 0) {
    throw criarErro("FISCAL_CHAVE_INVALIDA", "A chave fiscal está ausente ou não atende ao contrato Base64 de 32 bytes.");
  }
  const decoded = Buffer.from(valor, "base64");
  const canonical = decoded.toString("base64");
  const ok = decoded.length === FISCAL_KEY_BYTES && canonical === valor;
  decoded.fill(0);
  if (!ok) {
    throw criarErro("FISCAL_CHAVE_INVALIDA", "A chave fiscal está ausente ou não atende ao contrato Base64 de 32 bytes.");
  }
  return valor;
}

export function mesmaChave(primeiro, segundo) {
  try {
    validarChaveFiscal(primeiro);
    validarChaveFiscal(segundo);
  } catch {
    return false;
  }
  const a = Buffer.from(primeiro, "base64");
  const b = Buffer.from(segundo, "base64");
  const equal = a.length === b.length && a.equals(b);
  a.fill(0);
  b.fill(0);
  return equal;
}

export function validarFormatoStore(store) {
  if (!store || typeof store !== "object" || Array.isArray(store)) return false;
  const fields = Object.keys(store).sort();
  const expected = ["algoritmo", "ciphertext", "entropia", "versao"];
  if (fields.length !== expected.length || !expected.every((field, index) => field === fields[index])) {
    return false;
  }
  if (store.versao !== 1 || store.algoritmo !== STORE_ALGORITHM) return false;
  if (store.entropia !== DPAPI_ENTROPY_LABEL) return false;
  if (typeof store.ciphertext !== "string" || !store.ciphertext.length) return false;
  const bytes = Buffer.from(store.ciphertext, "base64");
  return bytes.length > 0 && bytes.toString("base64") === store.ciphertext;
}
