import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroEstoqueGerencial,
  montarIdentidadeSaldoGerencial,
  montarResumoGrupos,
  validarVinculoCatalogoGerencial,
} from "../src/lib/estoque-gerencial.ts";

class RepoMemoria {
  materiais = new Map();
  itens = new Map();

  async materialDaEmpresa(empresaId, materialId) {
    const row = this.materiais.get(`${empresaId}:${materialId}`);
    return row ? { id: materialId } : null;
  }

  async itemDaEmpresa(empresaId, itemId) {
    const row = this.itens.get(`${empresaId}:${itemId}`);
    return row ? { id: itemId, produtoRevenda: row.produtoRevenda } : null;
  }
}

test("identidade de insumo exige materialId e rejeita itemId", () => {
  const id = montarIdentidadeSaldoGerencial({
    empresaId: 1,
    grupoCatalogo: "insumo",
    materialId: 10,
  });
  assert.deepEqual(id, {
    empresaId: 1,
    grupoCatalogo: "insumo",
    materialId: 10,
    itemId: null,
  });
  assert.throws(
    () => montarIdentidadeSaldoGerencial({ empresaId: 1, grupoCatalogo: "insumo", materialId: 10, itemId: 2 }),
    (e) => e instanceof ErroEstoqueGerencial && e.codigo === "IDENTIDADE_INVALIDA",
  );
});

test("identidade comercial/gráfico exige itemId e rejeita materialId", () => {
  const comercial = montarIdentidadeSaldoGerencial({
    empresaId: 2,
    grupoCatalogo: "produto_comercial",
    itemId: 5,
  });
  assert.equal(comercial.itemId, 5);
  assert.equal(comercial.materialId, null);
  assert.throws(
    () => montarIdentidadeSaldoGerencial({
      empresaId: 2,
      grupoCatalogo: "produto_grafico",
      itemId: 5,
      materialId: 1,
    }),
    (e) => e.codigo === "IDENTIDADE_INVALIDA",
  );
});

test("rejeita natureza fiscal / saldo fiscal como fonte", () => {
  assert.throws(
    () => montarIdentidadeSaldoGerencial({
      empresaId: 1,
      grupoCatalogo: "insumo",
      materialId: 1,
      naturezaFiscal: "mercadoria",
    }),
    (e) => e.codigo === "FONTE_FISCAL_PROIBIDA",
  );
  assert.throws(
    () => montarIdentidadeSaldoGerencial({
      empresaId: 1,
      grupoCatalogo: "insumo",
      materialId: 1,
      saldoFiscal: 10,
    }),
    (e) => e.codigo === "FONTE_FISCAL_PROIBIDA",
  );
});

test("isolamento por empresa no vínculo de insumo", async () => {
  const repo = new RepoMemoria();
  repo.materiais.set("1:9", { id: 9 });
  await assert.rejects(
    () => validarVinculoCatalogoGerencial(repo, {
      empresaId: 2,
      grupoCatalogo: "insumo",
      materialId: 9,
    }),
    (e) => e.codigo === "VINCULO_EMPRESA",
  );
  const ok = await validarVinculoCatalogoGerencial(repo, {
    empresaId: 1,
    grupoCatalogo: "insumo",
    materialId: 9,
  });
  assert.equal(ok.materialId, 9);
});

test("vínculo comercial rejeita item gráfico e vice-versa", async () => {
  const repo = new RepoMemoria();
  repo.itens.set("1:14", { produtoRevenda: true });
  repo.itens.set("1:15", { produtoRevenda: false });

  await assert.rejects(
    () => validarVinculoCatalogoGerencial(repo, {
      empresaId: 1,
      grupoCatalogo: "produto_comercial",
      itemId: 15,
    }),
    (e) => e.codigo === "VINCULO_GRUPO",
  );
  await assert.rejects(
    () => validarVinculoCatalogoGerencial(repo, {
      empresaId: 1,
      grupoCatalogo: "produto_grafico",
      itemId: 14,
    }),
    (e) => e.codigo === "VINCULO_GRUPO",
  );

  const comercial = await validarVinculoCatalogoGerencial(repo, {
    empresaId: 1,
    grupoCatalogo: "produto_comercial",
    itemId: 14,
  });
  const grafico = await validarVinculoCatalogoGerencial(repo, {
    empresaId: 1,
    grupoCatalogo: "produto_grafico",
    itemId: 15,
  });
  assert.equal(comercial.grupoCatalogo, "produto_comercial");
  assert.equal(grafico.grupoCatalogo, "produto_grafico");
});

test("resumo dos três grupos", () => {
  const grupos = montarResumoGrupos({
    insumosCadastro: 3,
    comerciaisCadastro: 2,
    graficosCadastro: 4,
    saldosInsumo: 0,
    saldosComercial: 0,
    saldosGrafico: 0,
  });
  assert.equal(grupos.length, 3);
  assert.equal(grupos[0].hrefCatalogo, "/insumos");
  assert.equal(grupos[1].hrefCatalogo, "/produtos-comerciais");
  assert.equal(grupos[2].hrefCatalogo, "/produtos-servicos-graficos");
  assert.equal(grupos.every((g) => g.saldos === 0), true);
});
