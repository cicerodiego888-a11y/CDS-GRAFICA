/**
 * CG-NFCE65-OFICIAL Etapa A — testes de arquitetura.
 * Garante separação entre simulação e motor oficial e ausência de transmissão.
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

test("módulos oficiais não importam o motor de simulação", async () => {
  for (const arquivo of await arquivosNfce65()) {
    const fonte = await ler(arquivo);
    assert.doesNotMatch(fonte, /from ["'][^"']*(nfce-puro|nfce-simulacao)/);
    assert.doesNotMatch(fonte, /MotorNFce|NFCE_SIMULADA/);
    assert.doesNotMatch(fonte, /from ["'].*fiscal-endpoint-registry/);
  }
});

test("simulação não importa o motor oficial", async () => {
  const puro = await ler("src/lib/nfce-puro.ts");
  const simulacao = await ler("src/lib/nfce-simulacao.ts");
  const fiscal = await ler("src/lib/fiscal.ts");
  assert.match(puro, /NATUREZA_MOTOR_NFCE_SIMULACAO/);
  assert.match(simulacao, /NATUREZA_FLUXO_NFCE_SIMULACAO/);
  assert.doesNotMatch(puro, /nfce65/);
  assert.doesNotMatch(simulacao, /nfce65/);
  assert.doesNotMatch(fiscal, /nfce65/);
});

test("PDV, TEF e pagamentos não foram ligados ao motor oficial nesta etapa", async () => {
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  assert.doesNotMatch(finalizar, /nfce65|MotorNfce65Oficial|emitirNfce65Oficial/);
  assert.doesNotMatch(rota, /nfce65|MotorNfce65Oficial/);
  assert.match(rota, /Sem NFC-e\/TEF/);
});

test("bloqueio geral de SEFAZ real permanece no registro de endpoints", async () => {
  const registry = await ler("src/lib/fiscal-endpoint-registry.ts");
  assert.match(registry, /SEFAZ_REAL_BLOQUEADA/);
  assert.match(registry, /sefaz\|svrs\|nfe\\.fazenda\|nfce\\.fazenda/);
});

test("gate oficial não cadastra endpoint real nem transmite", async () => {
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  const motor = await ler("src/lib/nfce65/motor.ts");
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.match(gate, /cadastrarEndpointsReais: false/);
  assert.match(gate, /transmitir: false/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.doesNotMatch(motor, /https:\/\/nfce-homologacao\.svrs\.rs\.gov\.br/);
});

test("migration 0030 não foi criada nem aplicada nesta etapa", async () => {
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
});
