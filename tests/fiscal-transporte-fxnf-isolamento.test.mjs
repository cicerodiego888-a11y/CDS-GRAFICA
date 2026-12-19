/**
 * CG-FISCAL-TRANSPORTE-02 — Isolamento F×NF (cenários A–H + negativos).
 * Autoridade de regras: CDS Sistemas a7e41a8 (TEF-MIXED-PAYMENT-02).
 * Offline: sem SEFAZ, sem XML builder, sem banco, sem transferência.
 *
 * Adaptação Gráfica: classificação de catálogo explícita obrigatória
 * (catalogoItemFiscalAutorizado / produto_item_fiscal).
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  distribuirItemVenda,
  distribuirItensVendaComValorFiscalEfetivo,
  lerComprometidoExplicito,
  obterFaixaQuantidadeFiscal,
  ratearAjusteComercialFxNF,
  round2,
} from "../src/lib/fiscal-distribuicao-fxnf.ts";
import {
  assertConjuntoFiscalIsolado,
  assertPersistenciaItensAlinhadaAoCabecalho,
  aplicarDistribuicaoNosItensComerciais,
  itemEntraNaDocumentoFiscal,
  resolverParcelasMotorItemPersistencia,
  segregarItensParaDocumentoFiscal,
  somarValorFiscalItens,
} from "../src/lib/fiscal-segregar-documento.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

function itemBase(id, nome, extra = {}) {
  return {
    produto_id: id,
    produto_nome: nome,
    ncm: "19053200",
    produto_ncm: "19053200",
    cfop: "5102",
    csosn: "102",
    origem: 0,
    unidade: "UN",
    quantidade: 1,
    preco_unitario: 1,
    catalogoItemFiscalAutorizado: true,
    ...extra,
  };
}

/** Cenário de referência origem: fiscal R$1,00 + não fiscal R$1,99 */
function cenarioReferencia() {
  const fiscal = itemBase(230, "PRODUTO FISCAL", {
    quantidade: 1,
    quantidade_fiscal: 1,
    quantidade_nao_fiscal: 0,
    preco_unitario: 1,
    subtotal: 1,
    valor_fiscal: 1,
    valor_nao_fiscal: 0,
    catalogoItemFiscalAutorizado: true,
  });
  const naoFiscal = itemBase(159, "PRODUTO NAO FISCAL", {
    quantidade: 1,
    quantidade_fiscal: 0,
    quantidade_nao_fiscal: 1,
    preco_unitario: 1.99,
    subtotal: 1.99,
    valor_fiscal: 0,
    valor_nao_fiscal: 1.99,
    catalogoItemFiscalAutorizado: false,
  });
  return {
    fiscal,
    naoFiscal,
    venda: { total: 2.99, valor_fiscal: 1, valor_nao_fiscal: 1.99, desconto: 0 },
  };
}

function capturar(fn) {
  try {
    fn();
    return null;
  } catch (e) {
    return e;
  }
}

