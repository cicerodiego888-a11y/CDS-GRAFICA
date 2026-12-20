import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  capturarSnapshotEmitente,
  regimeTributarioHistorico,
} from "../src/lib/pdv-snapshot-emitente.ts";

const cadastroCompleto = {
  razaoSocial: "Grafica Historica LTDA",
  nomeFantasia: "Grafica Historica",
  cnpj: "11222333000181",
  inscricaoEstadual: "123456789",
  inscricaoMunicipal: "9988",
  cep: "01001000",
  endereco: "Rua Historica",
  numero: "100",
  bairro: "Centro",
  cidade: "Sao Paulo",
  uf: "SP",
  codigoMunicipioIbge: "3550308",
  regimeTributario: "lucro_presumido",
};

test("captura os dados cadastrais do emitente sem inventar campo", () => {
  assert.deepEqual(capturarSnapshotEmitente(cadastroCompleto), {
    emitenteRazaoSocialSnapshot: "Grafica Historica LTDA",
    emitenteNomeFantasiaSnapshot: "Grafica Historica",
    emitenteCnpjSnapshot: "11222333000181",
    emitenteInscricaoEstadualSnapshot: "123456789",
    emitenteInscricaoMunicipalSnapshot: "9988",
    emitenteCepSnapshot: "01001000",
    emitenteEnderecoSnapshot: "Rua Historica",
    emitenteNumeroSnapshot: "100",
    emitenteBairroSnapshot: "Centro",
    emitenteCidadeSnapshot: "Sao Paulo",
    emitenteUfSnapshot: "SP",
    emitenteCodigoMunicipioIbgeSnapshot: "3550308",
    regimeTributarioSnapshot: "lucro_presumido",
  });
});

test("campos opcionais nulos permanecem nulos", () => {
  const snapshot = capturarSnapshotEmitente({
    ...cadastroCompleto,
    nomeFantasia: null,
    inscricaoMunicipal: null,
    cep: null,
    numero: null,
    bairro: null,
    codigoMunicipioIbge: null,
  });
  assert.equal(snapshot.emitenteNomeFantasiaSnapshot, null);
  assert.equal(snapshot.emitenteInscricaoMunicipalSnapshot, null);
  assert.equal(snapshot.emitenteCepSnapshot, null);
  assert.equal(snapshot.emitenteNumeroSnapshot, null);
  assert.equal(snapshot.emitenteBairroSnapshot, null);
  assert.equal(snapshot.emitenteCodigoMunicipioIbgeSnapshot, null);
  assert.equal(snapshot.emitenteRazaoSocialSnapshot, "Grafica Historica LTDA");
});

test("regime cadastrado e validado e preservado exatamente", () => {
  assert.equal(regimeTributarioHistorico("simples_nacional"), "simples_nacional");
  assert.equal(regimeTributarioHistorico("mei"), "mei");
  assert.equal(regimeTributarioHistorico("lucro_presumido"), "lucro_presumido");
  assert.equal(regimeTributarioHistorico("lucro_real"), "lucro_real");
});

test("regime ausente ou invalido nao recebe o default simples_nacional", () => {
  assert.equal(regimeTributarioHistorico(null), null);
  assert.equal(regimeTributarioHistorico(undefined), null);
  assert.equal(regimeTributarioHistorico(""), null);
  assert.equal(regimeTributarioHistorico("regime_inventado"), null);
  const snapshot = capturarSnapshotEmitente({ ...cadastroCompleto, regimeTributario: null });
  assert.equal(snapshot.regimeTributarioSnapshot, null);
  assert.notEqual(snapshot.regimeTributarioSnapshot, "simples_nacional");
});

test("finalizacao PDV le a empresa da venda na mesma transacao e nao usa default de regime", async () => {
  const source = await readFile(new URL("../src/lib/pdv-venda-finalizar-db.ts", import.meta.url), "utf8");
  const inicioEmpresa = source.indexOf("const [empresa] = await tx");
  const fimEmpresa = source.indexOf("const snapshotEmitente = capturarSnapshotEmitente(empresa)");
  assert.ok(inicioEmpresa >= 0 && fimEmpresa > inicioEmpresa);
  const consultaEmpresa = source.slice(inicioEmpresa, fimEmpresa);

  assert.match(consultaEmpresa, /\.from\(empresas\)/);
  assert.match(consultaEmpresa, /eq\(empresas\.id, dados\.empresaId\)/);
  assert.doesNotMatch(consultaEmpresa, /\.for\("update"\)/);
  assert.match(source, /capturarSnapshotEmitente\(empresa\)/);
  assert.match(source, /\.\.\.snapshotEmitente/);
  assert.doesNotMatch(source, /simples_nacional/);

  const consultaTerminal = source.slice(
    source.indexOf("const [terminal] = await tx"),
    source.indexOf("const [sessao] = await tx"),
  );
  const consultaSessao = source.slice(
    source.indexOf("const [sessao] = await tx"),
    source.indexOf("const f12AtivoOficial"),
  );
  const consultaSaldo = source.slice(
    source.indexOf("async function validarEstoqueGerencialTx"),
    source.indexOf("export function repositorioFinalizacaoPdvDb"),
  );
  assert.match(consultaTerminal, /\.from\(pdvTerminais\)/);
  assert.match(consultaTerminal, /\.for\("update"\)/);
  assert.match(consultaSessao, /\.from\(pdvCaixaSessoes\)/);
  assert.match(consultaSessao, /\.for\("update"\)/);
  assert.match(consultaSaldo, /\.from\(estoqueGerencialSaldos\)/);
  assert.match(consultaSaldo, /\.for\("update"\)/);
});
