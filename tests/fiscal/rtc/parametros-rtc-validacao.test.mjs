import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { RepositorioParametrosRtcMemoria } from "../../../src/lib/fiscal/rtc/parametros-rtc-repositorio-memoria.ts";
import { ServicoParametrosRtc } from "../../../src/lib/fiscal/rtc/parametros-rtc-servico.ts";
import { ErroParametroRtc } from "../../../src/lib/fiscal/rtc/validar-parametros-rtc.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const MOMENTO = "2026-12-19T12:00:00.000Z";

function servicoNovo() {
  const repo = new RepositorioParametrosRtcMemoria();
  return { repo, servico: new ServicoParametrosRtc(repo) };
}

function rascunhoBase(sobrescrever = {}) {
  return {
    empresaId: 1,
    codigoVersao: "RTC-TESTE-01",
    vigenciaInicio: "2026-01-01",
    vigenciaFim: null,
    aliquotaIbsUf: null,
    aliquotaIbsMun: null,
    aliquotaCbs: null,
    reducaoBasePercentual: null,
    fonteInformacao: null,
    informadoPor: 10,
    ...sobrescrever,
  };
}

async function rascunhoCompleto(servico, sobrescrever = {}) {
  return servico.gravarRascunho(
    rascunhoBase({
      aliquotaIbsUf: "1.1111",
      aliquotaIbsMun: "2.2222",
      aliquotaCbs: "3.3333",
      fonteInformacao: "Fonte fictícia de teste",
      ...sobrescrever,
    }),
  );
}

async function esperarCodigo(promessa, codigo) {
  await assert.rejects(promessa, (erro) => erro instanceof ErroParametroRtc && erro.codigo === codigo);
}