describe("CG-FISCAL-TRANSPORTE-02 — evidências estáticas", () => {
  it("módulos F×NF não importam transferência, TEF nem SQLite", () => {
    const dist = readFileSync(resolve(ROOT, "src/lib/fiscal-distribuicao-fxnf.ts"), "utf8");
    const seg = readFileSync(resolve(ROOT, "src/lib/fiscal-segregar-documento.ts"), "utf8");
    const corpo = dist + "\n" + seg;
    for (const banido of [
      "transferenciaNaoFiscalParaFiscalPdv",
      "pdvTransferenciaNaoFiscalFiscalConfig",
      "prepararEntradasMotorComTransferenciaPdv",
      "TefManager",
      "EstoqueDisponivelService",
      "comprometidoMotorFxNf",
      "better-sqlite3",
      "drizzle-orm",
      "from \"pg\"",
      "from 'pg'",
    ]) {
      assert.equal(corpo.includes(banido), false, `não deve conter ${banido}`);
    }
    assert.match(dist, /comprometidoFiscal/);
    assert.match(dist, /comprometidoNaoFiscal/);
    assert.equal(dist.includes("@ts-nocheck"), false, "não deve usar @ts-nocheck");
    assert.equal(
      /comprometidoFiscal[^;\n]*:\s*0|entrada\.comprometidoFiscal != null \? entrada\.comprometidoFiscal : 0/.test(dist),
      false,
      "não deve defaultar comprometidoFiscal para 0",
    );
  });

  it("não há fallback comercial→fiscal (?? quantidade / valor)", () => {
    const dist = readFileSync(resolve(ROOT, "src/lib/fiscal-distribuicao-fxnf.ts"), "utf8");
    const seg = readFileSync(resolve(ROOT, "src/lib/fiscal-segregar-documento.ts"), "utf8");
    const corpo = dist + "\n" + seg;
    assert.equal(corpo.includes("quantidade_fiscal ??"), false);
    assert.equal(corpo.includes("valor_fiscal ??"), false);
    assert.equal(corpo.includes("quantidade_fiscal != null ? quantidade_fiscal : quantidade"), false);
    assert.equal(corpo.includes("valor_fiscal != null ? valor_fiscal :"), false);
  });
});

describe("CG-FXNF A — venda exclusivamente fiscal", () => {
  it("segrega só o item fiscal e total fiscal = comercial", () => {
    const item = itemBase(10, "SO FISCAL", {
      quantidade_fiscal: 1,
      quantidade_nao_fiscal: 0,
      valor_fiscal: 5.5,
      valor_nao_fiscal: 0,
      preco_unitario: 5.5,
      subtotal: 5.5,
    });
    const seg = segregarItensParaDocumentoFiscal([item]);
    assert.equal(seg.itensFiscais.length, 1);
    assert.equal(seg.itensNaoFiscal.length, 0);
    assert.equal(seg.totalFiscal, 5.5);
    assertConjuntoFiscalIsolado({
      itensFiscais: seg.itensFiscais,
      itensOriginais: [item],
      venda: { valor_fiscal: 5.5, total: 5.5 },
    });
  });
});

describe("CG-FXNF B — venda exclusivamente não fiscal", () => {
  it("não gera conjunto fiscal; assert com cabeçalho fiscal positivo bloqueia", () => {
    const item = itemBase(11, "SO NF", {
      quantidade_fiscal: 0,
      quantidade_nao_fiscal: 1,
      valor_fiscal: 0,
      valor_nao_fiscal: 3.5,
      preco_unitario: 3.5,
      subtotal: 3.5,
      catalogoItemFiscalAutorizado: false,
    });
    const seg = segregarItensParaDocumentoFiscal([item]);
    assert.equal(seg.itensFiscais.length, 0);
    assert.equal(seg.itensNaoFiscal.length, 1);
    assert.equal(itemEntraNaDocumentoFiscal(item), false);

    const err = capturar(() =>
      assertConjuntoFiscalIsolado({
        itensFiscais: [item],
        itensOriginais: [item],
        venda: { valor_fiscal: 3.5 },
      }),
    );
    assert.ok(err);
    assert.equal(err.codigo, "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL");
  });
});

describe("CG-FXNF C — mista 1 fiscal + 1 não fiscal (referência)", () => {
  it("conjunto fiscal contém só o fiscal; totais e isolamento ok", () => {
    const { fiscal, naoFiscal, venda } = cenarioReferencia();
    const seg = segregarItensParaDocumentoFiscal([fiscal, naoFiscal]);
    assert.equal(seg.itensFiscais.length, 1);
    assert.equal(seg.itensFiscais[0].produto_id, 230);
    assert.equal(seg.totalFiscal, 1);
    assert.equal(seg.itensNaoFiscal.length, 1);
    assert.equal(seg.itensNaoFiscal[0].produto_id, 159);

    assertConjuntoFiscalIsolado({
      itensFiscais: seg.itensFiscais,
      itensOriginais: [fiscal, naoFiscal],
      venda,
    });
  });
});

