import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("PAP-03B-COR: migration 0010 bloqueia associacao ambigua sem fallback", async () => {
  const migration = await readFile(
    new URL("../src/db/migrations/0010_nfe_associacao_empresa_segura.sql", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(migration, /\bMIN\s*\(\s*e?\w*\.?id\s*\)/i);
  assert.doesNotMatch(migration, /\bSELECT\s+count\(\*\),\s*min\(/i);
  assert.doesNotMatch(migration, /ORDER\s+BY\s+e?\w*\.?id\s+LIMIT\s+1/i);
  assert.match(migration, /cnpj_destinatario/i);
  assert.match(migration, /quantidade_empresas\s*=/);
  assert.match(migration, /quantidade_empresas\s*>\s*1/);
  assert.match(migration, /PAP-03B-COR-001/);
  assert.match(migration, /sem empresa compatível/);
  assert.match(migration, /múltiplas empresas/);
  assert.match(migration, /incompatível com a empresa inequívoca/);
});

test("PAP-03B-COR: PATCH e POST usam ordem consistente de locks document/revisao/itens", async () => {
  const source = await readFile(
    new URL("../src/lib/central-entradas-revisao.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /documentosEntradaNfe\.id,\s*input\.documentoId/s);
  assert.match(source, /\.for\("update"\)/);
  assert.match(source, /documentosEntradaNfeRevisoes\.documentoId/);
  assert.match(source, /documentosEntradaNfeItens\.id/);
  assert.match(source, /\.orderBy\(asc\(documentosEntradaNfeItens\.id\)\)/);
  assert.match(source, /revisao\.situacao === "validada"/);
  assert.match(source, /produtoRevenda, true/);
  assert.match(source, /itens\.ativo, true/);
  assert.match(source, /validos\.length !== pendentes\.length/);
});

test("PAP-03B-COR: parser declara e aplica reconciliacao fiscal inteira", async () => {
  const source = await readFile(
    new URL("../src/lib/nfe-xml.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /somaProdutos/);
  assert.match(source, /somaDescontos/);
  assert.match(source, /somaFretes/);
  assert.match(source, /somaSeguros/);
  assert.match(source, /somaOutras/);
  assert.match(source, /quantidadeVezesUnitarioCentavos/);
  assert.match(source, /vII/);
  assert.match(source, /vIPI/);
  assert.match(source, /vIPIDevol/);
  assert.match(source, /centavosTotalOpcional\(icmsTot, "vServ"\)/);
  assert.match(source, /valorServicos/);
  assert.match(source, /BigInt/);
  assert.doesNotMatch(source, /toFixed\(/);
  assert.doesNotMatch(source, /valorFinalCalculado[\s\S]*Number\(/);
});
