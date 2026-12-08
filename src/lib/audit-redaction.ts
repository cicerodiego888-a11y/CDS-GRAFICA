const REDACTED = "[REDACTED]";

const SECRET_TEXT_PATTERN =
  /\b(password|passwd|passphrase|senha|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|token|csc(?:id)?|private[_ -]?key|chave[_ -]?privada|certificate|certificado|pfx|p12|pem|der)\b["']?(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi;
const PEM_PATTERN =
  /-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY|CERTIFICATE|PKCS12)-----[\s\S]*?-----END (?:[A-Z0-9 ]*PRIVATE KEY|CERTIFICATE|PKCS12)-----/gi;
const JWT_PATTERN =
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g;

const NON_SECRET_CERTIFICATE_METADATA = new Set([
  "certificadoconfigurado",
  "certificadovalidade",
  "certificadovigente",
  "certificatevalidity",
  "certificatefingerprint",
  "certificateserial",
  "certificatesubject",
  "certificateissuer",
]);

function normalizarChave(chave: string) {
  return chave.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function chaveSensivel(chave: string) {
  const normalizada = normalizarChave(chave);
  if (NON_SECRET_CERTIFICATE_METADATA.has(normalizada)) return false;
  return /(?:password|passwd|passphrase|senha|secret|token|credential|csc|privatekey|chaveprivada|apikey|authorization|cookie|certificate|certificado)/.test(normalizada)
    || /^(?:certificate|certificado|pfx|p12|pem|der)$/.test(normalizada)
    || /(?:certificate|certificado).*(?:file|arquivo|content|conteudo|data|base64|pfx|p12|pem|der|bytes|blob)/.test(normalizada);
}

export function redigirTextoAuditoria(texto: string) {
  return texto
    .replace(PEM_PATTERN, REDACTED)
    .replace(SECRET_TEXT_PATTERN, `$1$2${REDACTED}`)
    .replace(JWT_PATTERN, REDACTED)
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:)[^@\s]+@/gi, `$1${REDACTED}@`);
}

export function redigirDadosAuditoria(valor: unknown): unknown {
  const vistos = new WeakSet<object>();

  function redigir(item: unknown, chave?: string): unknown {
    if (chave && chaveSensivel(chave)) return REDACTED;
    if (typeof item === "string") return redigirTextoAuditoria(item);
    if (item === null || typeof item !== "object") return item;
    if (item instanceof Date) return item.toISOString();
    if (item instanceof Uint8Array || item instanceof ArrayBuffer) return REDACTED;
    if (vistos.has(item)) return "[Circular]";

    vistos.add(item);
    const resultado = Array.isArray(item)
      ? item.map((entrada) => redigir(entrada))
      : Object.fromEntries(
          Object.entries(item).map(([nome, entrada]) => [nome, redigir(entrada, nome)]),
        );
    vistos.delete(item);
    return resultado;
  }

  return redigir(valor);
}