describe("CG-FXNF D — mista vários de cada classificação", () => {
  it("mantém só parcelas fiscais e total fiscal", () => {
    const itens = [
      itemBase(1, "F1", {
        quantidade_fiscal: 1,
        quantidade_nao_fiscal: 0,
        valor_fiscal: 2,
        valor_nao_fiscal: 0,
        subtotal: 2,
      }),
      itemBase(2, "F2", {
        quantidade_fiscal: 2,
        quantidade_nao_fiscal: 0,
        valor_fiscal: 4,
        valor_nao_fiscal: 0,
        quantidade: 2,
        subtotal: 4,
      }),
      itemBase(3, "NF1", {
        quantidade_fiscal: 0,
        quantidade_nao_fiscal: 1,
        valor_fiscal: 0,
        valor_nao_fiscal: 7,
        subtotal: 7,
        preco_unitario: 7,
        catalogoItemFiscalAutorizado: false,
      }),
      itemBase(4, "NF2", {
        quantidade_fiscal: 0,
        quantidade_nao_fiscal: 3,
        valor_fiscal: 0,
        valor_nao_fiscal: 9,
        quantidade: 3,
        subtotal: 9,
        preco_unitario: 3,
        catalogoItemFiscalAutorizado: false,
      }),
    ];
    const seg = segregarItensParaDocumentoFiscal(itens);
    assert.equal(seg.itensFiscais.length, 2);
    assert.equal(seg.itensNaoFiscal.length, 2);
    assert.equal(seg.totalFiscal, 6);
    assertConjuntoFiscalIsolado({
      itensFiscais: seg.itensFiscais,
      itensOriginais: itens,
      venda: { valor_fiscal: 6, total: 22 },
    });
  });
});

describe("CG-FXNF E — inserção direta de não fiscal no conjunto fiscal", () => {
  it("bloqueia fail-closed", () => {
    const { fiscal, naoFiscal, venda } = cenarioReferencia();
    const err = capturar(() =>
      assertConjuntoFiscalIsolado({
        itensFiscais: [fiscal, naoFiscal],
        itensOriginais: [fiscal, naoFiscal],
        venda,
      }),
    );
    assert.ok(err);
    assert.equal(err.codigo, "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL");
  });
});

describe("CG-FXNF F — divergência linhas × cabeçalho / veto catálogo", () => {
  it("itens 100% fiscais com cabeçalho misto bloqueiam (caso 1000007)", () => {
    const p159 = itemBase(159, "HOMOLOG SEM VALOR FISCAL", {
      quantidade: 1,
      quantidade_fiscal: 1,
      quantidade_nao_fiscal: 0,
      valor_fiscal: 1.99,
      valor_nao_fiscal: 0,
      subtotal: 1.99,
      preco_unitario: 1.99,
      catalogoItemFiscalAutorizado: true,
    });
    const p230 = itemBase(230, "PRODUTO FISCAL", {
      quantidade_fiscal: 1,
      quantidade_nao_fiscal: 0,
      valor_fiscal: 1,
      valor_nao_fiscal: 0,
      subtotal: 1,
    });
    const venda = { total: 2.99, valor_fiscal: 1, valor_nao_fiscal: 1.99, desconto: 0 };
    const seg = segregarItensParaDocumentoFiscal([p159, p230]);
    assert.equal(seg.itensFiscais.length, 2);
    assert.equal(somarValorFiscalItens(seg.itensFiscais), 2.99);

    const err = capturar(() =>
      assertConjuntoFiscalIsolado({
        itensFiscais: seg.itensFiscais,
        itensOriginais: [p159, p230],
        venda,
      }),
    );
    assert.ok(err);
    assert.equal(err.codigo, "FISCAL_ITENS_DIVERGEM_CABECALHO");
  });

  it("catálogo produto_item_fiscal=0 veta mesmo com parcela forjada", () => {
    const forjado = itemBase(159, "CATALOGO NF", {
      produto_item_fiscal: 0,
      catalogoItemFiscalAutorizado: false,
      quantidade_fiscal: 1,
      valor_fiscal: 1.99,
      quantidade_nao_fiscal: 0,
      valor_nao_fiscal: 0,
    });
    assert.equal(itemEntraNaDocumentoFiscal(forjado), false);
    const err = capturar(() =>
      assertConjuntoFiscalIsolado({
        itensFiscais: [forjado],
        venda: { valor_fiscal: 1.99 },
      }),
    );
    assert.ok(err);
    assert.equal(err.codigo, "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL");
  });
});

