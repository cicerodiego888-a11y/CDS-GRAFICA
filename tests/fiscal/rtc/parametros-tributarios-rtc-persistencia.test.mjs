import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function ler(relativo) {
  return readFileSync(join(ROOT, relativo), "utf8");
}

function ddlSemComentario(sql) {
  return sql
    .split(/\r?\n/)
    .filter((linha) => !linha.trim().startsWith("--"))
    .join("\n");
}

describe("CG-RTC-03C persistência dos parâmetros IBS/CBS", () => {
  const migration = ler("src/db/migrations/0021_parametros_tributarios_rtc.sql");
  const ddl = ddlSemComentario(migration);
  const schema = ler("src/db/schema.ts");
  const calculo = ler("src/lib/fiscal/rtc/calcular-tributos-rtc.ts");

  it("cria a tabela física parametros_tributarios_rtc sem seed nem backfill", () => {
    assert.match(ddl, /CREATE TABLE parametros_tributarios_rtc/);
    assert.doesNotMatch(ddl, /\bINSERT\b/i);
    assert.doesNotMatch(ddl, /\bUPDATE\s+(itens|materiais|empresas)\b/i);
    assert.doesNotMatch(ddl, /ALTER TABLE (itens|materiais|empresas)/i);
  });

  it("usa numeric(7,4) nulo e sem default nos quatro percentuais", () => {
    for (const coluna of [
      "aliquota_ibs_uf",
      "aliquota_ibs_mun",
      "aliquota_cbs",
      "reducao_base_percentual",
    ]) {
      assert.match(ddl, new RegExp(`${coluna} numeric\\(7,4\\),`));
      assert.doesNotMatch(ddl, new RegExp(`${coluna} numeric\\(7,4\\)[^,\\n]*DEFAULT`, "i"));
      assert.doesNotMatch(ddl, new RegExp(`${coluna} numeric\\(7,4\\)[^,\\n]*NOT NULL`, "i"));
    }
    assert.doesNotMatch(ddl, /numeric\(5,\s*2\)/);
    assert.match(schema, /precision: 7, scale: 4/);
    assert.match(schema, /percentualRtc\("aliquota_ibs_uf"\)/);
    assert.doesNotMatch(
      schema.slice(schema.indexOf("parametrosTributariosRtc"), schema.indexOf("export const materiais")),
      /aliquota\("/,
    );
  });

  it("restringe percentual armazenado entre 0 e 100 e documenta a limitação de casas", () => {
    assert.match(ddl, /aliquota_ibs_uf IS NULL OR \(aliquota_ibs_uf >= 0 AND aliquota_ibs_uf <= 100\)/);
    assert.match(ddl, /aliquota_ibs_mun IS NULL OR \(aliquota_ibs_mun >= 0 AND aliquota_ibs_mun <= 100\)/);
    assert.match(ddl, /aliquota_cbs IS NULL OR \(aliquota_cbs >= 0 AND aliquota_cbs <= 100\)/);
    assert.match(
      ddl,
      /reducao_base_percentual IS NULL OR \(reducao_base_percentual >= 0 AND reducao_base_percentual <= 100\)/,
    );
    assert.match(migration, /pode arredondar no PostgreSQL antes de um CHECK/);
    assert.match(migration, /não rejeitam, isoladamente, entrada original com mais/);
    assert.match(migration, /A aplicação deverá validar a entrada original antes da persistência na 03D/);
    assert.doesNotMatch(migration, /rejeita excesso de casas/i);
  });

  it("garante unicidade de codigo_versao por empresa e status restrito", () => {
    assert.match(
      ddl,
      /CREATE UNIQUE INDEX parametros_tributarios_rtc_empresa_codigo_uidx\s+ON parametros_tributarios_rtc \(empresa_id, codigo_versao\)/,
    );
    assert.match(ddl, /status IN \('rascunho', 'ativo', 'encerrado'\)/);
    assert.match(ddl, /status text NOT NULL,/);
    assert.doesNotMatch(ddl, /status text NOT NULL DEFAULT/i);
    assert.match(schema, /parametros_tributarios_rtc_empresa_codigo_uidx/);
    assert.match(schema, /status: text\("status"\)\.notNull\(\)/);
  });

  it("impede referência cruzada entre empresas por chave composta", () => {
    assert.match(ddl, /CREATE UNIQUE INDEX IF NOT EXISTS usuarios_id_empresa_uidx\s+ON usuarios \(id, empresa_id\)/);
    assert.match(ddl, /FOREIGN KEY \(informado_por, empresa_id\) REFERENCES usuarios \(id, empresa_id\)/);
    assert.match(ddl, /CONSTRAINT parametros_tributarios_rtc_id_empresa_uidx UNIQUE \(id, empresa_id\)/);
    assert.match(
      ddl,
      /FOREIGN KEY \(substitui_id, empresa_id\) REFERENCES parametros_tributarios_rtc \(id, empresa_id\)/,
    );
    assert.match(ddl, /FOREIGN KEY \(ativado_por, empresa_id\) REFERENCES usuarios \(id, empresa_id\)/);
    assert.match(ddl, /FOREIGN KEY \(encerrado_por, empresa_id\) REFERENCES usuarios \(id, empresa_id\)/);
    assert.match(ddl, /empresa_id integer NOT NULL REFERENCES empresas\(id\)/);
    assert.match(schema, /usuarios_id_empresa_uidx/);
    assert.match(schema, /parametros_tributarios_rtc_informado_por_empresa_fk/);
    assert.match(schema, /parametros_tributarios_rtc_substitui_empresa_fk/);
  });

  it("protege estruturalmente versão ativa ou encerrada e deixa a transição operacional para a 03D", () => {
    assert.match(ddl, /CREATE TRIGGER parametros_tributarios_rtc_imutabilidade_trg/);
    assert.match(ddl, /versao ativa ou encerrada nao pode ser excluida/);
    assert.match(ddl, /versao encerrada e imutavel/);
    assert.match(ddl, /encerramento nao pode alterar valores da versao ativa/);
    assert.match(ddl, /rascunho nao pode ser encerrado/);
    assert.doesNotMatch(ddl, /sobreposicao|resolvedor|calcularTributosRtc/i);
  });

  it("não altera itens, materiais, cálculo RTC nem cria campo de fuso", () => {
    const itens = schema.slice(schema.indexOf("export const itens"), schema.indexOf("export const fichaTecnica"));
    const materiais = schema.slice(schema.indexOf("export const materiais"), schema.indexOf("export const movimentacoesEstoque"));
    assert.doesNotMatch(itens, /aliquotaIbs|aliquotaCbs|reducaoBasePercentual|parametrosTributarios/);
    assert.doesNotMatch(materiais, /cstIbsCbs|cClassTrib|aliquotaIbs|parametrosTributarios/);
    assert.doesNotMatch(schema, /fuso_horario|timezone/);
    assert.doesNotMatch(calculo, /parametrosTributariosRtc|parametros_tributarios_rtc/);
    assert.doesNotMatch(migration, /fuso|timezone/i);
  });
});
