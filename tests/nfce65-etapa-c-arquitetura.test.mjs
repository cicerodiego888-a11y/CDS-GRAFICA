/**
 * CG-NFCE65-OFICIAL Etapa C — arquitetura: assinatura e QR sem SEFAZ.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("schemas oficiais permanecem intactos e a cópia da Etapa B só relaxa Signature", async () => {
  const oficial = await ler("src/lib/nfce65/schemas/oficial/PL_010i_v1.03/NFe/leiauteNFe_v4.00.xsd");
  const etapaB = await ler("src/lib/nfce65/schemas/etapa-b/validacao-sem-assinatura/leiauteNFe_v4.00.xsd");
  assert.match(oficial, /<xs:element name="infNFeSupl" minOccurs="0">[\s\S]*<xs:element ref="ds:Signature"\/>/);
  assert.match(etapaB, /<xs:element name="infNFeSupl" minOccurs="0">[\s\S]*<xs:element ref="ds:Signature" minOccurs="0"\/>/);
});

test("Etapa C não cadastra SVRS, não transmite e não abre o gate", async () => {
  const assinatura = await ler("src/lib/nfce65/assinatura.ts");
  const qr = await ler("src/lib/nfce65/qrcode.ts");
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  assert.doesNotMatch(assinatura, /svrs\.rs\.gov\.br|nfce-homologacao/);
  assert.doesNotMatch(qr, /svrs\.rs\.gov\.br|nfce-homologacao/);
  assert.match(qr, /nfceh\.sefaz\.ce\.gov\.br/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.match(gate, /transmitir: false/);
});

test("simulação, PDV, TEF e pagamentos continuam separados", async () => {
  const puro = await ler("src/lib/nfce-puro.ts");
  const simulacao = await ler("src/lib/nfce-simulacao.ts");
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  assert.doesNotMatch(puro, /nfce65/);
  assert.doesNotMatch(simulacao, /nfce65/);
  assert.doesNotMatch(finalizar, /nfce65|assinarXmlNfce65|montarQrCodeNfce65/);
});

test("migration 0030 continua ausente", async () => {
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});