describe("CG-FXNF G — conferência dos totais fiscais", () => {
  it("soma fiscal das linhas = cabeçalho; comercial preservado na venda mista", () => {
    const { fiscal, naoFiscal, venda } = cenarioReferencia();
    const seg = segregarItensParaDocumentoFiscal([fiscal, naoFiscal]);
    assert.equal(seg.totalFiscal, venda.valor_fiscal);
    assert.equal(somarValorFiscalItens(seg.itensFiscais), 1);
    const totalComercial = round2(
      Number(fiscal.subtotal) + Number(naoFiscal.subtotal),
    );
    assert.equal(totalComercial, venda.total);
    assert.equal(
      round2(seg.totalFiscal + Number(venda.valor_nao_fiscal)),
      venda.total,
    );
  });
});

describe("CG-FXNF H — ausência de dados não fiscais no conjunto fiscal", () => {
  it("conjunto fiscal não carrega valor/qtd NF nem produto NF", () => {
    const { fiscal, naoFiscal, venda } = cenarioReferencia();
    const seg = segregarItensParaDocumentoFiscal([fiscal, naoFiscal]);
    assert.equal(seg.itensFiscais.length, 1);
    const f = seg.itensFiscais[0];
    assert.equal(f.produto_id, 230);
    assert.equal(Number(f.valor_nao_fiscal || 0), 0);
    assert.equal(Number(f.quantidade_nao_fiscal || 0), 0);
    assert.ok(!seg.itensFiscais.some((i) => Number(i.produto_id) === 159));
    assert.ok(!seg.itensFiscais.some((i) => Number(i.valor_nao_fiscal || 0) > 0));
    assertConjuntoFiscalIsolado({
      itensFiscais: seg.itensFiscais,
      itensOriginais: [fiscal, naoFiscal],
      venda,
    });
  });
});

describe("CG-FXNF — persistência / anti-promoção comercial→fiscal", () => {
  it("aplicarDistribuicaoNosItensComerciais grava parcelas do Motor", () => {
    const comerciais = [
      { produto_id: 230, quantidade: 1, preco_unitario: 1, subtotal: 1 },
      { produto_id: 159, quantidade: 1, preco_unitario: 1.99, subtotal: 1.99 },
    ];
    const dist = [
      {
        produto_id: 230,
        quantidade_fiscal: 1,
        quantidade_nao_fiscal: 0,
        valor_fiscal: 1,
        valor_nao_fiscal: 0,
      },
      {
        produto_id: 159,
        quantidade_fiscal: 0,
        quantidade_nao_fiscal: 1,
        valor_fiscal: 0,
        valor_nao_fiscal: 1.99,
      },
    ];
    const merged = aplicarDistribuicaoNosItensComerciais(comerciais, dist);
    assert.equal(merged[0].valor_fiscal, 1);
    assert.equal(merged[1].valor_fiscal, 0);
    assert.equal(merged[1].valor_nao_fiscal, 1.99);
    assert.equal(merged[1].item_fiscal, 0);
  });

  it("sem campos do Motor não promove comercial a fiscal", () => {
    const p = resolverParcelasMotorItemPersistencia({
      produto_id: 159,
      quantidade: 1,
      preco_unitario: 1.99,
      subtotal: 1.99,
    });
    assert.equal(p.motorAusente, true);
    assert.equal(p.valor_fiscal, 0);
    assert.equal(p.valor_nao_fiscal, 1.99);
  });

  it("persistência exige alinhamento soma itens × cabeçalho", () => {
    const err = capturar(() =>
      assertPersistenciaItensAlinhadaAoCabecalho(
        [{ produto_id: 230, quantidade: 1, subtotal: 1, preco_unitario: 1 }],
        1,
      ),
    );
    assert.ok(err);
    assert.equal(err.codigo, "ITENS_SEM_PARCELA_MOTOR");

    assertPersistenciaItensAlinhadaAoCabecalho(
      [
        {
          produto_id: 230,
          quantidade: 1,
          subtotal: 1,
          quantidade_fiscal: 1,
          quantidade_nao_fiscal: 0,
          valor_fiscal: 1,
          valor_nao_fiscal: 0,
        },
        {
          produto_id: 159,
          quantidade: 1,
          subtotal: 1.99,
          quantidade_fiscal: 0,
          quantidade_nao_fiscal: 1,
          valor_fiscal: 0,
          valor_nao_fiscal: 1.99,
        },
      ],
      1,
    );
  });
});

