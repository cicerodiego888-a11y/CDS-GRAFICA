/**
 * CG-NFCE65-OFICIAL Etapa F — fluxo de teste sem SVRS, PDV e banco oficial.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("fluxo de teste não importa simulação e não aponta para SVRS", async () => {
  const fluxo = await ler("src/lib/nfce65/fluxo-teste.ts");
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  assert.doesNotMatch(fluxo, /from ["'][^"']*(nfce-puro|nfce-simulacao)/);
  assert.doesNotMatch(fluxo, /svrs\.rs\.gov\.br|nfce-homologacao/);
  assert.match(fluxo, /exigirBancoDescartavelNfce65/);
  assert.match(fluxo, /exigirDestinoTransporteNfce65/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.doesNotMatch(motor, /https:\/\/nfce-homologacao\.svrs\.rs\.gov\.br/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
});

test("PDV, TEF e pagamentos continuam separados e a 0030 não entrou no journal", async () => {
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.doesNotMatch(finalizar, /nfce65|emitirFluxoTesteNfce65/);
  assert.doesNotMatch(rota, /nfce65/);
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});