describe("CG-RTC-03D validação dos parâmetros IBS/CBS", () => {
  it("grava rascunho incompleto com percentuais nulos", async () => {
    const { servico } = servicoNovo();
    const salvo = await servico.gravarRascunho(rascunhoBase({ aliquotaCbs: "1.2345" }));
    assert.equal(salvo.status, "rascunho");
    assert.equal(salvo.aliquotaIbsUf, null);
    assert.equal(salvo.aliquotaIbsMun, null);
    assert.equal(salvo.aliquotaCbs, "1.2345");
    assert.equal(salvo.reducaoBasePercentual, null);
  });

  it("distingue nulo de zero explícito", async () => {
    const { servico } = servicoNovo();
    const nulo = await servico.gravarRascunho(rascunhoBase({ codigoVersao: "RTC-NULO" }));
    const zero = await servico.gravarRascunho(
      rascunhoBase({ codigoVersao: "RTC-ZERO", aliquotaIbsMun: "0", reducaoBasePercentual: "0" }),
    );
    assert.equal(nulo.aliquotaIbsMun, null);
    assert.equal(nulo.reducaoBasePercentual, null);
    assert.equal(zero.aliquotaIbsMun, "0");
    assert.equal(zero.reducaoBasePercentual, "0");
  });

  it("recusa percentual negativo e superior a 100", async () => {
    const { servico } = servicoNovo();
    await esperarCodigo(servico.gravarRascunho(rascunhoBase({ aliquotaCbs: "-0.0001" })), "PERCENTUAL_INVALIDO");
    await esperarCodigo(servico.gravarRascunho(rascunhoBase({ aliquotaCbs: "100.0001" })), "PERCENTUAL_INTERVALO");
  });

  it("recusa mais de quatro casas sem arredondar nem truncar", async () => {
    const { servico } = servicoNovo();
    await esperarCodigo(servico.gravarRascunho(rascunhoBase({ aliquotaIbsUf: "1.23456" })), "PERCENTUAL_CASAS");
    await esperarCodigo(servico.gravarRascunho(rascunhoBase({ aliquotaIbsUf: "1,23456" })), "PERCENTUAL_CASAS");
  });

  it("recusa ativação sem as três alíquotas", async () => {
    const { servico } = servicoNovo();
    const rascunho = await servico.gravarRascunho(
      rascunhoBase({ aliquotaCbs: "1.0000", fonteInformacao: "Fonte fictícia de teste" }),
    );
    await esperarCodigo(
      servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO }),
      "ATIVACAO_INCOMPLETA",
    );
  });

  it("recusa ativação com data final preenchida", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico, { vigenciaFim: "2026-12-31" });
    await esperarCodigo(
      servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO }),
      "ATIVACAO_VIGENCIA_FIM",
    );
  });

  it("ativa versão completa com vigência aberta", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico);
    const ativa = await servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO });
    assert.equal(ativa.status, "ativo");
    assert.equal(ativa.vigenciaFim, null);
    assert.equal(ativa.aliquotaIbsUf, "1.1111");
  });

  it("encerra versão ativa sem alterar alíquotas", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico);
    const ativa = await servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO });
    const encerrada = await servico.encerrar({
      empresaId: 1,
      id: ativa.id,
      vigenciaFim: "2026-12-31",
      encerradoPor: 10,
      encerradoEm: MOMENTO,
    });
    assert.equal(encerrada.status, "encerrado");
    assert.equal(encerrada.vigenciaFim, "2026-12-31");
    assert.equal(encerrada.aliquotaIbsUf, "1.1111");
    assert.equal(encerrada.aliquotaCbs, "3.3333");
  });

  it("recusa encerramento com data anterior ao início", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico);
    const ativa = await servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO });
    await esperarCodigo(
      servico.encerrar({
        empresaId: 1,
        id: ativa.id,
        vigenciaFim: "2025-12-31",
        encerradoPor: 10,
        encerradoEm: MOMENTO,
      }),
      "VIGENCIA_INVALIDA",
    );
  });

  it("recusa alteração de versão ativa e de versão encerrada", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico);
    const ativa = await servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO });
    await esperarCodigo(
      servico.editarRascunho(ativa.id, rascunhoBase({ aliquotaIbsUf: "9.9999" })),
      "IMUTAVEL",
    );
    await servico.encerrar({
      empresaId: 1,
      id: ativa.id,
      vigenciaFim: "2026-06-30",
      encerradoPor: 10,
      encerradoEm: MOMENTO,
    });
    await esperarCodigo(
      servico.editarRascunho(ativa.id, rascunhoBase({ aliquotaIbsUf: "8.8888" })),
      "IMUTAVEL",
    );
  });

  it("recusa reabertura de versão encerrada", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico);
    const ativa = await servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO });
    await servico.encerrar({
      empresaId: 1,
      id: ativa.id,
      vigenciaFim: "2026-12-31",
      encerradoPor: 10,
      encerradoEm: MOMENTO,
    });
    await esperarCodigo(
      servico.ativar({ empresaId: 1, id: ativa.id, ativadoPor: 10, ativadoEm: MOMENTO }),
      "REABERTURA_RECUSADA",
    );
  });

  it("recusa sobreposição na mesma empresa e aceita a mesma vigência em outra empresa", async () => {
    const { servico } = servicoNovo();
    const primeira = await rascunhoCompleto(servico, { codigoVersao: "RTC-EMP1-A" });
    await servico.ativar({ empresaId: 1, id: primeira.id, ativadoPor: 10, ativadoEm: MOMENTO });
    const segunda = await rascunhoCompleto(servico, { codigoVersao: "RTC-EMP1-B" });
    await esperarCodigo(
      servico.ativar({ empresaId: 1, id: segunda.id, ativadoPor: 10, ativadoEm: MOMENTO }),
      "SOBREPOSICAO",
    );

    const outra = await rascunhoCompleto(servico, { empresaId: 2, codigoVersao: "RTC-EMP2-A", informadoPor: 20 });
    const ativaOutra = await servico.ativar({
      empresaId: 2,
      id: outra.id,
      ativadoPor: 20,
      ativadoEm: MOMENTO,
    });
    assert.equal(ativaOutra.empresaId, 2);
    const resolvidaOutra = await servico.resolverOperacaoNova(2, "2026-06-15");
    const resolvidaPrimeira = await servico.resolverOperacaoNova(1, "2026-06-15");
    assert.equal(resolvidaOutra.id, ativaOutra.id);
    assert.equal(resolvidaOutra.empresaId, 2);
    assert.equal(resolvidaPrimeira.empresaId, 1);
    assert.notEqual(resolvidaPrimeira.id, resolvidaOutra.id);
  });

  it("recusa ausência e ambiguidade sem escolher por maior id", async () => {
    const { repo, servico } = servicoNovo();
    await esperarCodigo(servico.resolverOperacaoNova(1, "2026-06-15"), "AUSENTE");

    await repo.emTransacao(1, async (tx) => {
      await tx.inserir({
        empresaId: 1,
        codigoVersao: "RTC-AMB-1",
        vigenciaInicio: "2026-01-01",
        vigenciaFim: null,
        aliquotaIbsUf: "1.0000",
        aliquotaIbsMun: "1.0000",
        aliquotaCbs: "1.0000",
        reducaoBasePercentual: null,
        fonteInformacao: "Fonte fictícia de teste",
        informadoPor: 10,
        substituiId: null,
        status: "ativo",
        ativadoPor: 10,
        ativadoEm: MOMENTO,
        encerradoPor: null,
        encerradoEm: null,
      });
      await tx.inserir({
        empresaId: 1,
        codigoVersao: "RTC-AMB-2",
        vigenciaInicio: "2026-01-01",
        vigenciaFim: null,
        aliquotaIbsUf: "2.0000",
        aliquotaIbsMun: "2.0000",
        aliquotaCbs: "2.0000",
        reducaoBasePercentual: null,
        fonteInformacao: "Fonte fictícia de teste",
        informadoPor: 10,
        substituiId: null,
        status: "ativo",
        ativadoPor: 10,
        ativadoEm: MOMENTO,
        encerradoPor: null,
        encerradoEm: null,
      });
    });

    await esperarCodigo(servico.resolverOperacaoNova(1, "2026-06-15"), "AMBIGUO");
  });

  it("consulta histórica lê versão encerrada dentro da vigência", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico);
    const ativa = await servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO });
    await servico.encerrar({
      empresaId: 1,
      id: ativa.id,
      vigenciaFim: "2026-12-31",
      encerradoPor: 10,
      encerradoEm: MOMENTO,
    });
    const historica = await servico.consultarHistorico(1, "2026-06-15");
    assert.equal(historica.status, "encerrado");
    assert.equal(historica.codigoVersao, "RTC-TESTE-01");
    await esperarCodigo(servico.resolverOperacaoNova(1, "2026-06-15"), "AUSENTE");
  });

  it("recusa data civil ausente ou ambígua e não usa parâmetro de outra empresa", async () => {
    const { servico } = servicoNovo();
    const rascunho = await rascunhoCompleto(servico);
    await servico.ativar({ empresaId: 1, id: rascunho.id, ativadoPor: 10, ativadoEm: MOMENTO });
    await esperarCodigo(servico.resolverOperacaoNova(1, null), "DATA_AUSENTE");
    await esperarCodigo(servico.resolverOperacaoNova(1, "2026-06-15T00:00:00"), "DATA_INVALIDA");
    await esperarCodigo(servico.resolverOperacaoNova(2, "2026-06-15"), "AUSENTE");
  });

  it("serializa ativações concorrentes e desfaz escrita parcial", async () => {
    const { repo, servico } = servicoNovo();
    const a = await rascunhoCompleto(servico, { codigoVersao: "RTC-CONC-A" });
    const b = await rascunhoCompleto(servico, { codigoVersao: "RTC-CONC-B" });
    const resultados = await Promise.allSettled([
      servico.ativar({ empresaId: 1, id: a.id, ativadoPor: 10, ativadoEm: MOMENTO }),
      servico.ativar({ empresaId: 1, id: b.id, ativadoPor: 10, ativadoEm: MOMENTO }),
    ]);
    const aprovadas = resultados.filter((item) => item.status === "fulfilled");
    const recusadas = resultados.filter((item) => item.status === "rejected");
    assert.equal(aprovadas.length, 1);
    assert.equal(recusadas.length, 1);
    assert.equal(recusadas[0].reason.codigo, "SOBREPOSICAO");

    const pendente = await rascunhoCompleto(servico, { codigoVersao: "RTC-ATOMICO", empresaId: 3, informadoPor: 30 });
    repo.falharNaProximaEscrita = true;
    await assert.rejects(
      servico.ativar({ empresaId: 3, id: pendente.id, ativadoPor: 30, ativadoEm: MOMENTO }),
      /Falha simulada/,
    );
    const depois = await repo.obterDaEmpresa(3, pendente.id);
    assert.equal(depois.status, "rascunho");
    assert.equal(depois.ativadoPor, null);
  });

  it("repositório PostgreSQL declara transação e FOR UPDATE, sem aplicar a migration", () => {
    const fonte = readFileSync(join(ROOT, "src/lib/fiscal/rtc/parametros-rtc-repositorio-pg.ts"), "utf8");
    assert.match(fonte, /db\.transaction/);
    assert.match(fonte, /FOR UPDATE/);
    assert.match(fonte, /empresa_id/);
    const calculo = readFileSync(join(ROOT, "src/lib/fiscal/rtc/calcular-tributos-rtc.ts"), "utf8");
    assert.doesNotMatch(calculo, /parametros-rtc-servico|parametrosTributariosRtc/);
  });
});
