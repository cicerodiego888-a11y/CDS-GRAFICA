import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migrationUrl = new URL("../src/db/migrations/0028_cg_erp_caixa_04_estacao_terminal.sql", import.meta.url);

test("migration 0028 adiciona somente a estrutura de vinculo da estacao", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS estacao_id text/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS estacao_segredo_hash text/);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS pdv_terminais_empresa_estacao_uidx/);
  assert.match(sql, /ON pdv_terminais \(empresa_id, estacao_id\)/);
  assert.match(sql, /WHERE estacao_id IS NOT NULL/);
  assert.doesNotMatch(sql, /\bDROP\b|\bTRUNCATE\b|\bDELETE\b|\bUPDATE\b|\bINSERT\b/i);
  assert.doesNotMatch(sql, /estacao_segredo[^_]/);
});

test("schema e bootstrap reconhecem as colunas nulas e o indice parcial", async () => {
  const schema = await readFile(new URL("../src/db/schema.ts", import.meta.url), "utf8");
  const bootstrap = await readFile(new URL("../scripts/db/bootstrap.mjs", import.meta.url), "utf8");
  assert.match(schema, /estacaoId: text\("estacao_id"\)/);
  assert.match(schema, /estacaoSegredoHash: text\("estacao_segredo_hash"\)/);
  assert.match(schema, /pdv_terminais_empresa_estacao_uidx/);
  assert.match(bootstrap, /0028_cg_erp_caixa_04_estacao_terminal\.sql", "pdv_terminais", "estacao_id", "text", true, null/);
  assert.match(bootstrap, /0028_cg_erp_caixa_04_estacao_terminal\.sql", "pdv_terminais", "estacao_segredo_hash", "text", true, null/);
  assert.match(bootstrap, /pdv_terminais_empresa_estacao_uidx/);
});

test("sprint nao implementa tela Nome do PDV nem expoe hash no ERP", async () => {
  const pdv = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const erp = await readFile(new URL("../src/components/gerenciamento-caixa-terminais.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(pdv, /Nome do PDV/);
  assert.doesNotMatch(erp, /estacao_id|estacaoId|estacaoSegredoHash/);
});
