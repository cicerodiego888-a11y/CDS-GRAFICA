/**
 * CG-NFCE65-OFICIAL Etapa E — persistência sem migration aplicada e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("proposta 0030 fica fora do journal e inclui série na PK", async () => {
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
  const proposta = await ler("docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.proposta.sql");
  const rollback = await ler("docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.rollback.proposta.sql");
  assert.match(proposta, /PRIMARY KEY \(empresa_id, ambiente, serie\)/);
  assert.match(proposta, /n_recibo/);
  assert.match(proposta, /n_prot/);
  assert.match(rollback, /Rollback 0030 recusado/);
  assert.doesNotMatch(rollback, /DROP TABLE IF EXISTS documentos_fiscais/);
});

test("persistência não importa simulação, PDV nem transmite", async () => {
  const persistencia = await ler("src/lib/nfce65/persistencia.ts");
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  assert.doesNotMatch(persistencia, /from ["'][^"']*(nfce-puro|nfce-simulacao)/);
  assert.doesNotMatch(persistencia, /svrs\.rs\.gov\.br/);
  assert.match(persistencia, /cds_Grafica/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
});

test("PDV, TEF e pagamentos continuam separados", async () => {
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  assert.doesNotMatch(finalizar, /nfce65|criarRepositorioEmissaoNfce65/);
  assert.doesNotMatch(rota, /nfce65/);
});
