import { readFileSync, writeFileSync } from "node:fs";

const antes = JSON.parse(readFileSync("docs/auditoria/pdv-g242/antes.json", "utf8"));
const depois = JSON.parse(readFileSync(process.argv[2] || "docs/auditoria/pdv-g242/depois-reapply.json", "utf8"));
const iguais = JSON.stringify(antes.historico) === JSON.stringify(depois.historico);
const out = {
  historicoPreservado: iguais,
  vendasAntes: antes.vendas,
  vendasDepois: depois.vendas,
};
writeFileSync("docs/auditoria/pdv-g242/historico.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (!iguais) process.exit(1);
