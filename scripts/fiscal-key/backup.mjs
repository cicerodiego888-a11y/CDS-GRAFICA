import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { restringirAcl } from "./acl.mjs";
import { criarErro } from "./errors.mjs";
import {
  BACKUP_FILENAME,
  RECOVERY_FILENAME,
  validarChaveFiscal,
} from "./formato.mjs";

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

function derivar(recoverySecret, salt) {
  return scryptSync(recoverySecret, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
}

export function criarBackupIndependente(chave, backupDir) {
  validarChaveFiscal(chave);
  mkdirSync(backupDir, { recursive: true });
  restringirAcl(backupDir, { diretorio: true });

  const recoverySecret = randomBytes(32);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const wrapping = derivar(recoverySecret, salt);
  try {
    const cipher = createCipheriv("aes-256-gcm", wrapping, iv);
    cipher.setAAD(Buffer.from("cds-fiscal-key-backup-v1", "utf8"));
    const ciphertext = Buffer.concat([cipher.update(Buffer.from(chave, "utf8")), cipher.final()]);
    const backup = {
      versao: 1,
      algoritmo: "aes-256-gcm",
      kdf: "scrypt",
      salt: salt.toString("base64"),
      iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64"),
    };
    const backupPath = path.join(backupDir, BACKUP_FILENAME);
    const recoveryPath = path.join(backupDir, RECOVERY_FILENAME);
    writeFileSync(backupPath, `${JSON.stringify(backup)}\n`, { encoding: "utf8", flag: "wx" });
    writeFileSync(recoveryPath, `${recoverySecret.toString("base64")}\n`, { encoding: "utf8", flag: "wx" });
    restringirAcl(backupPath);
    restringirAcl(recoveryPath);
    return { backupPath, recoveryPath };
  } catch (error) {
    if (error && error.code === "EEXIST") {
      throw criarErro("FISCAL_CHAVE_BACKUP_EXISTENTE", "O backup da chave fiscal já existe e não será sobrescrito.");
    }
    throw criarErro("FISCAL_CHAVE_BACKUP_FALHOU", "Não foi possível gravar o backup independente da chave fiscal.");
  } finally {
    wrapping.fill(0);
    recoverySecret.fill(0);
  }
}

export function restaurarChaveDoBackup(backupDir) {
  const backupPath = path.join(backupDir, BACKUP_FILENAME);
  const recoveryPath = path.join(backupDir, RECOVERY_FILENAME);
  let backup;
  let recoverySecret;
  try {
    backup = JSON.parse(readFileSync(backupPath, "utf8"));
    recoverySecret = Buffer.from(readFileSync(recoveryPath, "utf8").trim(), "base64");
  } catch {
    throw criarErro("FISCAL_CHAVE_BACKUP_INVALIDO", "O backup independente da chave fiscal está ausente ou inválido.");
  }
  if (
    backup?.versao !== 1
    || backup?.algoritmo !== "aes-256-gcm"
    || backup?.kdf !== "scrypt"
    || recoverySecret.length !== 32
  ) {
    recoverySecret.fill(0);
    throw criarErro("FISCAL_CHAVE_BACKUP_INVALIDO", "O backup independente da chave fiscal está ausente ou inválido.");
  }
  const wrapping = derivar(recoverySecret, Buffer.from(backup.salt, "base64"));
  recoverySecret.fill(0);
  try {
    const decipher = createDecipheriv("aes-256-gcm", wrapping, Buffer.from(backup.iv, "base64"));
    decipher.setAAD(Buffer.from("cds-fiscal-key-backup-v1", "utf8"));
    decipher.setAuthTag(Buffer.from(backup.tag, "base64"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(backup.ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
    return validarChaveFiscal(plain);
  } catch {
    throw criarErro("FISCAL_CHAVE_BACKUP_INVALIDO", "Não foi possível restaurar a chave fiscal a partir do backup independente.");
  } finally {
    wrapping.fill(0);
  }
}
