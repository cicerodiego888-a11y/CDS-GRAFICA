/**
 * Validação de URL do servidor Next.js central.
 * Aceita apenas http/https. Sem credenciais embutidas. Sem fallback implícito.
 */

export const DEFAULT_SERVER_ORIGIN = "http://127.0.0.1:3000";

export function parseServerOrigin(raw: string | undefined | null, fallback = DEFAULT_SERVER_ORIGIN): string {
  const value = raw?.trim();
  const source = value && value.length > 0 ? value : fallback;
  return normalizeServerOrigin(source);
}

export function normalizeServerOrigin(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`URL do servidor inválida: ${raw}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("A URL do servidor deve usar http:// ou https://.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("A URL do servidor não pode conter usuário ou senha.");
  }
  if (!parsed.hostname) {
    throw new Error("A URL do servidor precisa de um hostname válido.");
  }

  return parsed.origin;
}

export function isLoopbackOrigin(origin: string): boolean {
  const host = new URL(origin).hostname;
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}
