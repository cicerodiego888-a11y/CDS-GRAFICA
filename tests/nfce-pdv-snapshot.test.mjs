import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  montarSnapshotFiscalVendaPdv,
  NfceVendaSnapshotError,
  prepararSnapshotFiscalVendaPdv,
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

test("venda PDV confirmada e elegível pode ser preparada", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(params, criarLeitura());

  assert.equal(snapshot.vendaId, 31);
  assert.equal(snapshot.empresaId, 7);
  assert.equal(snapshot.origem, "pdv");
  assert.equal(snapshot.statusVenda, "confirmada");
  assert.equal(snapshot.fiscalStatus, "nao_emitido");
  assert.equal(snapshot.clienteNome, "Consumidor");
  assert.equal(snapshot.valores.total, 5);
  assert.deepEqual(snapshot.emitente, {
    razaoSocial: null,
    nomeFantasia: null,
    cnpj: null,
    inscricaoEstadual: null,
    inscricaoMunicipal: null,
    cep: null,
    endereco: null,
    numero: null,
    bairro: null,
    cidade: null,
    uf: null,
    codigoMunicipioIbge: null,
    regimeTributario: null,
  });
  assert.deepEqual(snapshot.itens[0], {
    vendaItemId: 51,
    itemIdSnapshot: 12,
    codigo: "PAP-1",
    descricao: "Caneta histórica",
    quantidade: 2,
    largura: null,
    altura: null,
    unidadeComercial: "un",
    precoUnitario: 2.5,
    desconto: 0,
    total: 5,
    ncm: "96081000",
    cfop: "5102",
    codigoServico: null,
    naturezaFiscal: "mercadoria",
    fiscalParaPdvSnapshot: true,
    quantidadeFiscal: 2,
    quantidadeNaoFiscal: 0,
    valorFiscal: 5,
    valorNaoFiscal: 0,
    parcelaPersistida: false,
    cst: null,
    csosn: null,
    origemMercadoria: null,
    cest: null,
    aliquotaIcms: null,
    aliquotaPis: null,
    aliquotaCofins: null,
    cstIbsCbs: null,
    cClassTrib: null,
  });
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot.itens));
  assert.ok(Object.isFrozen(snapshot.itens[0]));
});

test("venda com pedido nulo é aceita quando os demais requisitos forem atendidos", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(
    params,
    criarLeitura({ venda: { pedidoId: null } }),
  );
  assert.equal(snapshot.pedidoId, null);
  assert.equal(snapshot.itens.length, 1);
});

test("venda não confirmada é recusada", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({ venda: { statusVenda: "aberta" } })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "VENDA_NAO_CONFIRMADA"
      && error.message.includes("aberta"),
  );
});

test("venda de outra empresa é recusada", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({ venda: { empresaId: 8 } })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "VENDA_NAO_ENCONTRADA",
  );
});

test("origem diferente de PDV é recusada", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(
      params,
      criarLeitura({ venda: { origem: "importacao_manual" } }),
    ),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "ORIGEM_INVALIDA"
      && error.message.includes("importacao_manual"),
  );
});

