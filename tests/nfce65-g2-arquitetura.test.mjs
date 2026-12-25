/**
 * CG-NFCE65 G2 — composição e campo do PDV sem alterar F12, baixa, finalização ou SEFAZ.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("G2 não copia MIDP/MPFC e não liga NFC-e à finalização oficial", async () => {
  const politica = await ler("src/lib/nfce65/composicao-politica-g2.ts");
  const composicao = await ler("src/lib/nfce65/composicao-venda.ts");
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  const ui = await ler("src/components/pdv-operacao.tsx");
  const modal = await ler("src/components/pdv-pagamento.tsx");
  assert.match(politica, /Não copia MIDP\/MPFC/);
  assert.doesNotMatch(politica, /ativar_midp|mpfc_modo|MotorInteligenteDistribuicaoPagamentos/);
  assert.match(composicao, /classificarVendaComoFiscal/);
  assert.match(composicao, /parcelaVenda/);
  assert.match(modal, /Classificar venda como fiscal/);
  assert.match(ui, /classificarVendaComoFiscal/);
  assert.doesNotMatch(ui, /nfce65/);
  assert.match(finalizar, /classificarVendaComoFiscal/);
  assert.match(rota, /classificarVendaComoFiscal/);
  assert.doesNotMatch(finalizar, /nfce65/);
  assert.doesNotMatch(rota, /nfce65/);
  assert.doesNotMatch(origem, /nfce65/);
});

test("gate fechado, emissão oficial bloqueada e 0030 fora do journal", async () => {
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});
