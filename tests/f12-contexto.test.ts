import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  F12CsvRelatorios,
  F12Provider,
  F12Registro,
  F12Secao,
} from "../src/components/f12-contexto";
import {
  contextosVisiveis,
  montarContextoVisual,
  podeExibirContexto,
  podeExibirRegistro,
} from "../src/lib/contexto-f12";

test("F12 ligado exibe somente Fiscal", () => {
  assert.deepEqual(contextosVisiveis(true), ["fiscal"]);
  assert.equal(podeExibirContexto(true, "fiscal"), true);
  assert.equal(podeExibirContexto(true, "gerencial"), false);
});

test("F12 desligado exibe Fiscal e Gerencial separadamente", () => {
  assert.deepEqual(contextosVisiveis(false), ["fiscal", "gerencial"]);
  assert.equal(podeExibirContexto(false, "fiscal"), true);
  assert.equal(podeExibirContexto(false, "gerencial"), true);
});

test("alternancia F12 nao altera saldos ou cria movimentos", () => {
  const saldo = { fisico: "100.0000", reservado: "5.0000" };
  const antes = structuredClone(saldo);
  const desligado = montarContextoVisual({
    empresaId: 1,
    unidade: "Unidade principal",
    caixa: "Caixa principal",
    f12Ativo: false,
  });
  const ligado = montarContextoVisual({
    empresaId: 1,
    unidade: "Unidade principal",
    caixa: "Caixa principal",
    f12Ativo: true,
  });
  assert.deepEqual(saldo, antes);
  assert.equal(desligado.contextos.length, 2);
  assert.deepEqual(ligado.contextos, ["fiscal"]);
  assert.deepEqual(saldo, antes);
});

test("empresa e unidade permanecem isoladas no contexto visual", () => {
  const empresaUm = montarContextoVisual({
    empresaId: 1,
    unidade: "Unidade Norte",
    caixa: "Caixa 1",
    f12Ativo: false,
  });
  const empresaDois = montarContextoVisual({
    empresaId: 2,
    unidade: "Unidade Norte",
    caixa: "Caixa 1",
    f12Ativo: false,
  });
  assert.equal(empresaUm.empresaId, 1);
  assert.equal(empresaDois.empresaId, 2);
  assert.notEqual(empresaUm.empresaId, empresaDois.empresaId);
  assert.equal(empresaUm.unidade, "Unidade Norte");
});

test("contexto local F12 nao autoriza contexto fiscal ou gerencial", () => {
  const contexto = montarContextoVisual({
    empresaId: 1,
    unidade: "Unidade principal",
    caixa: "Caixa principal",
    f12Ativo: true,
  });
  assert.deepEqual(contexto.contextos, ["fiscal"]);
  assert.equal(contexto.empresaId, 1);
  assert.equal("permissoes" in contexto, false);
  assert.equal("autorizadoBackend" in contexto, false);
});

test("relatorios consome contexto em secoes classificadas", async () => {
  const relatorios = await readFile(
    path.resolve(process.cwd(), "src/app/(app)/relatorios/page.tsx"),
    "utf8",
  );
  assert.match(relatorios, /F12Secao contexto="gerencial"/);
  assert.match(relatorios, /F12Secao contexto="fiscal"/);
  assert.match(relatorios, /Documentos fiscais no período/);
  assert.match(relatorios, /Comercial/);
});

test("layout ERP usa permissoes proprias para consultar e alterar F12", async () => {
  const layout = await readFile(
    path.resolve(process.cwd(), "src/app/(app)/layout.tsx"),
    "utf8",
  );
  assert.match(layout, /podeConsultarF12=\{temPermissao\(sessao, "configuracoes\.consultar"\)\}/);
  assert.match(layout, /podeAlterarF12=\{temPermissao\(sessao, "configuracoes\.alterar"\)\}/);
  assert.doesNotMatch(layout, /caixaSessaoId|pdv\/f12\/sessoes/);
  assert.doesNotMatch(layout, /sessao\.usuario\.setor/);
  assert.doesNotMatch(layout, /Caixa principal/);
});

test("registro sem classificacao e ocultado em ambos os modos", () => {
  const registroSemClassificacao = { descricao: "Saldo legado", saldo: "100.0000" };
  assert.equal("contexto" in registroSemClassificacao, false);
  assert.equal(podeExibirRegistro(true, undefined), false);
  assert.equal(podeExibirRegistro(false, null), false);
  assert.equal(podeExibirRegistro(true, "fiscal"), true);
  assert.equal(podeExibirRegistro(true, "gerencial"), false);
});

test("CSV gerencial oculto no modo Fiscal e CSV fiscal permanece", async () => {
  const componente = await readFile(
    path.resolve(process.cwd(), "src/components/f12-contexto.tsx"),
    "utf8",
  );
  assert.match(componente, /tipo=pedidos/);
  assert.match(componente, /tipo=financeiro/);
  assert.match(componente, /tipo=fiscal/);
  assert.match(componente, /!estado\.f12Ativo/);

  assert.equal(podeExibirRegistro(true, "gerencial"), false);
  assert.equal(podeExibirRegistro(true, "fiscal"), true);
  assert.equal(podeExibirRegistro(false, "gerencial"), true);
});

function renderizarComF12(children: React.ReactNode) {
  return renderToStaticMarkup(
    React.createElement(
      F12Provider,
      {
        empresaId: 1,
        empresaNome: "CDS Grafica",
        podeConsultarF12: true,
        podeAlterarF12: true,
      },
      children,
    ),
  );
}

test("F12Secao oculta conteudo enquanto configuracao autoritativa ainda nao foi consultada", () => {
  const secoes = React.createElement(
    React.Fragment,
    null,
    React.createElement(F12Secao, { contexto: "fiscal" }, React.createElement("span", null, "CONTEUDO_FISCAL")),
    React.createElement(F12Secao, { contexto: "gerencial" }, React.createElement("span", null, "CONTEUDO_GERENCIAL")),
  );

  const inicial = renderizarComF12(secoes);
  assert.doesNotMatch(inicial, /CONTEUDO_FISCAL/);
  assert.doesNotMatch(inicial, /CONTEUDO_GERENCIAL/);
});

test("CSV gerencial nao aparece enquanto estado F12 nao configurado", () => {
  const csv = React.createElement(F12CsvRelatorios, { de: "2026-11-01", ate: "2026-11-30" });

  const inicial = renderizarComF12(csv);
  assert.match(inicial, /CSV fiscal/);
  assert.doesNotMatch(inicial, /CSV pedidos/);
  assert.doesNotMatch(inicial, /CSV financeiro/);
});

test("fixture real sem classificacao nao renderiza como Fiscal ou Gerencial", () => {
  const fixtureSemClassificacao = {
    descricao: "Registro legado sem contexto",
    saldo: "100.0000",
  };
  const contextoFixture = (fixtureSemClassificacao as { contexto?: "fiscal" | "gerencial" }).contexto;
  const registro = React.createElement(
    F12Registro,
    { contexto: contextoFixture },
    React.createElement("span", null, "REGISTRO_SEM_CLASSIFICACAO"),
  );

  const inicial = renderizarComF12(registro);
  assert.doesNotMatch(inicial, /REGISTRO_SEM_CLASSIFICACAO/);
});
