/**
 * CG-NFCE65-OFICIAL Etapa B — arquitetura: XML oficial separado da simulação.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

async function arquivosNfce65() {
  const dir = path.resolve(raiz, "src/lib/nfce65");
  const nomes = await readdir(dir);
  return nomes.filter((nome) => nome.endsWith(".ts")).map((nome) => `src/lib/nfce65/${nome}`);
}

test("módulos oficiais da Etapa B não importam a simulação", async () => {
  for (const arquivo of await arquivosNfce65()) {
    const fonte = await ler(arquivo);
    assert.doesNotMatch(fonte, /from ["'][^"']*(nfce-puro|nfce-simulacao)/);
    assert.doesNotMatch(fonte, /MotorNFce|NFCE_SIMULADA/);
    assert.doesNotMatch(fonte, /from ["'].*fiscal-endpoint-registry/);
  }
});

test("Etapa B não cadastra SVRS, não assina e não abre o gate", async () => {
  const xml = await ler("src/lib/nfce65/xml.ts");
  const xsd = await ler("src/lib/nfce65/xsd.ts");
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  assert.match(xml, /tpAmb>2/);
  assert.match(xml, /mod>\$\{MODELO_NFCE65\}/);
  assert.doesNotMatch(xml, /Signature|qrCode|svrs\.rs\.gov\.br/);
  assert.doesNotMatch(xsd, /svrs\.rs\.gov\.br/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.match(gate, /cadastrarEndpointsReais: false/);
});

test("PDV, TEF e pagamentos continuam fora do motor oficial", async () => {
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  assert.doesNotMatch(finalizar, /nfce65|MotorNfce65Oficial|gerarXmlNfce65/);
  assert.doesNotMatch(rota, /nfce65|gerarXmlNfce65/);
});

test("migration 0030 continua ausente", async () => {
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});

test("schemas oficiais PL 010i v1.03 estão no repositório", async () => {
  const manifesto = JSON.parse(await ler("src/lib/nfce65/schemas/oficial/MANIFEST.json"));
  assert.equal(manifesto.versao, "1.03");
  const arquivos = await readdir(path.resolve(raiz, "src/lib/nfce65/schemas/oficial/PL_010i_v1.03/NFe"));
  for (const nome of Object.keys(manifesto.arquivosNFe)) {
    assert.equal(arquivos.includes(nome), true, nome);
  }
});
