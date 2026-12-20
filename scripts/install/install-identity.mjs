/**
 * Identidade persistente da instalação.
 * Reutiliza COMMENT ON DATABASE e um arquivo local no runtime.
 * Não cria tabela nova e não grava credenciais.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const INSTALL_IDENTITY_FILE = "install-identity.json";
export const IDENTITY_FORMAT = "cds-install-v1";
const COMMENT_PREFIX = "cds-install:";
const INSTALL_ID_RE = /^[a-f0-9]{32}$/;

export function caminhoIdentidadeInstalacao(runtimeDir) {
  return resolve(runtimeDir, INSTALL_IDENTITY_FILE);
}

export function gerarInstallId() {
  return randomBytes(16).toString("hex");
}

export function comentarioDaInstalacao(installId) {
  return `${COMMENT_PREFIX}${installId}`;
}

export function installIdValido(installId) {
  return typeof installId === "string" && INSTALL_ID_RE.test(installId);
}

export function installIdDoComentario(comment) {
  const texto = String(comment || "").trim();
  if (!texto.startsWith(COMMENT_PREFIX)) return null;
  const id = texto.slice(COMMENT_PREFIX.length);
  return INSTALL_ID_RE.test(id) ? id : null;
}

export function arquivoIdentidadeExiste(runtimeDir) {
  return existsSync(caminhoIdentidadeInstalacao(runtimeDir));
}

export function lerIdentidadeInstalacao(runtimeDir) {
  const path = caminhoIdentidadeInstalacao(runtimeDir);
  if (!existsSync(path)) return null;
  const raw = readFileSync(path, "utf8");
  if (/password|DATABASE_URL|postgresql:\/\//i.test(raw)) {
    throw new Error("Identidade da instalação contém dados sensíveis e foi recusada.");
  }
  const data = JSON.parse(raw);
  if (!installIdValido(data?.installId) || !data?.database) {
    throw new Error("Identidade da instalação incompleta.");
  }
  return data;
}

/**
 * Política única de start desktop e READY-GATE.
 * Legado só é aceito quando READY, arquivo local e comentário do banco
 * não apresentam nenhum sinal de identidade nova.
 */
export function avaliarPoliticaIdentidade({ marker, runtimeDir, comment, database }) {
  const commentId = installIdDoComentario(comment);
  const arquivoExiste = arquivoIdentidadeExiste(runtimeDir);
  let local = null;
  if (arquivoExiste) {
    try {
      local = lerIdentidadeInstalacao(runtimeDir);
    } catch (error) {
      return {
        ok: false,
        modo: "nova",
        codigo: "IDENTIDADE_INVALIDA",
        message: error instanceof Error ? error.message : "Identidade da instalação ilegível.",
      };
    }
  }

  if (marker?.installId && !installIdValido(marker.installId)) {
    return {
      ok: false,
      modo: "nova",
      codigo: "IDENTIDADE_INVALIDA",
      message: "READY contém installId inválido.",
    };
  }
  if (marker?.identityFormat && marker.identityFormat !== IDENTITY_FORMAT) {
    return {
      ok: false,
      modo: "nova",
      codigo: "IDENTIDADE_INVALIDA",
      message: "READY contém formato de identidade desconhecido.",
    };
  }

  const readyId = installIdValido(marker?.installId) ? marker.installId : null;
  const formatoNovo = marker?.identityFormat === IDENTITY_FORMAT;
  const sinaisNova = Boolean(readyId || formatoNovo || arquivoExiste || commentId);

  if (!sinaisNova) {
    return {
      ok: true,
      modo: "legado",
      message: "Instalação legada explicitamente validada: READY, identidade local e comentário do banco sem installId.",
    };
  }

  if (!readyId) {
    return {
      ok: false,
      modo: "nova",
      codigo: "IDENTIDADE_INVALIDA",
      message: "Instalação nova sem installId no READY. A remoção desse campo não rebaixa a instalação para legado.",
    };
  }
  if (!arquivoExiste || !local) {
    return {
      ok: false,
      modo: "nova",
      codigo: "IDENTIDADE_INVALIDA",
      message: "Instalação nova sem install-identity.json válido.",
    };
  }
  if (!commentId) {
    return {
      ok: false,
      modo: "nova",
      codigo: "IDENTIDADE_INVALIDA",
      message: "Banco da instalação nova sem comentário cds-install.",
    };
  }
  if (commentId !== readyId || local.installId !== readyId) {
    return {
      ok: false,
      modo: "nova",
      codigo: "IDENTIDADE_INVALIDA",
      message: "Identidade local, READY e comentário do banco divergem.",
    };
  }
  const databaseEsperado = marker?.database || database;
  if (local.database !== databaseEsperado) {
    return {
      ok: false,
      modo: "nova",
      codigo: "IDENTIDADE_INVALIDA",
      message: "Identidade local aponta para outro banco.",
    };
  }
  return { ok: true, modo: "nova", installId: readyId };
}

export function gravarIdentidadeInstalacao(runtimeDir, identidade) {
  if (!installIdValido(identidade?.installId) || !identidade?.database) {
    throw new Error("Identidade da instalação incompleta.");
  }
  const body = `${JSON.stringify({
    identityFormat: IDENTITY_FORMAT,
    installId: identidade.installId,
    database: identidade.database,
    host: identidade.host || null,
    port: identidade.port || null,
    createdAt: identidade.createdAt || new Date().toISOString(),
  }, null, 2)}\n`;
  if (/password|DATABASE_URL|postgresql:\/\//i.test(body)) {
    throw new Error("Recusa de gravar identidade com credenciais.");
  }
  mkdirSync(runtimeDir, { recursive: true });
  const target = caminhoIdentidadeInstalacao(runtimeDir);
  const tmp = `${target}.tmp`;
  writeFileSync(tmp, body, "utf8");
  renameSync(tmp, target);
  return target;
}

export function mensagemRecusaBanco(motivo) {
  return `${motivo} Escolha um nome de banco exclusivo para esta instalação. O instalador não reutiliza banco apenas pelo nome e não apaga dados existentes.`;
}
