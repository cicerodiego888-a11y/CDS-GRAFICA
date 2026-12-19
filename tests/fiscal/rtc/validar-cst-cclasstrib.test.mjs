/**
 * CG-RTC-01 — validador puro CST IBS/CBS + cClassTrib.
 * Origem: CDS Sistemas a7e41a8, tests/fiscal/rtc/validar-cst-cclasstrib.test.js
 * Offline: sem banco, produto, XML ou SEFAZ.
 */

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CAMINHO_CATALOGO_PADRAO,
  ErroValidacaoRtc,
  VERSAO_MODULO,
  carregarCatalogo,
  validarCstCClassTrib,
} from "../../../src/lib/fiscal/rtc/validar-cst-cclasstrib.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "../../..");
const CATALOGO_DIR = join(ROOT, "src/lib/fiscal/rtc/catalogo");
const EXTRACAO_PATH = join(CATALOGO_DIR, "extracao-cst-cclasstrib-v1.71.json");
const FONTE_VALIDADOR = join(ROOT, "src/lib/fiscal/rtc/validar-cst-cclasstrib.ts");

function assertErro(fn, codigo) {
  assert.throws(fn, (erro) => {
    assert.ok(erro instanceof ErroValidacaoRtc, `esperado ErroValidacaoRtc, veio ${erro && erro.name}`);
    assert.equal(erro.codigo, codigo);
    return true;
  });
}

