/**
 * CG-INSTALACAO-05B — metadados de .env.local sem expor segredos.
 * Somente leitura.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { lerDatabaseUrlDoEnv } from "./postgres-provision.mjs";
import { describeDatabaseUrlPresence } from "../server/lib/redact.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const envPath = resolve(root, ".env.local");
const out = { exists: false, keys: [], databaseUrl: null };

if (existsSync(envPath)) {
  out.exists = true;
  const raw = readFileSync(envPath, "utf8");
  out.keys = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("=")[0].trim())
    .filter(Boolean);
  const url = lerDatabaseUrlDoEnv(raw);
  if (url) {
    out.databaseUrl = describeDatabaseUrlPresence(url);
    try {
      const u = new URL(url);
      out.databaseUrl.database = decodeURIComponent(u.pathname.replace(/^\//, ""));
      out.databaseUrl.user = decodeURIComponent(u.username);
      out.databaseUrl.host = u.hostname;
      out.databaseUrl.port = u.port || "5432";
    } catch {
      out.databaseUrl.parseError = true;
    }
  }
}

console.log(JSON.stringify(out, null, 2));