describe("CG-FXNF negativos — segregação fail-closed", () => {
  it("campo fiscal ausente (sem parcela Motor) não entra no conjunto", () => {
    const item = itemBase(50, "SEM PARCELA", {
      quantidade: 2,
      preco_unitario: 10,
      subtotal: 20,
      // sem quantidade_fiscal / valor_fiscal
    });
    assert.equal(itemEntraNaDocumentoFiscal(item), false);
    const seg = segregarItensParaDocumentoFiscal([item]);
    assert.equal(seg.itensFiscais.length, 0);
  });

  it("classificação de catálogo ausente bloqueia autorização e assert", () => {
    const item = {
      produto_id: 77,
      quantidade: 1,
      preco_unitario: 5,
      subtotal: 5,
      quantidade_fiscal: 1,
      quantidade_nao_fiscal: 0,
      valor_fiscal: 5,
      valor_nao_fiscal: 0,
      // sem catalogoItemFiscalAutorizado / produto_item_fiscal
    };
    assert.equal(itemEntraNaDocumentoFiscal(item), false);
    const err = capturar(() =>
      assertConjuntoFiscalIsolado({
        itensFiscais: [item],
        venda: { valor_fiscal: 5 },
      }),
    );
    assert.ok(err);
    assert.equal(err.codigo, "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL");
    assert.equal(err.classificacaoAusente, true);
  });

  it("soma das parcelas fiscais diferente do total rejeita", () => {
    const item = itemBase(1, "F", {
      quantidade_fiscal: 1,
      valor_fiscal: 10,
      quantidade_nao_fiscal: 0,
      valor_nao_fiscal: 0,
      subtotal: 10,
    });
    const err = capturar(() =>
      assertConjuntoFiscalIsolado({
        itensFiscais: [item],
        venda: { valor_fiscal: 9.5 },
      }),
    );
    assert.ok(err);
    assert.equal(err.codigo, "FISCAL_ITENS_DIVERGEM_CABECALHO");
  });
});

