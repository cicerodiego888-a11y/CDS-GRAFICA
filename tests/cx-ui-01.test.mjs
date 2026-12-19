import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  calcularTotalContadoCentavos,
  contagemVazia,
  diferencaConferenciaCentavos,
  dinheiroEsperadoCentavos,
  formatarValorCaixa,
  situacaoConferencia,
} from "../src/lib/caixa-fechamento-ui.ts";

test("contagem por cédulas e moedas calcula o total em centavos", () => {
  const contagem = contagemVazia();
  contagem["200"] = "1";
  contagem["50"] = "2";
  contagem["010"] = "3";
  contagem["005"] = "4";
  assert.equal(calcularTotalContadoCentavos(contagem), 20000 + 10000 + 30 + 20);
});

test("quantidade inválida não inventa total contado", () => {
  const contagem = contagemVazia();
  contagem["10"] = "1,5";
  assert.equal(calcularTotalContadoCentavos(contagem), null);
});

test("valor ausente aparece como Não disponível", () => {
  assert.equal(formatarValorCaixa(null), "Não disponível");
  assert.equal(formatarValorCaixa(undefined), "Não disponível");
});

test("total esperado e diferença só existem com dados reais completos", () => {
  assert.equal(
    dinheiroEsperadoCentavos({
      saldoInicial: 50,
      totalDinheiro: 20,
      suprimentos: 10,
      sangrias: 5,
    }),
    7500,
  );
  assert.equal(
    dinheiroEsperadoCentavos({
      saldoInicial: 50,
      totalDinheiro: null,
      suprimentos: 0,
      sangrias: 0,
    }),
    null,
  );
  assert.equal(diferencaConferenciaCentavos(7500, 7500), 0);
  assert.equal(diferencaConferenciaCentavos(7400, 7500), -100);
  assert.equal(diferencaConferenciaCentavos(7500, null), null);
});

test("conferência não fecha o caixa só porque a contagem foi informada", () => {
  assert.equal(
    situacaoConferencia({ conferido: false, sessaoStatus: "aberta", diferencaCentavos: 0 }),
    "pendente de conferência",
  );
  assert.equal(
    situacaoConferencia({ conferido: true, sessaoStatus: "aberta", diferencaCentavos: 0 }),
    "caixa conferido",
  );
  assert.equal(
    situacaoConferencia({ conferido: true, sessaoStatus: "aberta", diferencaCentavos: -100 }),
    "pendente de conferência",
  );
});

test("tela de fechamento não fecha caixa e PDV só ganhou o acesso", async () => {
  const ui = await readFile(new URL("../src/components/caixa-fechamento.tsx", import.meta.url), "utf8");
  const pagina = await readFile(new URL("../src/app/(pdv)/pdv/fechamento/page.tsx", import.meta.url), "utf8");
  const pdv = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const db = await readFile(new URL("../src/lib/caixa-fechamento-ui-db.ts", import.meta.url), "utf8");
  assert.match(ui, /Fechar Caixa/);
  assert.match(ui, /disabled/);
  assert.match(ui, /Voltar ao PDV/);
  assert.match(ui, /Limpar contagem/);
  assert.match(ui, /Conferir valores/);
  assert.doesNotMatch(ui, /\/api\/pdv\/caixa\/sessoes/);
  assert.match(pagina, /carregarResumoFechamentoCaixa/);
  assert.match(pdv, /\/pdv\/fechamento\?terminalId=/);
  assert.doesNotMatch(db, /f12Ativo|f12_ativo/);
  assert.doesNotMatch(db, /\.insert\(|\.update\(|\.delete\(/);
});
