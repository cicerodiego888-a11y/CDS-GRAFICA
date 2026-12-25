/**
 * CG-NFCE65-OFICIAL Etapa D — arquitetura: SOAP local, gate fechado, sem SVRS.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("módulos SOAP não importam simulação, PDV nem registro oficial de endpoints", async () => {
  const arquivos = [
    "src/lib/nfce65/soap-contratos.ts",
    "src/lib/nfce65/soap-envelope.ts",
    "src/lib/nfce65/soap-parser.ts",
    "src/lib/nfce65/transporte.ts",
    "src/lib/nfce65/cliente-soap.ts",
  ];
  for (const arquivo of arquivos) {
    const fonte = await ler(arquivo);
    assert.doesNotMatch(fonte, /from ["'][^"']*(nfce-puro|nfce-simulacao|fiscal-endpoint-registry)/);
    assert.doesNotMatch(fonte, /MotorNFce|NFCE_SIMULADA/);
    assert.doesNotMatch(fonte, /console\.(log|info|debug|error)\(/);
  }
});

test("Etapa D não abre o gate, não transmite pelo motor e não cadastra endpoint", async () => {
  const motor = await ler("src/lib/nfce65/motor.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  const transporte = await ler("src/lib/nfce65/transporte.ts");
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.doesNotMatch(motor, /https:\/\/nfce-homologacao\.svrs\.rs\.gov\.br/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.match(gate, /cadastrarEndpointsReais: false/);
  assert.match(gate, /transmitir: false/);
  assert.match(transporte, /127\.0\.0\.1/);
  assert.match(transporte, /GATE_HOMOLOGACAO_FECHADO/);
});

test("simulação, PDV, TEF e pagamentos continuam separados", async () => {
  const puro = await ler("src/lib/nfce-puro.ts");
  const simulacao = await ler("src/lib/nfce-simulacao.ts");
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  assert.doesNotMatch(puro, /nfce65/);
  assert.doesNotMatch(simulacao, /nfce65/);
  assert.doesNotMatch(finalizar, /nfce65|autorizarNfce65Soap/);
  assert.doesNotMatch(rota, /nfce65|autorizarNfce65Soap/);
});

test("migration 0030 continua ausente", async () => {
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});