describe("CG-FXNF negativos — motor distribuição", () => {
  it("quantidade negativa não produz distribuição válida", () => {
    const r = distribuirItemVenda(
      { quantidade: -2, preco_unitario: 10, subtotal: -20 },
      10,
      10,
      true,
      {},
    );
    // Faixa com q negativa: min/max ≤ 0 → parcelas zeradas ou falha
    if (r.sucesso) {
      assert.ok(Number(r.quantidadeFiscal) <= 0);
      assert.ok(Number(r.valorFiscal) <= 0);
    } else {
      assert.equal(r.sucesso, false);
    }
  });

  it("valor/subtotal negativo: partilha da origem clampa linha a ≥0 (sem promover fiscal)", () => {
    // partilharValorLinha (origem): Math.max(0, round2(valorLinha)*100) — não inventa fiscal.
    const r = distribuirItemVenda(
      { quantidade: 1, preco_unitario: -5, subtotal: -5 },
      5,
      5,
      true,
      {},
    );
    assert.equal(r.sucesso, true);
    assert.equal(round2(r.valorFiscal + r.valorNaoFiscal), 0);
    assert.ok(Number(r.valorFiscal) >= 0);
    assert.ok(Number(r.valorNaoFiscal) >= 0);
  });

  it("arredondamento monetário (EPSILON) no líquido F×NF", () => {
    const rateio = ratearAjusteComercialFxNF({
      valorFiscalBruto: 10.005,
      valorNaoFiscalBruto: 5.005,
      desconto: 0.01,
      acrescimo: 0,
    });
    assert.equal(rateio.ajustado, true);
    assert.equal(
      round2(rateio.valorFiscalLiquido + rateio.valorNaoFiscalLiquido),
      rateio.totalLiquido,
    );
    assert.equal(
      rateio.totalLiquido,
      round2(rateio.subtotalBruto - rateio.desconto + rateio.acrescimo),
    );
  });

  it("soma parcelas quantidade = quantidade original; valores = subtotal", () => {
    const item = { quantidade: 5, preco_unitario: 2.5, subtotal: 12.5 };
    const r = distribuirItemVenda(item, 3, 10, true, {});
    assert.equal(r.sucesso, true);
    assert.equal(round2(r.quantidadeFiscal + r.quantidadeNaoFiscal), 5);
    assert.equal(round2(r.valorFiscal + r.valorNaoFiscal), 12.5);
    assert.equal(r.quantidadeFiscal, 3);
    assert.equal(r.quantidadeNaoFiscal, 2);
  });

  it("saldo fiscal insuficiente sem transferência: max = saldoFiscal (sem inventar F)", () => {
    const faixa = obterFaixaQuantidadeFiscal(10, 4, 20, {});
    assert.equal(faixa.sucesso, true);
    assert.equal(faixa.quantidadeFiscalMax, 4);
    assert.equal(faixa.quantidadeFiscalMin, 0);

    const r = distribuirItemVenda(
      { quantidade: 10, preco_unitario: 1, subtotal: 10 },
      4,
      20,
      true,
      {},
    );
    assert.equal(r.sucesso, true);
    assert.equal(r.quantidadeFiscal, 4);
    assert.equal(r.quantidadeNaoFiscal, 6);
    assert.equal(round2(r.valorFiscal + r.valorNaoFiscal), 10);
  });

  it("estoque total insuficiente sem permitirVendaSemEstoque falha (fail-closed)", () => {
    const r = distribuirItemVenda(
      { quantidade: 10, preco_unitario: 1, subtotal: 10 },
      2,
      3,
      true,
      { permitirVendaSemEstoque: false },
    );
    assert.equal(r.sucesso, false);
    assert.match(String(r.mensagem || ""), /Saldo insuficiente/);
  });

  it("preserva total comercial no pipeline com desconto", () => {
    const entradas = [
      {
        item: { produto_id: 1, quantidade: 2, preco_unitario: 10, subtotal: 20 },
        saldoFiscal: 2,
        saldoNaoFiscal: 0,
        controlaEstoque: true,
        itemFiscal: true,
      },
      {
        item: { produto_id: 2, quantidade: 1, preco_unitario: 5, subtotal: 5 },
        saldoFiscal: 0,
        saldoNaoFiscal: 1,
        controlaEstoque: true,
        itemFiscal: false,
      },
    ];
    const out = distribuirItensVendaComValorFiscalEfetivo(entradas, true, {
      desconto: 2.5,
      acrescimo: 0,
      midpAtivo: false,
      pagamentos: [{ forma_pagamento: "dinheiro", valor: 22.5 }],
    });
    assert.equal(out.sucesso, true);
    const bruto = 25;
    const liquidoEsperado = round2(bruto - 2.5);
    assert.equal(out.totalVenda, liquidoEsperado);
    assert.equal(
      round2(Number(out.valorFiscalEfetivo || 0) + Number(out.valorNaoFiscal || 0)),
      liquidoEsperado,
    );
  });
});

