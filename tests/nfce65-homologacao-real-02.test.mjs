/**
 * CG-NFCE-HOMOLOGACAO-REAL-02 — CRT explícito, mapa não aprovado, endpoints propostos.
 * Sem transmissão, sem migration oficial e sem gravar no banco oficial.
 */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  CATALOGO_SVRS_NFCE65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  crtExplicitoNfce65,
  emitirNfce65Oficial,
  mapaPagamentosEstaAprovadoNfce65,
  mapaPagamentosNaoAprovadoNfce65,
  propostaConfiguracaoHomologacaoNfce65,
  rotuloCrtNfce65,
} from "../src/lib/nfce65/index.ts";
import { pedidoXmlFixture } from "./fixtures/nfce65-etapa-b.mjs";

const raiz = process.cwd();
const ler = (relativo) => readFile(path.resolve(raiz, relativo), "utf8");

test("CRT persistido continua explícito; ausência resolve no motor", () => {
  assert.equal(crtExplicitoNfce65(null), null);
  assert.equal(crtExplicitoNfce65("simples_nacional"), null);
  assert.equal(crtExplicitoNfce65("1"), "1");
  assert.equal(rotuloCrtNfce65(null), "Não determinado");
});

test("mapa fiscal do PDV permanece não aprovado e sem códigos inventados", () => {
  const mapa = mapaPagamentosNaoAprovadoNfce65();
  assert.equal(mapa.aprovado, false);
  assert.deepEqual(mapa.codigos, {});
  assert.equal(mapaPagamentosEstaAprovadoNfce65(mapa), false);
});

test("proposta de homologação SVRS permanece distinta de simulação e produção", () => {
  const proposta = propostaConfiguracaoHomologacaoNfce65({
    uf: "CE",
    cnpjInstalacao: "00000000000000",
  });
  assert.equal(proposta.ambiente, "homologacao");
  assert.equal(proposta.modeloDocumento, "65");
  assert.equal(proposta.urls.autorizacao, CATALOGO_SVRS_NFCE65.homologacao.autorizacao);
  assert.equal(proposta.parametros.transmissaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.throws(() => emitirNfce65Oficial(pedidoXmlFixture()));
});

test("migration 0032 oficial está no diretório e endpoints ficam só como proposta", async () => {
  const migrations = await readdir(path.resolve(raiz, "src/db/migrations"));
  assert.equal(migrations.includes("0032_cg_nfce65_oficial.sql"), true);
  assert.equal(migrations.includes("0033_cg_nfce_cliente_id_anulavel.sql"), true);
  const proposta = await ler("docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.proposta.sql");
  const endpoints = await ler("docs/auditoria/nfce65-homologacao-real-02/endpoints-homologacao.proposta.sql");
  const composicao = await ler("src/lib/nfce65/composicao-venda.ts");
  assert.match(proposta, /nfce_numeracao/);
  assert.match(proposta, /reconciliacao_aberta/);
  assert.match(proposta, /idempotencia_chave/);
  assert.match(endpoints, /Não aplicar no banco oficial/);
  assert.match(composicao, /crtPersistidoDaEmpresa/);
  assert.doesNotMatch(composicao, /crtDe\(/);
});
