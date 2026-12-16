import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { criarBackupIndependente, restaurarChaveDoBackup } from "./backup.mjs";
import { exigirAclRestrita } from "./acl.mjs";
import { criarProtetorDpapi } from "./dpapi.mjs";
import { contarEnvelopesFiscais } from "./envelopes.mjs";
import { criarErro } from "./errors.mjs";
import {
  DPAPI_ENTROPY_LABEL,
  STORE_ALGORITHM,
  mesmaChave,
  validarChaveFiscal,
} from "./formato.mjs";
import {
  caminhoStore,
  diretorioStorePadrao,
  gravarStoreExclusivo,
  lerStore,
} from "./store.mjs";

function protetorOuFalhar(protector) {
  const atual = protector ?? criarProtetorDpapi();
  if (!atual || typeof atual.isAvailable !== "function" || !atual.isAvailable()) {
    throw criarErro(
      "FISCAL_CHAVE_DPAPI_INDISPONIVEL",
      "A proteção DPAPI do sistema operacional está indisponível.",
    );
  }
  return atual;
}

function protegerEVerificar(chave, protector) {
  validarChaveFiscal(chave);
  let ciphertext;
  try {
    ciphertext = protector.protect(chave);
  } catch (error) {
    if (error && error.code === "FISCAL_CHAVE_DPAPI_INDISPONIVEL") throw error;
    throw criarErro("FISCAL_CHAVE_PROTECAO_FALHOU", "Não foi possível proteger a chave fiscal com DPAPI.");
  }
  if (!Buffer.isBuffer(ciphertext) || ciphertext.length === 0) {
    throw criarErro("FISCAL_CHAVE_PROTECAO_FALHOU", "Não foi possível proteger a chave fiscal com DPAPI.");
  }
  let recuperada;
  try {
    recuperada = protector.unprotect(ciphertext);
  } catch (error) {
    const falha = criarErro(
      "FISCAL_CHAVE_VERIFICACAO_FALHOU",
      "A chave fiscal recém-protegida não passou pela verificação de recuperação.",
    );
    falha.cause = error;
    throw falha;
  }
  if (!mesmaChave(chave, recuperada)) {
    throw criarErro(
      "FISCAL_CHAVE_VERIFICACAO_FALHOU",
      "A chave fiscal recém-protegida não corresponde à chave original.",
    );
  }
  return {
    versao: 1,
    algoritmo: STORE_ALGORITHM,
    entropia: DPAPI_ENTROPY_LABEL,
    ciphertext: ciphertext.toString("base64"),
  };
}

export function recuperarChaveFiscal({
  storeDir = diretorioStorePadrao(),
  protector,
} = {}) {
  const atual = protetorOuFalhar(protector);
  const storePath = caminhoStore(storeDir);
  if (!existsSync(storePath)) {
    throw criarErro("FISCAL_CHAVE_AUSENTE", "O armazenamento protegido da chave fiscal não existe.");
  }
  exigirAclRestrita(storeDir);
  exigirAclRestrita(storePath);
  const store = lerStore(storePath);
  let chave;
  try {
    chave = atual.unprotect(Buffer.from(store.ciphertext, "base64"));
  } catch (error) {
    const falha = criarErro(
      "FISCAL_CHAVE_DESCRIPTOGRAFIA_FALHOU",
      "Não foi possível recuperar a chave fiscal com a proteção DPAPI do usuário atual.",
    );
    falha.cause = error;
    throw falha;
  }
  return validarChaveFiscal(chave);
}

export async function provisionarChaveFiscal({
  storeDir = diretorioStorePadrao(),
  backupDir,
  permitirGeracao = true,
  databaseUrl = process.env.DATABASE_URL,
  contarEnvelopes,
  protector,
  cryptoRandomBytes = randomBytes,
} = {}) {
  const atual = protetorOuFalhar(protector);
  const storePath = caminhoStore(storeDir);

  if (existsSync(storePath)) {
    const chave = recuperarChaveFiscal({ storeDir, protector: atual });
    return { sucesso: true, origem: "armazenamento-protegido", chave };
  }

  if (!permitirGeracao) {
    throw criarErro(
      "FISCAL_CHAVE_AUSENTE_SEM_GERACAO",
      "A chave fiscal original não está disponível; a geração automática foi bloqueada.",
    );
  }

  const envelopes = contarEnvelopes
    ? await contarEnvelopes()
    : await contarEnvelopesFiscais(databaseUrl);
  if (envelopes > 0) {
    throw criarErro(
      "FISCAL_CHAVE_AUSENTE_COM_ENVELOPES",
      "Há envelopes fiscais persistidos, mas a chave original não está disponível.",
    );
  }

  const chave = cryptoRandomBytes(32).toString("base64");
  validarChaveFiscal(chave);
  const store = protegerEVerificar(chave, atual);

  try {
    gravarStoreExclusivo(storePath, store);
  } catch (error) {
    if (error && error.code === "EEXIST") {
      const persistida = recuperarChaveFiscal({ storeDir, protector: atual });
      return { sucesso: true, origem: "armazenamento-concorrente", chave: persistida };
    }
    throw error;
  }

  const persistida = recuperarChaveFiscal({ storeDir, protector: atual });
  if (!mesmaChave(chave, persistida)) {
    throw criarErro(
      "FISCAL_CHAVE_PERSISTENCIA_VERIFICACAO_FALHOU",
      "A chave fiscal gravada não corresponde à chave validada antes da persistência.",
    );
  }
  const raw = readFileSync(storePath, "utf8");
  if (raw.includes(persistida)) {
    throw criarErro(
      "FISCAL_CHAVE_PERSISTENCIA_VERIFICACAO_FALHOU",
      "O armazenamento persistiu material em claro e foi recusado.",
    );
  }

  let backup = null;
  if (backupDir) {
    backup = criarBackupIndependente(persistida, backupDir);
    const restaurada = restaurarChaveDoBackup(backupDir);
    if (!mesmaChave(persistida, restaurada)) {
      throw criarErro(
        "FISCAL_CHAVE_BACKUP_FALHOU",
        "O backup independente não recuperou a mesma chave fiscal.",
      );
    }
  }

  return { sucesso: true, origem: "gerada", chave: persistida, backup };
}

export async function restaurarChaveFiscalNoStore({
  storeDir,
  backupDir,
  protector,
} = {}) {
  const chave = restaurarChaveDoBackup(backupDir);
  if (existsSync(caminhoStore(storeDir))) {
    throw criarErro("EEXIST", "O armazenamento protegido da chave fiscal já existe.");
  }
  const atual = protetorOuFalhar(protector);
  const store = protegerEVerificar(chave, atual);
  gravarStoreExclusivo(caminhoStore(storeDir), store);
  const persistida = recuperarChaveFiscal({ storeDir, protector: atual });
  if (!mesmaChave(chave, persistida)) {
    throw criarErro(
      "FISCAL_CHAVE_PERSISTENCIA_VERIFICACAO_FALHOU",
      "A chave restaurada não corresponde ao backup independente.",
    );
  }
  return { sucesso: true, origem: "backup-independente", chave: persistida };
}
