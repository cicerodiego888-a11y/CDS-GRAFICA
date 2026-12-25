import { readFileSync } from "node:fs";

const texto = readFileSync(".env.local", "utf8");
const linha = texto.split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=/.test(l));
if (!linha) {
  console.log("DATABASE_URL=missing");
  process.exit(0);
}
const bruto = linha.replace(/^\s*DATABASE_URL\s*=\s*/, "").trim().replace(/^['"]|['"]$/g, "");
try {
  const url = new URL(bruto);
  console.log(`db=${url.pathname.replace(/^\//, "")} host=${url.hostname}`);
} catch {
  console.log("DATABASE_URL=unparsed");
}
