import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { comporItensNfceDoSnapshot } from "../src/lib/nfce-composicao-core.ts";
import {
  montarSnapshotFiscalVendaPdv,
  NfceVendaSnapshotError,
} from "../src/lib/nfce-venda-snapshot-core.ts";

const params = { empresaId: 7, vendaId: 31 };

function criarItem(overrides = {}) {
  return {
    id: 51,
    itemIdSnapshot: 12,
    codigoSnapshot: "PAP-1",
    descricaoSnapshot: "Caneta histórica",
    quantidadeSnapshot: 2,
    larguraSnapshot: null,
    alturaSnapshot: null,
    unidadeComercialSnapshot: "un",
    precoUnitarioSnapshot: 2.5,
    descontoSnapshot: 0,
    totalSnapshot: 5,
    ncmSnapshot: "96081000",
    cfopSnapshot: "5102",
    codigoServicoSnapshot: null,
    naturezaFiscalSnapshot: "mercadoria",
    fiscalParaPdvSnapshot: true,
    cstSnapshot: "00",
    csosnSnapshot: "102",
    origemMercadoriaSnapshot: "0",
    cestSnapshot: "1234567",
    aliquotaIcmsSnapshot: 18,
    aliquotaPisSnapshot: 0,
    aliquotaCofinsSnapshot: 7.6,
    cstIbsCbsSnapshot: "000",
    cClassTribSnapshot: "000001",
    detalheCalculoSnapshot: { observacao: "pdv:produto_comercial" },
    ...overrides,
  };
}

function criarLeitura({ venda = {}, itens = [criarItem()] } = {}) {
  return {
    venda: {
      id: 31,
      empresaId: 7,
      numeroVenda: 14,
      pedidoId: null,
      clienteId: 9,
      origem: "pdv",
      statusVenda: "confirmada",
      fiscalStatus: "nao_emitido",
      clienteNomeSnapshot: "Consumidor",
      clienteDocumentoSnapshot: null,
      subtotalSnapshot: 5,
      descontoSnapshot: 0,
      acrescimoSnapshot: 0,
      totalSnapshot: 5,
      totalPagoSnapshot: 5,
      ...venda,
    },
    itens,
  };
}

function snapshotDe(leitura = criarLeitura()) {
  return montarSnapshotFiscalVendaPdv(params, leitura);
}

function evidenciaFiscal(snapshot, overrides = {}) {
  const quantidadeFiscalPorItem = {};
  const consumoGerencialPorItem = {};
  for (const item of snapshot.itens) {
    const itemId = item.itemIdSnapshot;
    quantidadeFiscalPorItem[itemId] =
      (quantidadeFiscalPorItem[itemId] ?? 0) + Number(item.quantidadeFiscal ?? item.quantidade);
    if (Number(item.quantidadeNaoFiscal ?? 0) > 0) {
      consumoGerencialPorItem[itemId] =
        (consumoGerencialPorItem[itemId] ?? 0) + Number(item.quantidadeNaoFiscal);
    }
  }
  return {
    f12AtivoSnapshot: true,
    emitirFiscal: true,
    fiscalStatus: snapshot.fiscalStatus,
    consumoGerencialPorItem,
    quantidadeFiscalPorItem,
    ...overrides,
  };
}

function comporElegivel(snapshot) {
  const fiscal = { ...snapshot, fiscalStatus: "pendente" };
  return comporItensNfceDoSnapshot(fiscal, evidenciaFiscal(fiscal));
}

test("venda exclusivamente com mercadorias elegíveis gera composição modelo 65", () => {
  const snapshot = snapshotDe(criarLeitura({
    venda: { subtotalSnapshot: 10, totalSnapshot: 10, totalPagoSnapshot: 10 },
    itens: [
      criarItem(),
      criarItem({
        id: 52,
        itemIdSnapshot: 13,
        codigoSnapshot: "GRAF-1",
        descricaoSnapshot: "Banner histórico",
        ncmSnapshot: "49111090",
        detalheCalculoSnapshot: { observacao: "pdv:produto_grafico" },
      }),
    ],
  }));
  const composicao = comporElegivel(snapshot);

  assert.equal(composicao.modelo, "65");
  assert.equal(composicao.vendaId, 31);
  assert.equal(composicao.empresaId, 7);
  assert.equal(composicao.fiscalStatus, "pendente");
  assert.equal(composicao.itens.length, 2);
  assert.deepEqual(composicao.itens.map((item) => item.vendaItemId), [51, 52]);
  assert.equal(composicao.itens[0].ncm, "96081000");
  assert.equal(composicao.itens[0].cfop, "5102");
  assert.equal(composicao.itens[0].cst, "00");
  assert.equal(composicao.itens[0].csosn, "102");
  assert.equal(composicao.itens[0].aliquotaPis, 0);
  assert.equal(composicao.itens[1].ncm, "49111090");
  assert.equal(composicao.valores.total, 10);
  assert.equal(composicao.valores.subtotal, 10);
  assert.equal(composicao.valores.totalPago, 10);
  assert.ok(Object.isFrozen(composicao));
  assert.ok(Object.isFrozen(composicao.itens));
  assert.ok(Object.isFrozen(composicao.itens[0]));
});

