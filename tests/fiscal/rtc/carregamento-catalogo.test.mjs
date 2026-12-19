/**
 * CG-RTC-01B — carregamento do catálogo RTC por importação estática.
 * Offline: sem banco, produto, XML ou SEFAZ.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CAMINHO_CATALOGO_PADRAO,
  ErroValidacaoRtc,
  carregarCatalogo,
  validarCstCClassTrib,
} from "../../../src/lib/fiscal/rtc/validar-cst-cclasstrib.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "../../..");
const FONTE_VALIDADOR = join(ROOT, "src/lib/fiscal/rtc/validar-cst-cclasstrib.ts");
const EXTRACAO_PATH = join(ROOT, "src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json");
const SHA256_REFERENCIA = "3008ab2a31cddf8c658235ab2ec261cba4d6b0bd6e8c6171c1650295de98a097";

function assertErro(fn, codigo) {
  assert.throws(fn, (erro) => {
    assert.ok(erro instanceof ErroValidacaoRtc, `esperado ErroValidacaoRtc, veio ${erro && erro.name}`);
    assert.equal(erro.codigo, codigo);
    return true;
  });
}

describe("CG-RTC-01B — carregamento do catálogo RTC", () => {
  it("carrega o catálogo padrão versão 1.71 com 18 CST, 173 cClassTrib e 173 pares", () => {
    const a = carregarCatalogo();
    const b = carregarCatalogo();
    assert.equal(a.versao, "1.71");
    assert.equal(b.versao, "1.71");
    assert.equal(a.informeTecnico, "IT 2025.002");
    assert.equal(a.cstPorCodigo.size, 18);
    assert.equal(a.cClassPorCodigo.size, 173);
    assert.equal(a.pares.size, 173);
    assert.equal(b.pares.size, a.pares.size);
    assert.ok(a.pares.has("000|000001"));
    assert.equal(a.pares.has("000|200001"), false);

    const validacao = validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "000001" });
    assert.equal(validacao.ok, true);
    assert.equal(validacao.catalogo.versao, "1.71");
  });

  it("rejeita catálogo inválido ou incompatível conforme o contrato", () => {
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "000001" }, { catalogo: { cst: [], cClassTrib: [] } }),
      "CATALOGO_INVALIDO",
    );
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "999", cClassTrib: "000001" }),
      "CST_INEXISTENTE",
    );
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "000999" }),
      "CCLASSTRIB_INEXISTENTE",
    );
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "200001" }),
      "PAR_INCOMPATIVEL",
    );

    const dir = mkdtempSync(join(tmpdir(), "rtc-01b-"));
    const invalido = join(dir, "catalogo-invalido.json");
    writeFileSync(invalido, "{ nao-json", "utf8");
    assertErro(
      () => validarCstCClassTrib({ cstIbsCbs: "000", cClassTrib: "000001" }, { caminhoCatalogo: invalido }),
      "CATALOGO_INVALIDO",
    );
  });

  it("carrega o padrão por importação estática, sem caminho físico nem import.meta.url", () => {
    const fonte = readFileSync(FONTE_VALIDADOR, "utf8");
    assert.match(fonte, /from\s+["']\.\/catalogo\/extracao-cst-cclasstrib-v1\.71\.json["']/);
    assert.doesNotMatch(fonte, /fileURLToPath\s*\(/);
    assert.doesNotMatch(fonte, /from\s+["']node:url["']/);
    assert.doesNotMatch(fonte, /process\.cwd\s*\(/);
    assert.match(fonte, /return indexarCatalogo\(catalogoOficial\);/);
    assert.equal(CAMINHO_CATALOGO_PADRAO, "catalogo/extracao-cst-cclasstrib-v1.71.json");
    assert.equal(CAMINHO_CATALOGO_PADRAO.includes(":\\") || CAMINHO_CATALOGO_PADRAO.startsWith("/"), false);
  });

  it("preserva o SHA-256 do JSON em relação à referência", () => {
    const hash = createHash("sha256").update(readFileSync(EXTRACAO_PATH)).digest("hex");
    assert.equal(hash, SHA256_REFERENCIA);
  });
});
