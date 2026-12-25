/**
 * CG-NFCE65 G2.2 — classificação consistente sem migration, SEFAZ ou TEF.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("finalização alinha baixa, emitir_fiscal e composição", async () => {
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  const composicao = await ler("src/lib/nfce65/composicao-venda.ts");
  assert.match(db, /vendaDinheiroPadraoGerencialPdv/);
  assert.match(db, /livroObrigatorio: vendaGerencialDinheiro \? "gerencial"/);
  assert.match(db, /emitirFiscal: !vendaGerencialDinheiro && itensFiscais.length > 0/);
  assert.match(db, /livroPrioritario: f12AtivoOficial \? "fiscal" : "gerencial"/);
  assert.match(composicao, /parcelaVenda/);
  assert.match(composicao, /lerClassificacaoFiscalPersistidaPdv/);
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
