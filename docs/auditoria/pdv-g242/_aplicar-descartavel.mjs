import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const url = readFileSync(resolve(root, "docs/auditoria/nfce65-g234/.database-url"), "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("apply recusado: destino não é o banco descartável");
}

const child = spawn(
  process.execPath,
  ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", nome],
  {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  },
);
child.on("exit", (code) => {
  process.exit(code ?? 1);
});