test("serviço é recusado na composição", () => {
  assert.throws(
    () => snapshotDe(criarLeitura({
      itens: [criarItem({
        naturezaFiscalSnapshot: "servico",
        codigoServicoSnapshot: "13.05",
        ncmSnapshot: null,
        cfopSnapshot: null,
        detalheCalculoSnapshot: { observacao: "pdv:servico_grafico" },
      })],
    })),
    (error) => error instanceof NfceVendaSnapshotError && error.codigo === "SERVICO_GRAFICO",
  );

  const snapshot = snapshotDe();
  const forjado = {
    ...snapshot,
    itens: [{ ...snapshot.itens[0], naturezaFiscal: "servico", codigoServico: "13.05" }],
  };
  assert.throws(
    () => comporElegivel(forjado),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "SERVICO_GRAFICO"
      && error.message.includes("Item 51"),
  );
});

test("item sem NCM recusa a composição", () => {
  assert.throws(
    () => snapshotDe(criarLeitura({ itens: [criarItem({ ncmSnapshot: null })] })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "DADO_FISCAL_AUSENTE"
      && error.message.includes("ncm ausente"),
  );

  const snapshot = snapshotDe();
  const forjado = {
    ...snapshot,
    itens: [{ ...snapshot.itens[0], ncm: " " }],
  };
  assert.throws(
    () => comporElegivel(forjado),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "DADO_FISCAL_AUSENTE"
      && error.message.includes("ncm ausente")
      && error.message.includes("cadastro atual não completa"),
  );
});

test("classificação fiscal ausente recusa a composição", () => {
  assert.throws(
    () => snapshotDe(criarLeitura({
      itens: [criarItem({ naturezaFiscalSnapshot: "indefinida" })],
    })),
    (error) => error instanceof NfceVendaSnapshotError && error.codigo === "ITEM_NAO_MERCADORIA",
  );

  const snapshot = snapshotDe();
  const semNatureza = {
    ...snapshot,
    itens: [{ ...snapshot.itens[0], naturezaFiscal: "indefinida" }],
  };
  assert.throws(
    () => comporElegivel(semNatureza),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "ITEM_NAO_MERCADORIA",
  );

  const semCfop = {
    ...snapshot,
    itens: [{ ...snapshot.itens[0], cfop: "" }],
  };
  assert.throws(
    () => comporElegivel(semCfop),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "DADO_FISCAL_AUSENTE"
      && error.message.includes("cfop ausente"),
  );

  const itemGerencial = {
    ...snapshot,
    itens: [{ ...snapshot.itens[0], fiscalParaPdvSnapshot: false }],
  };
  assert.throws(
    () => comporElegivel(itemGerencial),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL",
  );
});

test("snapshot com campos nulos preserva a ausência e não inventa padrão", () => {
  const snapshot = snapshotDe(criarLeitura({
    itens: [criarItem({
      cstSnapshot: null,
      csosnSnapshot: null,
      origemMercadoriaSnapshot: null,
      cestSnapshot: null,
      aliquotaIcmsSnapshot: null,
      aliquotaPisSnapshot: 0,
      aliquotaCofinsSnapshot: null,
      cstIbsCbsSnapshot: null,
      cClassTribSnapshot: null,
    })],
  }));
  const composicao = comporElegivel(snapshot);

  assert.equal(composicao.itens[0].cst, null);
  assert.equal(composicao.itens[0].csosn, null);
  assert.equal(composicao.itens[0].origemMercadoria, null);
  assert.equal(composicao.itens[0].cest, null);
  assert.equal(composicao.itens[0].aliquotaIcms, null);
  assert.equal(composicao.itens[0].aliquotaPis, 0);
  assert.equal(composicao.itens[0].aliquotaCofins, null);
  assert.equal(composicao.itens[0].cstIbsCbs, null);
  assert.equal(composicao.itens[0].cClassTrib, null);
  assert.equal(composicao.itens[0].ncm, "96081000");
});

test("alteração posterior do cadastro não muda a composição histórica", () => {
  const leitura = criarLeitura();
  const snapshot = snapshotDe(leitura);
  const composicao = comporElegivel(snapshot);
  leitura.itens[0].ncmSnapshot = "00000000";
  leitura.itens[0].cfopSnapshot = "6102";
  leitura.itens[0].cstSnapshot = "90";
  leitura.itens[0].descricaoSnapshot = "Cadastro alterado";

  assert.equal(composicao.itens[0].ncm, "96081000");
  assert.equal(composicao.itens[0].cfop, "5102");
  assert.equal(composicao.itens[0].cst, "00");
  assert.equal(composicao.itens[0].descricao, "Caneta histórica");
});

test("venda de outra empresa é recusada antes da composição", () => {
  assert.throws(
    () => snapshotDe(criarLeitura({ venda: { empresaId: 8 } })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "VENDA_NAO_ENCONTRADA",
  );
});

test("composição não inclui item gerencial fora do snapshot", async () => {
  const snapshot = snapshotDe();
  const composicao = comporElegivel(snapshot);
  const idsSnapshot = snapshot.itens.map((item) => item.vendaItemId);

  assert.deepEqual(composicao.itens.map((item) => item.vendaItemId), idsSnapshot);
  assert.equal(composicao.itens.length, snapshot.itens.length);

  const core = await readFile(new URL("../src/lib/nfce-composicao-core.ts", import.meta.url), "utf8");
  const leitor = await readFile(new URL("../src/lib/nfce-composicao.ts", import.meta.url), "utf8");
  assert.doesNotMatch(core, /materiais|estoqueGerencial|from\(itens\)/);
  assert.doesNotMatch(leitor, /materiais|estoqueGerencial|from\(itens\)/);
  assert.match(leitor, /prepararVendaPdvParaNfce/);
  assert.doesNotMatch(leitor, /itens/);
});