describe("CG-RTC-01 — validarCstCClassTrib", () => {
  it("aceita par CST/cClassTrib válido do catálogo oficial", () => {
    const resultado = validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "000001" });
    assert.equal(resultado.ok, true);
    assert.equal(resultado.versaoModulo, VERSAO_MODULO);
    assert.equal(resultado.cstIbsCbs, "000");
    assert.equal(resultado.cClassTrib, "000001");
    assert.equal(resultado.catalogo.informeTecnico, "IT 2025.002");
    assert.equal(resultado.catalogo.versao, "1.71");
    assert.match(String(resultado.descricaoCst || ""), /Tributação integral/i);
  });

  it("rejeita CST inexistente", () => {
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "999", cClassTrib: "000001" }),
      "CST_INEXISTENTE",
    );
  });

  it("rejeita cClassTrib inexistente", () => {
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "000999" }),
      "CCLASSTRIB_INEXISTENTE",
    );
  });

  it("rejeita par incompatível quando ambos existem no catálogo", () => {
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "200001" }),
      "PAR_INCOMPATIVEL",
    );
  });

  it("rejeita catálogo ausente", () => {
    const ausente = join(tmpdir(), `rtc-03b-ausente-${process.pid}-${Date.now()}.json`);
    assert.equal(existsSync(ausente), false);
    assertErro(
      () =>
        validarCstCClassTrib(
          { cstIbsCbs: "000", cClassTrib: "000001" },
          { caminhoCatalogo: ausente },
        ),
      "CATALOGO_AUSENTE",
    );
  });

  it("rejeita catálogo inválido", () => {
    const dir = mkdtempSync(join(tmpdir(), "rtc-03b-"));
    const invalido = join(dir, "catalogo-invalido.json");
    writeFileSync(invalido, '{ "cst": [], "cClassTrib": [] }', "utf8");
    assertErro(
      () =>
        validarCstCClassTrib(
          { cstIbsCbs: "000", cClassTrib: "000001" },
          { caminhoCatalogo: invalido },
        ),
      "CATALOGO_INVALIDO",
    );

    assertErro(
      () =>
        validarCstCClassTrib(
          { cstIbsCbs: "000", cClassTrib: "000001" },
          { catalogo: { cst: [{ cstIbsCbs: "000" }], cClassTrib: [] } },
        ),
      "CATALOGO_INVALIDO",
    );
  });

  it("rejeita entrada malformada", () => {
    assertErro(() => validarCstCClassTrib(null), "ENTRADA_INVALIDA");
    assertErro(() => validarCstCClassTrib({ cstIbsCbs: 0, cClassTrib: "000001" }), "ENTRADA_INVALIDA");
    assertErro(() => validarCstCClassTrib({ cstIbsCbs: "00", cClassTrib: "000001" }), "ENTRADA_INVALIDA");
    assertErro(() => validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "00001" }), "ENTRADA_INVALIDA");
    assertErro(() => validarCstCClassTrib({ cstIbsCbs: "000A", cClassTrib: "000001" }), "ENTRADA_INVALIDA");
  });

  it("não classifica produto automaticamente e ignora campos fora do escopo", () => {
    const fonte = readFileSync(FONTE_VALIDADOR, "utf8");
    assert.doesNotMatch(fonte, /classificarProduto|atribuirCClassTrib|inferirCst|gravarProduto/i);
    assert.doesNotMatch(fonte, /from\s+['"][^'"]*(produtos|schema|drizzle|pg)/i);
    assert.doesNotMatch(fonte, /entrada\.(cstIs|cClassTribIs|cCredPres)\b/);

    assert.throws(
      () => validarCstCClassTrib({ produtoId: 1, ncm: "12345678" }),
      (erro) => erro instanceof ErroValidacaoRtc && erro.codigo === "ENTRADA_INVALIDA",
    );

    const comCamposForaEscopo = validarCstCClassTrib({
      cstIbsCbs: "000",
      cClassTrib: "000001",
      cstIs: "000",
      cClassTribIs: "000001",
      cCredPres: "1",
    });
    assert.equal(comCamposForaEscopo.ok, true);
    assert.equal(comCamposForaEscopo.cstIbsCbs, "000");
    assert.equal(comCamposForaEscopo.cClassTrib, "000001");
    assert.equal(Object.prototype.hasOwnProperty.call(comCamposForaEscopo, "cstIs"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(comCamposForaEscopo, "cCredPres"), false);
  });

  it("carrega o catálogo RTC-03A de forma determinística, sem inventar pares", () => {
    assert.equal(CAMINHO_CATALOGO_PADRAO, "catalogo/extracao-cst-cclasstrib-v1.71.json");
    assert.equal(CAMINHO_CATALOGO_PADRAO.includes(":\\") || CAMINHO_CATALOGO_PADRAO.startsWith("/"), false);
    assert.ok(existsSync(EXTRACAO_PATH));

    const fonte = readFileSync(FONTE_VALIDADOR, "utf8");
    assert.match(fonte, /from\s+["']\.\/catalogo\/extracao-cst-cclasstrib-v1\.71\.json["']/);
    assert.match(fonte, /return indexarCatalogo\(catalogoOficial\);/);

    const a = carregarCatalogo();
    const b = carregarCatalogo({ caminhoCatalogo: EXTRACAO_PATH });
    assert.equal(a.versao, "1.71");
    assert.equal(b.versao, "1.71");
    assert.equal(a.cstPorCodigo.size, 18);
    assert.equal(a.cClassPorCodigo.size, 173);
    assert.equal(a.pares.size, 173);
    assert.ok(a.pares.has("000|000001"));
    assert.equal(a.pares.has("000|200001"), false);

    const extracao = JSON.parse(readFileSync(EXTRACAO_PATH, "utf8"));
    for (const item of extracao.cClassTrib) {
      assert.ok(a.pares.has(`${item.cstIbsCbs}|${item.cClassTrib}`));
    }
  });

  it("não depende de banco, XML, SEFAZ nem CommonJS da origem", () => {
    const fonte = readFileSync(FONTE_VALIDADOR, "utf8");
    assert.doesNotMatch(fonte, /require\s*\(/);
    assert.doesNotMatch(fonte, /from\s+['"][^'"]*(database|xmlBuilder|sefaz|sqlite|express)/i);
    assert.match(fonte, /node:fs/);
    assert.match(fonte, /extracao-cst-cclasstrib-v1\.71\.json/);
  });
});
