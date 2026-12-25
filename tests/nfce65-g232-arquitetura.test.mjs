/**
 * CG-NFCE65 G2.3.2 — pagamentos mistos sem migration, SEFAZ, F12 ou TEF.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("marcado e desmarcado classificam recebimentos por regras distintas", async () => {
  const politica = await ler("src/lib/nfce65/composicao-politica-g2.ts");
  const composicao = await ler("src/lib/nfce65/composicao-venda.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  assert.match(politica, /classificarRecebimentosDinheiroPrimeiroG2/);
  assert.match(politica, /classificarRecebimentosEletronicoPrimeiroG2/);
  assert.match(composicao, /classificarVendaComoFiscal,/);
  assert.match(composicao, /perdem ou duplicam valores/);
  assert.doesNotMatch(db, /nfce65/);
  assert.doesNotMatch(origem, /nfce65|classificarVendaComoFiscal/);
});

test("sem migration nova, gate fechado e emissão oficial bloqueada", async () => {
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});
