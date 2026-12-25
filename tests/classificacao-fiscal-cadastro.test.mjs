import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  ErroClassificacaoFiscal,
  montarClassificacaoFiscal,
  normalizarCest,
  normalizarCfop,
  normalizarCsosn,
  normalizarCst,
  normalizarNcm,
  normalizarOrigemMercadoria,
} from "../src/lib/classificacao-fiscal.ts";

test("aceita classificação fiscal opcional completa sem inventar valores", () => {
  const fiscal = montarClassificacaoFiscal({
    ncm: "4901.10.00",
    cfop: "5101",
    cst: "00",
    csosn: "102",
    origemMercadoria: "0",
    cest: "0100100",
    aliquotaIcms: "18",
    aliquotaPis: "1.65",
    aliquotaCofins: "7.60",
  });
  assert.deepEqual(fiscal, {
    ncm: "49011000",
    cfop: "5101",
    cst: "00",
    csosn: "102",
    origemMercadoria: "0",
    cest: "0100100",
    aliquotaIcms: 18,
    aliquotaPis: 1.65,
    aliquotaCofins: 7.6,
  });
});

test("campos opcionais vazios permanecem nulos", () => {
  const fiscal = montarClassificacaoFiscal({
    ncm: "",
    cfop: null,
    cst: "",
    csosn: undefined,
    origemMercadoria: "",
    cest: "",
    aliquotaIcms: "",
    aliquotaPis: null,
    aliquotaCofins: undefined,
  });
  assert.equal(fiscal.ncm, null);
  assert.equal(fiscal.cfop, null);
  assert.equal(fiscal.cst, null);
  assert.equal(fiscal.csosn, null);
  assert.equal(fiscal.origemMercadoria, null);
  assert.equal(fiscal.cest, null);
  assert.equal(fiscal.aliquotaIcms, null);
  assert.equal(fiscal.aliquotaPis, null);
  assert.equal(fiscal.aliquotaCofins, null);
});

test("valida formatos fiscais sem aceitar códigos presumidos", () => {
  assert.throws(() => normalizarNcm("123"), ErroClassificacaoFiscal);
  assert.throws(() => normalizarCfop("51"), ErroClassificacaoFiscal);
  assert.throws(() => normalizarCst("1"), ErroClassificacaoFiscal);
  assert.throws(() => normalizarCsosn("10"), ErroClassificacaoFiscal);
  assert.throws(() => normalizarOrigemMercadoria("9"), ErroClassificacaoFiscal);
  assert.throws(() => normalizarCest("123"), ErroClassificacaoFiscal);
  assert.equal(normalizarNcm("49011000"), "49011000");
  assert.equal(normalizarNcm("84729040"), "84729040");
  assert.equal(normalizarNcm("8472.90.40"), "84729040");
  assert.equal(normalizarCfop("5101"), "5101");
  assert.equal(normalizarCst("00"), "00");
  assert.equal(normalizarCsosn("102"), "102");
  assert.equal(normalizarOrigemMercadoria("0"), "0");
  assert.equal(normalizarCest("0100100"), "0100100");
});

test("rejects alíquotas fora do intervalo", () => {
  assert.throws(
    () => montarClassificacaoFiscal({ aliquotaIcms: "100.01" }),
    ErroClassificacaoFiscal,
  );
  assert.throws(
    () => montarClassificacaoFiscal({ aliquotaPis: "-1" }),
    ErroClassificacaoFiscal,
  );
});

test("formulários de NCM aceitam o formato pontuado e o compacto", async () => {
  const arquivos = [
    "../src/app/(app)/produtos-comerciais/form.tsx",
    "../src/app/(app)/produtos-servicos-graficos/form.tsx",
    "../src/app/(app)/insumos/form.tsx",
    "../src/app/(app)/itens/form.tsx",
  ];
  for (const arquivo of arquivos) {
    const fonte = await readFile(new URL(arquivo, import.meta.url), "utf8");
    assert.match(fonte, /name="ncm"[^>]*maxLength=\{10\}/);
    assert.match(fonte, /placeholder="84729040 ou 8472\.90\.40"/);
  }
});

test("migration cria campos opcionais em itens e materiais sem backfill fiscal", async () => {
  const migration = await readFile(
    new URL("../src/db/migrations/0017_classificacao_fiscal_legada.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /ALTER TABLE itens/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS cst text/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS csosn text/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS origem_mercadoria text/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS cest text/i);
  assert.match(migration, /ALTER TABLE materiais/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS ncm text/i);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS cfop text/i);
  assert.doesNotMatch(migration, /\bUPDATE\b/i);
  assert.doesNotMatch(migration, /CSOSN\s+102/i);
});