describe("CG-FXNF auditoria — comprometido explícito", () => {
  it("lerComprometidoExplicito rejeita ausente/negativo/NaN/Infinity", () => {
    assert.equal(lerComprometidoExplicito(undefined, "comprometidoFiscal").ok, false);
    assert.equal(lerComprometidoExplicito(undefined, "comprometidoFiscal").codigo, "COMPROMETIDO_AUSENTE");
    assert.equal(lerComprometidoExplicito(null, "comprometidoFiscal").codigo, "COMPROMETIDO_AUSENTE");
    assert.equal(lerComprometidoExplicito("", "comprometidoFiscal").codigo, "COMPROMETIDO_AUSENTE");
    assert.equal(lerComprometidoExplicito(-1, "comprometidoFiscal").codigo, "COMPROMETIDO_INVALIDO");
    assert.equal(lerComprometidoExplicito(Number.NaN, "comprometidoFiscal").codigo, "COMPROMETIDO_INVALIDO");
    assert.equal(lerComprometidoExplicito(Number.POSITIVE_INFINITY, "comprometidoFiscal").codigo, "COMPROMETIDO_INVALIDO");
    const ok = lerComprometidoExplicito(0, "comprometidoFiscal");
    assert.equal(ok.ok, true);
    assert.equal(ok.valor, 0);
  });

  it("excedente sem estoque exige comprometido explícito (não presume zero)", () => {
    const r = distribuirItemVenda(
      { quantidade: 10, preco_unitario: 1, subtotal: 10 },
      2,
      3,
      true,
      { permitirVendaSemEstoque: true, itemFiscal: true },
    );
    assert.equal(r.sucesso, false);
    assert.equal(r.codigo, "COMPROMETIDO_AUSENTE");
  });

  it("excedente com comprometidoFiscal=0 explícito permite alocar excedente (matemática origem)", () => {
    const r = distribuirItemVenda(
      { quantidade: 10, preco_unitario: 1, subtotal: 10 },
      2,
      3,
      true,
      {
        permitirVendaSemEstoque: true,
        itemFiscal: true,
        comprometidoFiscal: 0,
        comprometidoNaoFiscal: 0,
      },
    );
    assert.equal(r.sucesso, true);
    assert.equal(r.quantidadeFiscal, 7); // 2 disponíveis + excedente 5 na natureza fiscal
    assert.equal(r.quantidadeNaoFiscal, 3);
    assert.equal(round2(r.valorFiscal + r.valorNaoFiscal), 10);
  });

  it("excedente com comprometido > 0 bloqueia EXCEDENTE_CONSUMIRIA_COMPROMETIDO", () => {
    const r = distribuirItemVenda(
      { quantidade: 10, preco_unitario: 1, subtotal: 10 },
      2,
      3,
      true,
      {
        permitirVendaSemEstoque: true,
        itemFiscal: true,
        comprometidoFiscal: 1.5,
        comprometidoNaoFiscal: 0,
      },
    );
    assert.equal(r.sucesso, false);
    assert.equal(r.codigo, "EXCEDENTE_CONSUMIRIA_COMPROMETIDO");
  });

  it("comprometido inválido no ramo de excedente falha fechado", () => {
    const r = distribuirItemVenda(
      { quantidade: 10, preco_unitario: 1, subtotal: 10 },
      2,
      3,
      true,
      {
        permitirVendaSemEstoque: true,
        itemFiscal: true,
        comprometidoFiscal: -0.01,
      },
    );
    assert.equal(r.sucesso, false);
    assert.equal(r.codigo, "COMPROMETIDO_INVALIDO");
  });
});
