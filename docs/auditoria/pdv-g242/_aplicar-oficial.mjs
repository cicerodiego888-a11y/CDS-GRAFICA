import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const env = readFileSync(resolve(root, ".env.local"), "utf8");
const linha = env.split(/\r?\n/).find((item) => item.startsWith("DATABASE_URL="));
if (!linha) throw new Error("DATABASE_URL ausente em .env.local");
const url = linha.slice("DATABASE_URL=".length).trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome !== "cds_Grafica") {
  throw new Error("apply oficial recusou banco diferente de cds_Grafica");
}

const child = spawn(
  process.execPath,
  ["scripts/db/bootstrap.mjs", "--apply", "--confirm-database", "cds_Grafica"],
  {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  },
);
child.on("exit", (code) => {
  process.exit(code ?? 1);
});
