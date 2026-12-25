/**
 * CG-NFCE65 G2.1 — campo no PDV, persistência sem migration e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("PDV envia a escolha, backend valida e persiste sem NFC-e", async () => {
  const ui = await ler("src/components/pdv-operacao.tsx");
  const modal = await ler("src/components/pdv-pagamento.tsx");
  const payload = await ler("src/lib/pdv-ui-finalizacao.ts");
  const dominio = await ler("src/lib/pdv-venda-finalizar.ts");
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const composicao = await ler("src/lib/nfce65/composicao-venda.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  assert.match(modal, /Classificar venda como fiscal/);
  assert.match(ui, /classificarVendaComoFiscal: pagamentoPdvTemDinheiroUi\(pagamentos\) && classificarVendaComoFiscal/);
  assert.match(payload, /classificarVendaComoFiscal/);
  assert.match(dominio, /validarClassificarVendaComoFiscalPdv/);
  assert.match(db, /classificarVendaComoFiscal: dados.classificarVendaComoFiscal === true/);
  assert.match(rota, /classificarVendaComoFiscal: body.classificarVendaComoFiscal/);
  assert.match(composicao, /lerClassificacaoFiscalPersistidaPdv/);
  assert.match(composicao, /parcelaVenda/);
  assert.doesNotMatch(ui, /nfce65/);
  assert.doesNotMatch(dominio, /nfce65/);
  assert.doesNotMatch(db, /nfce65/);
  assert.doesNotMatch(rota, /nfce65/);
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
  assert.equal(migrations.some((nome) => /g21|classificar/i.test(nome)), false);
});
