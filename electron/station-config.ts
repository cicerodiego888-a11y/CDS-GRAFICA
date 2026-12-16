/**
 * Resolução da URL do Next.js central para estações.
 * Ordem: CDS_ELECTRON_URL → cds-station.json (ao lado do .exe, só empacotado) → userData → default (somente não empacotado).
 * Em produção (packaged) a configuração é obrigatória — sem fallback para loopback.
 * Nunca lê credenciais de banco nem chaves fiscais.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_SERVER_ORIGIN, parseServerOrigin } from "./url";

export type StationUrlSource = "env" | "exe-config" | "user-config" | "default" | "none";

export type StationOriginOk = {
  ok: true;
  origin: string;
  source: Exclude<StationUrlSource, "none">;
};

export type StationOriginIssue = {
  ok: false;
  reason: "missing" | "invalid";
  message: string;
  source: "none";
};

export type StationOriginResolution = StationOriginOk | StationOriginIssue;

type StationConfigFile = {
  serverOrigin?: unknown;
  CDS_ELECTRON_URL?: unknown;
  url?: unknown;
};

/** Mensagens estáveis e sem dados sensíveis (sem dump do arquivo / sem senhas). */
export function sanitizeConfigErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/usuário|usuario|senha/i.test(raw)) {
    return "A URL do servidor não pode conter usuário ou senha.";
  }
  if (/http:\/\/|https:\/\//i.test(raw) && /inválida|invalida/i.test(raw)) {
    return "URL do servidor inválida. Use apenas http:// ou https:// sem credenciais.";
  }
  if (/deve usar http/i.test(raw)) {
    return "A URL do servidor deve usar http:// ou https://.";
  }
  if (/JSON/i.test(raw)) {
    return "Arquivo cds-station.json inválido (JSON malformado). Corrija o arquivo e tente novamente.";
  }
  if (/serverOrigin válido/i.test(raw)) {
    return "cds-station.json sem serverOrigin válido. Informe a URL do Next central e tente novamente.";
  }
  if (/hostname/i.test(raw)) {
    return "A URL do servidor precisa de um hostname válido.";
  }
  // Evita ecoar conteúdo bruto que possa conter segredos.
  return "Configuração da estação inválida. Verifique CDS_ELECTRON_URL ou cds-station.json e tente novamente.";
}

function readOriginFromConfigFile(filePath: string): string {
  if (!existsSync(filePath)) {
    throw new Error(`MISSING:${filePath}`);
  }
  let parsed: StationConfigFile;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8")) as StationConfigFile;
  } catch {
    throw new Error(`Arquivo de configuração inválido (JSON): ${filePath}`);
  }

  const candidate = parsed.serverOrigin ?? parsed.CDS_ELECTRON_URL ?? parsed.url;
  if (typeof candidate !== "string" || candidate.trim().length === 0) {
    throw new Error(`cds-station.json sem serverOrigin válido: ${filePath}`);
  }
  return parseServerOrigin(candidate);
}

export function stationConfigPaths(options: {
  packaged?: boolean;
  exeDir?: string;
  userDataDir?: string | null;
}): { exeConfigPath: string | null; userDataConfigPath: string | null } {
  const exeDir = options.exeDir ?? (options.packaged ? path.dirname(process.execPath) : null);
  return {
    exeConfigPath: exeDir ? path.join(exeDir, "cds-station.json") : null,
    userDataConfigPath: options.userDataDir
      ? path.join(options.userDataDir, "cds-station.json")
      : null,
  };
}

/**
 * Resolve a origem HTTP(S) do Next central sem tocar em segredos de servidor.
 * Em packaged=true, ausência de configuração retorna ok:false (sem default loopback).
 */
export function resolveStationServerOrigin(options?: {
  env?: NodeJS.ProcessEnv;
  packaged?: boolean;
  exeDir?: string;
  userDataDir?: string | null;
  fallback?: string;
}): StationOriginResolution {
  const env = options?.env ?? process.env;
  const packaged = options?.packaged === true;
  const paths = stationConfigPaths({
    packaged,
    exeDir: options?.exeDir,
    userDataDir: options?.userDataDir ?? null,
  });

  try {
    const fromEnv = env.CDS_ELECTRON_URL?.trim();
    if (fromEnv) {
      return { ok: true, origin: parseServerOrigin(fromEnv), source: "env" };
    }

    if (packaged && paths.exeConfigPath && existsSync(paths.exeConfigPath)) {
      return {
        ok: true,
        origin: readOriginFromConfigFile(paths.exeConfigPath),
        source: "exe-config",
      };
    }

    if (paths.userDataConfigPath && existsSync(paths.userDataConfigPath)) {
      return {
        ok: true,
        origin: readOriginFromConfigFile(paths.userDataConfigPath),
        source: "user-config",
      };
    }

    if (!packaged) {
      return {
        ok: true,
        origin: parseServerOrigin(undefined, options?.fallback ?? DEFAULT_SERVER_ORIGIN),
        source: "default",
      };
    }

    return {
      ok: false,
      reason: "missing",
      source: "none",
      message:
        "Estação sem configuração. Defina CDS_ELECTRON_URL ou crie cds-station.json "
        + "ao lado do executável ou em AppData, com a URL do Next.js central.",
    };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (text.startsWith("MISSING:")) {
      return {
        ok: false,
        reason: "missing",
        source: "none",
        message:
          "Estação sem configuração. Defina CDS_ELECTRON_URL ou crie cds-station.json "
          + "ao lado do executável ou em AppData, com a URL do Next.js central.",
      };
    }
    return {
      ok: false,
      reason: "invalid",
      source: "none",
      message: sanitizeConfigErrorMessage(error),
    };
  }
}