test("serviço gráfico é recusado", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({
      itens: [criarItem({
        naturezaFiscalSnapshot: "servico",
        codigoServicoSnapshot: "13.05",
        ncmSnapshot: null,
        cfopSnapshot: null,
        detalheCalculoSnapshot: { observacao: "pdv:servico_grafico" },
      })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "SERVICO_GRAFICO"
      && error.message.includes("item 51")
      && error.message.includes("recusada integralmente"),
  );
});

test("venda mista com mercadoria e serviço é recusada integralmente", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({
      itens: [
        criarItem(),
        criarItem({
          id: 52,
          itemIdSnapshot: 13,
          descricaoSnapshot: "Arte",
          naturezaFiscalSnapshot: "servico",
          detalheCalculoSnapshot: { observacao: "pdv:servico_grafico" },
        }),
      ],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "VENDA_NAO_ELEGIVEL"
      && error.message.includes("item 52")
      && error.message.includes("recusada integralmente"),
  );
});

test("item sem natureza de mercadoria é recusado", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({
      itens: [criarItem({
        naturezaFiscalSnapshot: "indefinida",
        detalheCalculoSnapshot: { observacao: "pdv:produto_comercial" },
      })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "ITEM_NAO_MERCADORIA"
      && error.message.includes("indefinida"),
  );
});

test("item sem NCM é recusado", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({
      itens: [criarItem({ ncmSnapshot: null })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "DADO_FISCAL_AUSENTE"
      && error.message.includes("item 51: ncm ausente"),
  );
});

test("campo fiscal obrigatório ausente é identificado sem preenchimento automático", () => {
  const cadastroAtual = { ncm: "99999999", cfop: "5101", cst: "00" };
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({
      itens: [criarItem({ cfopSnapshot: " " })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "DADO_FISCAL_AUSENTE"
      && error.message.includes("item 51: cfop ausente")
      && error.message.includes("recusada integralmente"),
  );
  assert.deepEqual(cadastroAtual, { ncm: "99999999", cfop: "5101", cst: "00" });
});

test("alteração posterior do cadastro não modifica o snapshot histórico utilizado", () => {
  const leitura = criarLeitura();
  const snapshot = montarSnapshotFiscalVendaPdv(params, leitura);
  leitura.itens[0].ncmSnapshot = "00000000";
  leitura.itens[0].cfopSnapshot = "6102";
  leitura.itens[0].descricaoSnapshot = "Cadastro alterado";

  assert.equal(snapshot.itens[0].ncm, "96081000");
  assert.equal(snapshot.itens[0].cfop, "5102");
  assert.equal(snapshot.itens[0].fiscalParaPdvSnapshot, true);
  assert.equal(snapshot.itens[0].descricao, "Caneta histórica");
});

test("venda mista compõe apenas os itens fiscais registrados no snapshot", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(params, criarLeitura({
    itens: [
      criarItem(),
      criarItem({
        id: 52,
        itemIdSnapshot: 13,
        codigoSnapshot: "GER-1",
        naturezaFiscalSnapshot: "servico",
        fiscalParaPdvSnapshot: false,
        ncmSnapshot: null,
        cfopSnapshot: null,
        detalheCalculoSnapshot: { observacao: "pdv:produto_comercial" },
      }),
    ],
  }));
  assert.deepEqual(snapshot.itens.map((item) => item.codigo), ["PAP-1"]);
});

test("tratamento fiscal nulo no snapshot bloqueia composição sem fallback", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(params, criarLeitura({
      itens: [criarItem({ fiscalParaPdvSnapshot: null })],
    })),
    (error) => error instanceof NfceVendaSnapshotError
      && error.codigo === "TRATAMENTO_FISCAL_NAO_CONFIGURADO"
      && error.message.includes("tratamento fiscal no PDV"),
  );
});

test("preparação não recebe escritor comercial e não altera a leitura histórica", async () => {
  const leitura = criarLeitura();
  const antes = structuredClone(leitura);
  const snapshot = await prepararSnapshotFiscalVendaPdv(params, async () => leitura);

  assert.equal(snapshot.fiscalStatus, "nao_emitido");
  assert.deepEqual(leitura, antes);
});

test("preparação antiga continua elegível com campos tributários nulos", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(params, criarLeitura());
  assert.equal(snapshot.itens[0].cst, null);
  assert.equal(snapshot.itens[0].csosn, null);
  assert.equal(snapshot.itens[0].aliquotaIcms, null);
  assert.equal(snapshot.itens[0].ncm, "96081000");
});

test("leitura devolve emitente e regime históricos, inclusive nulos, sem completar", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(params, criarLeitura({
    venda: {
      emitenteRazaoSocialSnapshot: "Grafica Historica",
      emitenteNomeFantasiaSnapshot: null,
      emitenteCnpjSnapshot: "11222333000181",
      emitenteInscricaoEstadualSnapshot: "123",
      emitenteInscricaoMunicipalSnapshot: null,
      emitenteCepSnapshot: "01001000",
      emitenteEnderecoSnapshot: "Rua A",
      emitenteNumeroSnapshot: "10",
      emitenteBairroSnapshot: "Centro",
      emitenteCidadeSnapshot: "Sao Paulo",
      emitenteUfSnapshot: "SP",
      emitenteCodigoMunicipioIbgeSnapshot: "3550308",
      regimeTributarioSnapshot: "lucro_real",
    },
  }));
  assert.equal(snapshot.emitente.razaoSocial, "Grafica Historica");
  assert.equal(snapshot.emitente.nomeFantasia, null);
  assert.equal(snapshot.emitente.inscricaoMunicipal, null);
  assert.equal(snapshot.emitente.regimeTributario, "lucro_real");
  assert.equal(snapshot.emitente.cnpj, "11222333000181");
});

test("preparação preserva alíquota zero e não exige os novos campos", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(params, criarLeitura({
    itens: [criarItem({
      cstSnapshot: null,
      csosnSnapshot: "102",
      origemMercadoriaSnapshot: "0",
      cestSnapshot: null,
      aliquotaIcmsSnapshot: 0,
      aliquotaPisSnapshot: 0,
      aliquotaCofinsSnapshot: null,
      cstIbsCbsSnapshot: null,
      cClassTribSnapshot: null,
    })],
  }));
  assert.equal(snapshot.itens[0].csosn, "102");
  assert.equal(snapshot.itens[0].origemMercadoria, "0");
  assert.equal(snapshot.itens[0].aliquotaIcms, 0);
  assert.equal(snapshot.itens[0].aliquotaPis, 0);
  assert.equal(snapshot.itens[0].aliquotaCofins, null);
  assert.equal(snapshot.itens[0].cst, null);
});

test("leitor PDV consulta venda e itens históricos sem pedido nem cadastro atual", async () => {
  const source = await readFile(
    new URL("../src/lib/nfce-venda-snapshot.ts", import.meta.url),
    "utf8",
  );
  const leitorPdv = source.slice(source.indexOf("async function lerSnapshotFiscalVendaPdv"));

  assert.match(leitorPdv, /eq\(vendas\.empresaId, empresaId\)/);
  assert.match(leitorPdv, /\.from\(vendaItens\)/);
  assert.match(leitorPdv, /READ ONLY/);
  assert.doesNotMatch(leitorPdv, /\.(?:from|innerJoin|leftJoin)\(itens\b/);
  assert.doesNotMatch(leitorPdv, /\.(?:from|innerJoin|leftJoin)\(pedidos\b/);
  assert.doesNotMatch(leitorPdv, /\.(?:from|innerJoin|leftJoin)\(clientes\b/);
  assert.doesNotMatch(leitorPdv, /\.(?:from|innerJoin|leftJoin)\(pedidoItens\b/);
  assert.doesNotMatch(leitorPdv, /\.(?:from|innerJoin|leftJoin)\(empresas\b/);
  assert.match(leitorPdv, /emitenteRazaoSocialSnapshot: vendas\.emitenteRazaoSocialSnapshot/);
  assert.match(leitorPdv, /regimeTributarioSnapshot: vendas\.regimeTributarioSnapshot/);
});
