import { readFileSync } from "fs";
import { resolve } from "path";

const auth = readFileSync(resolve("src/lib/auth.ts"), "utf8");
const need = [
  "pdv: [\"visualizar\", \"vender\", \"desconto\", \"cancelar\"]",
  "caixa: [\"abrir\", \"fechar\", \"movimentar\", \"autorizar_divergencia\"]",
  "pdv.visualizar",
  "pdv.vender",
  "caixa.movimentar",
];
const missing = need.filter((s) => !auth.includes(s));
console.log(JSON.stringify({ ok: missing.length === 0, missing }));
if (missing.length) process.exit(1);
