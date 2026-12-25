/**
 * CG-NFCE65-OFICIAL Etapa G — composição fiscal sem alterar PDV, F12 ou SEFAZ.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("composição lê snapshot da venda e não altera F12, baixa ou finalização", async () => {
  const composicao = await ler("src/lib/nfce65/composicao-venda.ts");
  const fluxo = await ler("src/lib/nfce65/fluxo-teste.ts");
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  assert.match(composicao, /parcelaVenda/);
  assert.match(composicao, /f12_ativo_snapshot/);
  assert.match(composicao, /exigirBancoDescartavelNfce65/);
  assert.match(composicao, /validarPreEmissaoNfce65/);
  assert.doesNotMatch(composicao, /from ["'][^"']*(nfce-puro|nfce-simulacao|pdv-venda-finalizar-db)/);
  assert.doesNotMatch(composicao, /svrs\.rs\.gov\.br|nfce-homologacao/);
  assert.match(fluxo, /emitirFluxoTesteDaVendaNfce65/);
  assert.doesNotMatch(finalizar, /nfce65|emitirFluxoTesteDaVendaNfce65|comporPedidoXmlDaVendaNfce65/);
  assert.doesNotMatch(rota, /nfce65/);
  assert.doesNotMatch(origem, /nfce65/);
});

test("PDV continua separado, gate fechado e 0030 fora do journal", async () => {
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  const contratos = await ler("src/lib/nfce65/contratos.ts");
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.match(contratos, /ETAPA_NFCE65_ATUAL = "G"/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});
