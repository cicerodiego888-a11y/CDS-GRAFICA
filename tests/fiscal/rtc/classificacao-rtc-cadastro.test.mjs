/**
 * CG-RTC-02B — classificação IBS/CBS no cadastro de produtos.
 * Offline: sem banco oficial, emissão, XML ou SEFAZ.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  ErroClassificacaoRtcCadastro,
  montarClassificacaoRtcCadastro,
} from "../../../src/lib/classificacao-rtc-cadastro.ts";
import { montarClassificacaoFiscal } from "../../../src/lib/classificacao-fiscal.ts";
import {
  montarDadosProdutoComercial,
  salvarProdutoComercial,
} from "../../../src/lib/produtos-comerciais-cadastro.ts";
import {
  montarDadosProdutoGrafico,
  salvarProdutoGrafico,
} from "../../../src/lib/produtos-graficos-cadastro.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "../../..");

function assertErroRtc(fn, codigo) {
  assert.throws(fn, (erro) => {
    assert.ok(erro instanceof ErroClassificacaoRtcCadastro);
    assert.equal(erro.codigo, codigo);
    return true;
  });
}

class RepositorioMemoria {
  registros = [];
  proximoId = 1;

  async codigoEmUso(empresaId, codigo, excetoId) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigo === codigo && r.id !== excetoId);
  }

  async codigoBarrasEmUso(empresaId, codigoBarras, excetoId) {
    return this.registros.some((r) => r.empresaId === empresaId && r.codigoBarras === codigoBarras && r.id !== excetoId);
  }

  async buscarComercial(empresaId, id) {
    const row = this.registros.find((r) => r.id === id && r.empresaId === empresaId);
    return row ? { id: row.id, produtoRevenda: row.produtoRevenda } : null;
  }

  async buscarGrafico(empresaId, id) {
    const row = this.registros.find((r) => r.id === id && r.empresaId === empresaId);
    return row ? { id: row.id, produtoRevenda: row.produtoRevenda, tipo: row.tipo } : null;
  }

  async criar(empresaId, dados) {
    const id = this.proximoId++;
    this.registros.push({ ...dados, id, empresaId });
    return id;
  }

  async atualizar(empresaId, id, dados) {
    const index = this.registros.findIndex((r) => r.id === id && r.empresaId === empresaId);
    if (index < 0) return false;
    this.registros[index] = { ...this.registros[index], ...dados, id, empresaId };
    return true;
  }
}

describe("CG-RTC-02B — classificação IBS/CBS no cadastro", () => {
  it("aceita os dois campos vazios como nulos", () => {
    assert.deepEqual(montarClassificacaoRtcCadastro({}), { cstIbsCbs: null, cClassTrib: null });
    assert.deepEqual(
      montarClassificacaoRtcCadastro({ cstIbsCbs: "", cClassTrib: "  " }),
      { cstIbsCbs: null, cClassTrib: null },
    );
  });

  it("grava o par oficial e não deriva de campos legados", () => {
    const rtc = montarClassificacaoRtcCadastro({
      cstIbsCbs: "000",
      cClassTrib: "000001",
      ncm: "49011000",
      cst: "00",
      csosn: "102",
    });
    assert.deepEqual(rtc, { cstIbsCbs: "000", cClassTrib: "000001" });

    const soLegado = montarClassificacaoRtcCadastro({
      ncm: "49011000",
      cst: "00",
      csosn: "102",
    });
    assert.deepEqual(soLegado, { cstIbsCbs: null, cClassTrib: null });
  });

  it("recusa CST isolado ou cClassTrib isolado", () => {
    assertErroRtc(() => montarClassificacaoRtcCadastro({ cstIbsCbs: "000" }), "PAR_INCOMPLETO");
    assertErroRtc(() => montarClassificacaoRtcCadastro({ cClassTrib: "000001" }), "PAR_INCOMPLETO");
  });

  it("recusa par inválido ou incompatível pelo catálogo v1.71", () => {
    assertErroRtc(
      () => montarClassificacaoRtcCadastro({ cstIbsCbs: "00", cClassTrib: "000001" }),
      "ENTRADA_INVALIDA",
    );
    assertErroRtc(
      () => montarClassificacaoRtcCadastro({ cstIbsCbs: "999", cClassTrib: "000001" }),
      "CST_INEXISTENTE",
    );
    assertErroRtc(
      () => montarClassificacaoRtcCadastro({ cstIbsCbs: "000", cClassTrib: "000999" }),
      "CCLASSTRIB_INEXISTENTE",
    );
    assertErroRtc(
      () => montarClassificacaoRtcCadastro({ cstIbsCbs: "000", cClassTrib: "200001" }),
      "PAR_INCOMPATIVEL",
    );
  });

  it("produto comercial grava, recupera e mantém a classificação legada", async () => {
    const repo = new RepositorioMemoria();
    const criado = await salvarProdutoComercial(repo, {
      empresaId: 1,
      dados: {
        codigo: "COM-RTC",
        nome: "Caderno RTC",
        ncm: "49011000",
        cst: "00",
        csosn: "102",
        cstIbsCbs: "000",
        cClassTrib: "000001",
      },
    });
    assert.equal(repo.registros[0].cstIbsCbs, "000");
    assert.equal(repo.registros[0].cClassTrib, "000001");
    assert.equal(repo.registros[0].ncm, "49011000");
    assert.equal(repo.registros[0].cst, "00");
    assert.equal(repo.registros[0].csosn, "102");

    await salvarProdutoComercial(repo, {
      empresaId: 1,
      id: criado.id,
      dados: {
        codigo: "COM-RTC",
        nome: "Caderno RTC editado",
        ncm: "49011000",
        cst: "00",
        csosn: "102",
        cstIbsCbs: "000",
        cClassTrib: "000001",
      },
    });
    assert.equal(repo.registros[0].nome, "Caderno RTC editado");
    assert.equal(repo.registros[0].cstIbsCbs, "000");
    assert.equal(repo.registros[0].cClassTrib, "000001");
    assert.equal(repo.registros[0].cst, "00");
  });

  it("produto comercial sem RTC continua cadastrável", () => {
    const dados = montarDadosProdutoComercial({
      nome: "Caneta",
      ncm: "96081000",
      cst: "00",
    });
    assert.equal(dados.cstIbsCbs, null);
    assert.equal(dados.cClassTrib, null);
    assert.equal(dados.ncm, "96081000");
    assert.equal(dados.cst, "00");
  });

  it("produto gráfico e serviço gráfico preservam o par RTC informado", async () => {
    const repo = new RepositorioMemoria();
    await salvarProdutoGrafico(repo, {
      empresaId: 1,
      dados: {
        tipoGrafico: "produto_grafico",
        codigo: "GRAF-RTC",
        nome: "Panfleto RTC",
        ncm: "49011000",
        cst: "00",
        cstIbsCbs: "000",
        cClassTrib: "000001",
      },
    });
    assert.equal(repo.registros[0].cstIbsCbs, "000");
    assert.equal(repo.registros[0].cClassTrib, "000001");
    assert.equal(repo.registros[0].cst, "00");

    const servico = montarDadosProdutoGrafico({
      tipoGrafico: "servico",
      nome: "Instalação RTC",
      naturezaFiscal: "servico",
      ncm: "49011000",
      cst: "00",
      cstIbsCbs: "000",
      cClassTrib: "000001",
    });
    assert.equal(servico.ncm, null);
    assert.equal(servico.cst, null);
    assert.equal(servico.cstIbsCbs, "000");
    assert.equal(servico.cClassTrib, "000001");
  });

  it("classificação legada permanece independente do par RTC", () => {
    const fiscal = montarClassificacaoFiscal({
      ncm: "49011000",
      cfop: "5101",
      cst: "00",
      csosn: "102",
    });
    assert.equal(fiscal.cst, "00");
    assert.equal(fiscal.csosn, "102");
    assert.equal(Object.prototype.hasOwnProperty.call(fiscal, "cstIbsCbs"), false);
  });

  it("migration adiciona somente as duas colunas em itens, sem backfill", () => {
    const sql = readFileSync(join(ROOT, "src/db/migrations/0020_classificacao_ibs_cbs_itens.sql"), "utf8");
    const ddl = sql
      .split(/\r?\n/)
      .filter((linha) => !linha.trim().startsWith("--"))
      .join("\n");
    assert.match(ddl, /ALTER TABLE itens/i);
    assert.match(ddl, /ADD COLUMN IF NOT EXISTS cst_ibs_cbs text/i);
    assert.match(ddl, /ADD COLUMN IF NOT EXISTS c_class_trib text/i);
    assert.equal((ddl.match(/ADD COLUMN/gi) || []).length, 2);
    assert.doesNotMatch(ddl, /\bUPDATE\b/i);
    assert.doesNotMatch(ddl, /\bDEFAULT\b/i);
    assert.doesNotMatch(ddl, /materiais/i);
    assert.doesNotMatch(ddl, /aliquota/i);
  });

  it("actions e formulários legados, comerciais e gráficos leem e reabrem o par", () => {
    const arquivos = [
      "src/app/(app)/itens/actions.ts",
      "src/app/(app)/itens/form.tsx",
      "src/app/(app)/produtos-comerciais/actions.ts",
      "src/app/(app)/produtos-comerciais/form.tsx",
      "src/app/(app)/produtos-servicos-graficos/actions.ts",
      "src/app/(app)/produtos-servicos-graficos/form.tsx",
    ];
    for (const relativo of arquivos) {
      const fonte = readFileSync(join(ROOT, relativo), "utf8");
      assert.match(fonte, /cstIbsCbs/);
      assert.match(fonte, /cClassTrib/);
    }

    const legado = readFileSync(join(ROOT, "src/app/(app)/itens/actions.ts"), "utf8");
    assert.match(legado, /montarClassificacaoRtcCadastro/);
    assert.match(legado, /cstIbsCbs: rtc\.cstIbsCbs/);
    assert.doesNotMatch(legado, /cstIbsCbs: naturezaFiscal === "servico" \? null/);

    const graficoForm = readFileSync(join(ROOT, "src/app/(app)/produtos-servicos-graficos/form.tsx"), "utf8");
    const blocoServico = graficoForm.slice(graficoForm.indexOf("{ehServico && ("));
    assert.match(blocoServico, /name="cstIbsCbs"/);
    assert.match(blocoServico, /name="cClassTrib"/);
  });
});
