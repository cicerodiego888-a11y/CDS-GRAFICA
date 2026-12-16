/**
 * Redação defensiva de segredos em texto de log.
 * Não inventa cofre: apenas evita ecoar DATABASE_URL / userinfo em mensagens.
 */

const URL_WITH_USERINFO = /\b([a-z][a-z0-9+.-]*):\/\/([^/\s:@]+):([^@\s]+)@/gi;
const DATABASE_URL_ASSIGN = /\bDATABASE_URL\s*=\s*([^\s"']+|".*?"|'.*?')/gi;
const FISCAL_KEY_ASSIGN = /\bCDS_FISCAL_ENCRYPTION_KEY\s*=\s*([^\s"']+|".*?"|'.*?')/gi;
const PASSWORD_QUERY = /([?&](?:password|pwd|pass|secret|token)=)([^&\s"']+)/gi;

export function redactSecrets(input) {
  if (input == null) return input;
  if (typeof input === "object") {
    try {
      return JSON.parse(redactSecrets(JSON.stringify(input)));
    } catch {
      return "[redacted-object]";
    }
  }
  let text = String(input);
  text = text.replace(URL_WITH_USERINFO, "$1://$2:***@");
  text = text.replace(DATABASE_URL_ASSIGN, "DATABASE_URL=***");
  text = text.replace(FISCAL_KEY_ASSIGN, "CDS_FISCAL_ENCRYPTION_KEY=***");
  text = text.replace(PASSWORD_QUERY, "$1***");
  return text;
}

export function describeDatabaseUrlPresence(databaseUrl) {
  if (!databaseUrl) {
    return { configured: false, summary: "ausente" };
  }
  try {
    const parsed = new URL(databaseUrl);
    return {
      configured: true,
      summary: `presente (protocolo=${parsed.protocol.replace(":", "")}; host=${parsed.hostname || "—"}; database=${(parsed.pathname || "/").replace(/^\//, "") || "—"})`,
    };
  } catch {
    return { configured: true, summary: "presente (formato não parseável; valor omitido)" };
  }
}
