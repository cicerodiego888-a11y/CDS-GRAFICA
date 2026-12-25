/**
 * CG-F12-POLITICA-02 — contratos de concorrência, atomicidade, API e composição.
 * Sem banco. A prova PostgreSQL está em cg-f12-politica-02-postgres.test.mjs.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { mapearProdutoPdv } from "../src/lib/pdv-produtos.ts";
import { comporItensNfceDoSnapshot } from "../src/lib/nfce-composicao-core.ts";
import { montarSnapshotFiscalVendaPdv } from "../src/lib/nfce-venda-snapshot-core.ts";
import { validarElegibilidadeFiscalComposicao } from "../src/lib/nfce-elegibilidade-composicao-core.ts";

const root = process.cwd();
async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

test("finalização trava empresa em FOR SHARE antes do terminal", async () => {
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const empresaWhere = finalizar.indexOf(".where(eq(empresas.id, dados.empresaId))");
  const empresaLock = finalizar.indexOf('.for("share")', empresaWhere);
  const terminalLock = finalizar.indexOf('.for("update")', empresaLock + 1);
  assert.ok(empresaWhere > 0 && empresaLock > empresaWhere, "finalização deve travar a empresa");
  assert.ok(terminalLock > empresaLock, "terminal deve ser travado depois da empresa");
  assert.match(finalizar, /ordem única de locks: empresa → terminal → caixa → itens/);
  assert.match(finalizar, /pg_advisory_xact_lock\(hashtext\('cg-f12-venda-numero'\)/);
});

test("toggle e administração mantêm empresa antes do terminal", async () => {
  const db = await ler("src/lib/f12-politica-db.ts");
  const toggle = db.slice(db.indexOf("export async function alternarF12Pdv"));
  const empresa = toggle.indexOf('.for("update")');
  const terminal = toggle.indexOf('.for("update")', empresa + 1);
  assert.ok(empresa > 0 && terminal > empresa);
  assert.match(db, /salvarAdministracaoF12Admin/);
});

test("PUT administrativo grava política, global e estoque negativo numa função só", async () => {
  const rota = await ler("src/app/api/erp/f12/politica/route.ts");
  assert.match(rota, /salvarAdministracaoF12Admin/);
  assert.doesNotMatch(rota, /salvarPoliticaF12Admin/);
  assert.doesNotMatch(rota, /definirGlobalAtivoF12Admin/);
  assert.doesNotMatch(rota, /definirEstoqueNegativoAdmin/);
  assert.match(rota, /configuracoes\.alterar/);
  assert.match(rota, /configuracoes\.consultar/);
});

test("mapeamento do catálogo PDV não entrega saldos separados", () => {
  const produto = mapearProdutoPdv({
    id: 1,
    nome: "Caderno",
    descricao: "Caderno",
    codigo: "CAD-1",
    codigoBarras: null,
    unidadeComercial: "un",
    precoVenda: 10,
    produtoRevenda: true,
    tipo: "produto",
    ativo: true,
    permiteVendaDireta: true,
    saldoGerencial: 4,
    saldoFiscalDisponivel: 6,
    saldoGerencialDisponivel: 4,
  });
  assert.ok(produto);
  assert.equal(produto.disponibilidadeFisica, 10);
  assert.equal("saldoGerencial" in produto, false);
  assert.equal("saldoFiscalDisponivel" in produto, false);
  assert.equal("saldoGerencialDisponivel" in produto, false);
});

test("rotas do PDV omitem saldoGerencial na resposta ao operador", async () => {
  const carrinho = await ler("src/app/api/pdv/carrinho/calcular/route.ts");
  const finalizar = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const produtos = await ler("src/lib/pdv-produtos.ts");
  assert.match(carrinho, /saldoGerencial: _saldoGerencial/);
  assert.match(finalizar, /respostaOperadorFinalizacaoPdv/);
  assert.doesNotMatch(produtos, /saldoFiscalDisponivel,/);
  assert.match(produtos, /disponibilidadeFisica/);
});

test("composição fiscal usa cabeçalho só com valores fiscais", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(
    { empresaId: 7, vendaId: 31 },
    {
      venda: {
        id: 31,
        empresaId: 7,
        numeroVenda: 14,
        pedidoId: null,
        clienteId: 9,
        origem: "pdv",
        statusVenda: "confirmada",
        fiscalStatus: "pendente",
        clienteNomeSnapshot: "Consumidor",
        clienteDocumentoSnapshot: null,
        subtotalSnapshot: 50,
        descontoSnapshot: 0,
        acrescimoSnapshot: 0,
        totalSnapshot: 50,
        totalPagoSnapshot: 50,
      },
      itens: [{
        id: 51,
        itemIdSnapshot: 12,
        codigoSnapshot: "PAP-1",
        descricaoSnapshot: "Caneta",
        quantidadeSnapshot: 5,
        larguraSnapshot: null,
        alturaSnapshot: null,
        unidadeComercialSnapshot: "un",
        precoUnitarioSnapshot: 10,
        descontoSnapshot: 0,
        totalSnapshot: 50,
        ncmSnapshot: "96081000",
        cfopSnapshot: "5102",
        codigoServicoSnapshot: null,
        naturezaFiscalSnapshot: "mercadoria",
        fiscalParaPdvSnapshot: true,
        cstSnapshot: "00",
        csosnSnapshot: "102",
        origemMercadoriaSnapshot: "0",
        cestSnapshot: null,
        aliquotaIcmsSnapshot: 18,
        aliquotaPisSnapshot: 0,
        aliquotaCofinsSnapshot: 0,
        cstIbsCbsSnapshot: "000",
        cClassTribSnapshot: "000001",
        detalheCalculoSnapshot: {
          observacao: "pdv:produto_comercial",
          parcelaVenda: {
            quantidadeFiscal: "3.0000",
            quantidadeNaoFiscal: "2.0000",
            valorFiscal: "30.00",
            valorNaoFiscal: "20.00",
          },
        },
      }],
    },
  );
  const evidencia = {
    f12AtivoSnapshot: true,
    emitirFiscal: true,
    fiscalStatus: "pendente",
    quantidadeFiscalPorItem: { 12: "3.0000" },
    consumoGerencialPorItem: { 12: "2.0000" },
    valorFiscalCabecalho: "30.00",
    valorNaoFiscalCabecalho: "20.00",
    parcelasPersistidas: true,
    somaValorFiscalItens: "30.00",
    somaValorNaoFiscalItens: "20.00",
  };
  validarElegibilidadeFiscalComposicao(snapshot, evidencia);
  const composicao = comporItensNfceDoSnapshot(snapshot, evidencia);
  assert.equal(composicao.itens[0].quantidade, 3);
  assert.equal(composicao.itens[0].total, 30);
  assert.equal(composicao.valores.total, 30);
  assert.equal(composicao.valores.subtotal, 30);
  assert.equal(composicao.valores.totalPago, 30);
  assert.equal(composicao.valores.desconto, 0);
  assert.equal(composicao.valores.acrescimo, 0);
});

test("desconto comercial recusa a composição em vez de ratear", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(
    { empresaId: 7, vendaId: 31 },
    {
      venda: {
        id: 31,
        empresaId: 7,
        numeroVenda: 14,
        pedidoId: null,
        clienteId: 9,
        origem: "pdv",
        statusVenda: "confirmada",
        fiscalStatus: "pendente",
        clienteNomeSnapshot: "Consumidor",
        clienteDocumentoSnapshot: null,
        subtotalSnapshot: 50,
        descontoSnapshot: 5,
        acrescimoSnapshot: 0,
        totalSnapshot: 45,
        totalPagoSnapshot: 45,
      },
      itens: [{
        id: 51,
        itemIdSnapshot: 12,
        codigoSnapshot: "PAP-1",
        descricaoSnapshot: "Caneta",
        quantidadeSnapshot: 5,
        larguraSnapshot: null,
        alturaSnapshot: null,
        unidadeComercialSnapshot: "un",
        precoUnitarioSnapshot: 10,
        descontoSnapshot: 5,
        totalSnapshot: 45,
        ncmSnapshot: "96081000",
        cfopSnapshot: "5102",
        codigoServicoSnapshot: null,
        naturezaFiscalSnapshot: "mercadoria",
        fiscalParaPdvSnapshot: true,
        cstSnapshot: "00",
        csosnSnapshot: "102",
        origemMercadoriaSnapshot: "0",
        cestSnapshot: null,
        aliquotaIcmsSnapshot: 18,
        aliquotaPisSnapshot: 0,
        aliquotaCofinsSnapshot: 0,
        cstIbsCbsSnapshot: "000",
        cClassTribSnapshot: "000001",
        detalheCalculoSnapshot: { observacao: "pdv:produto_comercial" },
      }],
    },
  );
  const evidencia = {
    f12AtivoSnapshot: true,
    emitirFiscal: true,
    fiscalStatus: "pendente",
    quantidadeFiscalPorItem: { 12: "5.0000" },
    consumoGerencialPorItem: { 12: "0.0000" },
  };
  assert.throws(
    () => comporItensNfceDoSnapshot(snapshot, evidencia),
    (erro) => erro.codigo === "VENDA_NAO_ELEGIVEL",
  );
});
