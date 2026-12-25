import { readFileSync, writeFileSync } from "node:fs";

const antes = JSON.parse(readFileSync("docs/auditoria/pdv-g242/antes.json", "utf8"));
const registros = JSON.parse(readFileSync("docs/auditoria/pdv-g242/registros.json", "utf8"));
const atuais = registros.historico.map((row) => ({
  id: row.id,
  numero: row.numero,
  cliente_id: row.cliente_id,
  cliente_nome_snapshot: row.cliente_nome_snapshot,
}));
const iguais = JSON.stringify(antes.historico) === JSON.stringify(atuais);
const out = {
  historicoPreservado: iguais,
  vendasHistoricas: atuais.length,
};
writeFileSync("docs/auditoria/pdv-g242/historico-final.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
if (!iguais) process.exit(1);
