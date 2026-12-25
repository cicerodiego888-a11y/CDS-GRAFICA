/**
 * CG-PRODUTO-01 — estoque inicial fiscal/gerencial e parcelas por item.
 * Testes de domínio puros + estáticos; não tocam o banco oficial nem a SEFAZ.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  checarPermissaoEstoqueInicial,
  ErroEstoqueInicial,
  lerQuantidadeEstoqueInicial,
  registrarEstoqueInicialCatalogo,
  totalEstoqueInicial,
} from "../src/lib/estoque-inicial.ts";
import {
  alocarQuantidadeFiscalPorLinha,
  calcularParcelaItemVenda,
  somarValorFiscalParcelas,
} from "../src/lib/pdv-parcelas.ts";
import { validarElegibilidadeFiscalComposicao } from "../src/lib/nfce-elegibilidade-composicao-core.ts";
import {
  montarSnapshotFiscalVendaPdv,
  NfceVendaSnapshotError,
} from "../src/lib/nfce-venda-snapshot-core.ts";
import { comporItensNfceDoSnapshot } from "../src/lib/nfce-composicao-core.ts";

const root = process.cwd();
const ler = (rel) => readFile(`${root}/${rel}`, "utf8");

// ---------------------------------------------------------------------------
// Repositório em memória do estoque inicial (dois ledgers independentes)
// ---------------------------------------------------------------------------
class RepoMemoria {
  constructor() {
    this.saldos = new Map();
    this.movimentos = [];
    this.prox = 1;
  }
  chave(ledger, empresaId, identidade) {
    return `${ledger}|${empresaId}|${identidade.materialId ?? ""}|${identidade.itemId ?? ""}`;
  }
  async travarSaldo(ledger, empresaId, identidade) {
    return this.saldos.get(this.chave(ledger, empresaId, identidade)) ?? null;
  }
  async criarSaldo(ledger, dados) {
    const saldo = {
      id: this.prox++,
      empresaId: dados.empresaId,
      saldo: dados.saldo,
      saldoReservado: "0.0000",
      custoMedio: dados.custoMedio,
    };
    this.saldos.set(this.chave(ledger, dados.empresaId, dados.identidade), saldo);
    return saldo;
  }
  async salvarSaldo(ledger, saldo) {
    for (const [k, atual] of this.saldos) {
      if (atual.id === saldo.id) this.saldos.set(k, { ...atual, saldo: saldo.saldo });
    }
  }
  async buscarMovimentoPorChave(ledger, empresaId, chave) {
    const achado = this.movimentos.find(
      (m) => m.ledger === ledger && m.empresaId === empresaId && m.chaveIdempotencia === chave,
    );
    return achado
      ? {
          id: achado.id,
          chaveIdempotencia: achado.chaveIdempotencia,
          payloadCanonico: achado.payloadCanonico,
          saldoApos: achado.saldoApos,
        }
      : null;
  }
  async criarMovimento(ledger, mov) {
    const id = this.prox++;
    this.movimentos.push({ ledger, id, ...mov });
    return {
      id,
      chaveIdempotencia: mov.chaveIdempotencia,
      payloadCanonico: mov.payloadCanonico,
      saldoApos: mov.saldoApos,
    };
  }
  comTransacao(acao) {
    return acao(this);
  }
}

const SESSAO = { empresaId: 1, usuarioId: 7, permissoes: ["estoque.movimentar", "estoque.ajustar"] };
const ALVO_ITEM = { tipo: "item", itemId: 10, produtoRevenda: true };
const ALVO_GRAFICO = { tipo: "item", itemId: 11, produtoRevenda: false };
const ALVO_INSUMO = { tipo: "material", materialId: 5 };

function registrar(repo, entrada, sessao = SESSAO) {
  return registrarEstoqueInicialCatalogo(repo, sessao, entrada);
}

// ---------------------------------------------------------------------------
// 1–4. Estoque inicial: combinações de saldos
// ---------------------------------------------------------------------------
test("estoque inicial somente fiscal gera entrada só no ledger fiscal", async () => {
  const repo = new RepoMemoria();
  const r = await registrar(repo, { alvo: ALVO_ITEM, fiscal: "100", gerencial: "0", modo: "inicial" });
  assert.equal(r.fiscal.saldoApos, "100.0000");
  assert.equal(r.gerencial, null);
  assert.equal(repo.movimentos.length, 1);
  assert.equal(repo.movimentos[0].ledger, "fiscal");
  assert.equal(repo.movimentos[0].tipoMovimento, "entrada");
  assert.equal(repo.movimentos[0].quantidade, "100.0000");
  assert.equal(repo.movimentos[0].saldoAnterior, "0.0000");
  assert.equal(repo.movimentos[0].saldoApos, "100.0000");
});

test("estoque inicial somente gerencial gera entrada só no ledger gerencial", async () => {
  const repo = new RepoMemoria();
  const r = await registrar(repo, { alvo: ALVO_ITEM, fiscal: "0", gerencial: "200", modo: "inicial" });
  assert.equal(r.fiscal, null);
  assert.equal(r.gerencial.saldoApos, "200.0000");
  assert.equal(repo.movimentos.length, 1);
  assert.equal(repo.movimentos[0].ledger, "gerencial");
  assert.equal(repo.movimentos[0].identidade.grupoCatalogo, "produto_comercial");
});

test("estoque inicial com os dois saldos mantém os livros independentes", async () => {
  const repo = new RepoMemoria();
  const r = await registrar(repo, { alvo: ALVO_ITEM, fiscal: "50", gerencial: "80", modo: "inicial" });
  assert.equal(r.fiscal.saldoApos, "50.0000");
  assert.equal(r.gerencial.saldoApos, "80.0000");
  assert.equal(repo.movimentos.length, 2);
  const fiscal = repo.movimentos.find((m) => m.ledger === "fiscal");
  const gerencial = repo.movimentos.find((m) => m.ledger === "gerencial");
  assert.notEqual(fiscal.chaveIdempotencia, gerencial.chaveIdempotencia);
});

test("estoque inicial com ambos zerados não grava saldo nem movimento", async () => {
  const repo = new RepoMemoria();
  const r = await registrar(repo, { alvo: ALVO_ITEM, fiscal: "", gerencial: "0", modo: "inicial" });
  assert.deepEqual(r, { fiscal: null, gerencial: null });
  assert.equal(repo.movimentos.length, 0);
  assert.equal(repo.saldos.size, 0);
});

// ---------------------------------------------------------------------------
// 5–7. Validação de quantidades
// ---------------------------------------------------------------------------
test("quantidade fracionada respeita 4 casas quando a unidade permite", async () => {
  const repo = new RepoMemoria();
  const r = await registrar(repo, { alvo: ALVO_INSUMO, fiscal: "2.5", gerencial: "0.125", modo: "inicial" });
  assert.equal(r.fiscal.saldoApos, "2.5000");
  assert.equal(r.gerencial.saldoApos, "0.1250");
});

test("quantidade negativa, lixo e mais de 4 casas são rejeitados", () => {
  assert.throws(() => lerQuantidadeEstoqueInicial("-1", "fiscal"), ErroEstoqueInicial);
  assert.throws(() => lerQuantidadeEstoqueInicial("abc", "fiscal"), ErroEstoqueInicial);
  assert.throws(() => lerQuantidadeEstoqueInicial("1.12345", "fiscal"), ErroEstoqueInicial);
  assert.equal(lerQuantidadeEstoqueInicial("", "fiscal"), BigInt(0));
  assert.equal(lerQuantidadeEstoqueInicial("1,5", "fiscal"), BigInt(15000));
});

test("total calculado é apenas informativo e soma os dois saldos", () => {
  const fiscal = lerQuantidadeEstoqueInicial("50", "f");
  const gerencial = lerQuantidadeEstoqueInicial("80", "g");
  assert.equal(totalEstoqueInicial(fiscal, gerencial), "130.0000");
  assert.equal(totalEstoqueInicial(BigInt(0), lerQuantidadeEstoqueInicial("200", "g")), "200.0000");
});

// ---------------------------------------------------------------------------
// 8–9. Persistência e histórico
// ---------------------------------------------------------------------------
test("movimentos iniciais registram operador, data implícita, motivo e saldos", async () => {
  const repo = new RepoMemoria();
  await registrar(repo, {
    alvo: ALVO_ITEM,
    fiscal: "10",
    gerencial: "5",
    modo: "inicial",
  });
  assert.equal(repo.movimentos.length, 2);
  for (const m of repo.movimentos) {
    assert.equal(m.usuarioId, 7);
    assert.equal(m.empresaId, 1);
    assert.equal(m.motivo, "Estoque inicial informado no cadastro");
    assert.match(m.chaveIdempotencia, /^cg-estoque-inicial:1:item:10:(fiscal|gerencial)$/);
    assert.ok(m.criadoEm === undefined); // timestamp é responsabilidade do banco
  }
});

test("reenvio da inclusão não duplica o estoque inicial", async () => {
  const repo = new RepoMemoria();
  const entrada = { alvo: ALVO_ITEM, fiscal: "100", gerencial: "40", modo: "inicial" };
  const r1 = await registrar(repo, entrada);
  const r2 = await registrar(repo, entrada);
  assert.equal(r1.fiscal.repetido, false);
  assert.equal(r2.fiscal.repetido, true);
  assert.equal(r2.gerencial.repetido, true);
  assert.equal(repo.movimentos.length, 2);
  const saldoFiscal = await repo.travarSaldo("fiscal", 1, {
    tipoEstoque: "produto_acabado", grupoCatalogo: "produto_comercial", materialId: null, itemId: 10,
  });
  assert.equal(saldoFiscal.saldo, "100.0000");
});

// ---------------------------------------------------------------------------
// 10. Edição = ajuste com histórico, nunca sobrescrita silenciosa
// ---------------------------------------------------------------------------
test("edição gera movimento de ajuste com delta, motivo e operador", async () => {
  const repo = new RepoMemoria();
  await registrar(repo, { alvo: ALVO_ITEM, fiscal: "100", gerencial: "50", modo: "inicial" });
  const r = await registrar(repo, {
    alvo: ALVO_ITEM,
    fiscal: "120",
    gerencial: "30",
    modo: "ajuste",
    motivo: "Acerto de inventário",
  });
  const movFiscal = repo.movimentos.find((m) => m.ledger === "fiscal" && m.tipoMovimento === "ajuste");
  const movGerencial = repo.movimentos.find((m) => m.ledger === "gerencial" && m.tipoMovimento === "ajuste");
  assert.equal(movFiscal.quantidade, "20.0000");
  assert.equal(movFiscal.saldoAnterior, "100.0000");
  assert.equal(movFiscal.saldoApos, "120.0000");
  assert.equal(movFiscal.motivo, "Acerto de inventário");
  assert.equal(movGerencial.quantidade, "20.0000"); // |30 - 50|
  assert.equal(movGerencial.saldoApos, "30.0000");
  assert.equal(repo.movimentos.length, 4); // 2 iniciais + 2 ajustes
});

test("edição sem diferença não gera movimento nem exige estoque.ajustar", async () => {
  const repo = new RepoMemoria();
  await registrar(repo, { alvo: ALVO_ITEM, fiscal: "100", gerencial: "0", modo: "inicial" });
  const antes = repo.movimentos.length;
  const r = await registrar(repo, { alvo: ALVO_ITEM, fiscal: "100", gerencial: "0", modo: "ajuste" }, {
    empresaId: 1, usuarioId: 7, permissoes: [], // sem estoque.ajustar
  });
  assert.deepEqual(r, { fiscal: null, gerencial: null });
  assert.equal(repo.movimentos.length, antes);
});

test("edição que zera o saldo gera ajuste negativo sem transferência", async () => {
  const repo = new RepoMemoria();
  await registrar(repo, { alvo: ALVO_ITEM, fiscal: "10", gerencial: "7", modo: "inicial" });
  const r = await registrar(repo, { alvo: ALVO_ITEM, fiscal: "0", gerencial: "7", modo: "ajuste" });
  assert.equal(r.fiscal.saldoApos, "0.0000");
  assert.equal(r.gerencial, null); // gerencial não mudou
  const mov = repo.movimentos.find((m) => m.ledger === "fiscal" && m.tipoMovimento === "ajuste");
  assert.equal(mov.quantidade, "10.0000");
  assert.equal(mov.saldoApos, "0.0000");
});

// ---------------------------------------------------------------------------
// Permissões
// ---------------------------------------------------------------------------
test("estoque inicial > 0 exige estoque.movimentar; ajuste com delta exige estoque.ajustar", async () => {
  const repo = new RepoMemoria();
  await assert.rejects(
    () => registrar(repo, { alvo: ALVO_ITEM, fiscal: "5", gerencial: "0", modo: "inicial" }, {
      empresaId: 1, usuarioId: 7, permissoes: ["catalogo.criar"],
    }),
    (e) => e instanceof ErroEstoqueInicial && e.codigo === "PERMISSAO_NEGADA",
  );
  checarPermissaoEstoqueInicial(
    { empresaId: 1, usuarioId: 7, permissoes: ["estoque.movimentar"] },
    { modo: "inicial", fiscalQtd: BigInt(0), gerencialQtd: BigInt(0) },
  ); // sem quantidade → sem exigência extra
  assert.throws(
    () => checarPermissaoEstoqueInicial(
      { empresaId: 1, usuarioId: 7, permissoes: [] },
      { modo: "ajuste", fiscalQtd: BigInt(20000), gerencialQtd: BigInt(0), saldoAtualFiscal: "1.0000" },
    ),
    (e) => e.codigo === "PERMISSAO_NEGADA",
  );
});

test("ajuste não pode deixar saldo abaixo do reservado", async () => {
  const repo = new RepoMemoria();
  await registrar(repo, { alvo: ALVO_ITEM, fiscal: "10", gerencial: "0", modo: "inicial" });
  // simula reserva: saldo 10, reservado 4
  const saldo = await repo.travarSaldo("fiscal", 1, {
    tipoEstoque: "produto_acabado", grupoCatalogo: "produto_comercial", materialId: null, itemId: 10,
  });
  for (const [k, v] of repo.saldos) {
    if (v.id === saldo.id) repo.saldos.set(k, { ...v, saldoReservado: "4.0000" });
  }
  await assert.rejects(
    () => registrar(repo, { alvo: ALVO_ITEM, fiscal: "2", gerencial: "0", modo: "ajuste" }),
    (e) => e.codigo === "SALDO_ABAIXO_RESERVADO",
  );
});

// ---------------------------------------------------------------------------
// 11. Insumo permanece material de produção, nunca vendável no PDV
// ---------------------------------------------------------------------------
test("insumo grava nos ledgers como materia_prima/insumo e não entra no carrinho PDV", async () => {
  const repo = new RepoMemoria();
  const r = await registrar(repo, { alvo: ALVO_INSUMO, fiscal: "30", gerencial: "12", modo: "inicial" });
  assert.equal(r.fiscal.saldoApos, "30.0000");
  assert.equal(r.gerencial.saldoApos, "12.0000");
  const mov = repo.movimentos[0];
  assert.equal(mov.identidade.tipoEstoque, "materia_prima");
  assert.equal(mov.identidade.grupoCatalogo, "insumo");
  assert.equal(mov.identidade.materialId, 5);
  const carrinho = await ler("src/lib/pdv-carrinho.ts");
  assert.match(carrinho, /ORIGEM_INVALIDA/);
  assert.doesNotMatch(carrinho, /materiais/);
});

// ---------------------------------------------------------------------------
// Parcelas por item — cenários 1–9 da venda mista
// ---------------------------------------------------------------------------
test("parcela 3 fiscais + 2 gerenciais de 5 unidades", () => {
  const p = calcularParcelaItemVenda("5", "3", "50.00");
  assert.deepEqual(p, {
    quantidadeFiscal: "3.0000",
    quantidadeNaoFiscal: "2.0000",
    valorFiscal: "30.00",
    valorNaoFiscal: "20.00",
  });
});

test("parcela 2 fiscais + 3 gerenciais de 5 unidades", () => {
  const p = calcularParcelaItemVenda("5", "2", "50.00");
  assert.equal(p.quantidadeFiscal, "2.0000");
  assert.equal(p.quantidadeNaoFiscal, "3.0000");
  assert.equal(p.valorFiscal, "20.00");
  assert.equal(p.valorNaoFiscal, "30.00");
});

test("item exclusivamente fiscal e exclusivamente gerencial", () => {
  const fiscal = calcularParcelaItemVenda("4", "4", "10.00");
  assert.equal(fiscal.valorFiscal, "10.00");
  assert.equal(fiscal.valorNaoFiscal, "0.00");
  const gerencial = calcularParcelaItemVenda("4", "0", "10.00");
  assert.equal(gerencial.valorFiscal, "0.00");
  assert.equal(gerencial.valorNaoFiscal, "10.00");
});

test("rateio fracionário preserva soma exata em centavos", () => {
  const p = calcularParcelaItemVenda("3", "1", "10.00");
  assert.equal(Number(p.valorFiscal) + Number(p.valorNaoFiscal), 10);
  assert.equal(p.quantidadeFiscal, "1.0000");
  // quantidade fiscal fora da faixa é rejeitada
  assert.throws(() => calcularParcelaItemVenda("3", "4", "10.00"), /fora da faixa/);
  assert.throws(() => calcularParcelaItemVenda("3", "-1", "10.00"), /inválida|fora da faixa/);
});

test("alocação por produto distribui a parcela fiscal entre linhas repetidas", () => {
  const linhas = [
    { produtoId: 1, quantidade: "3" },
    { produtoId: 2, quantidade: "2" },
    { produtoId: 1, quantidade: "2" },
  ];
  const fiscalPorProduto = new Map([[1, BigInt(40000)], [2, BigInt(20000)]]); // 4 e 2
  const alocacao = alocarQuantidadeFiscalPorLinha(linhas, fiscalPorProduto);
  // produto 1: qtd total 5, fiscal 4 → primeira linha 3, segunda 1
  assert.equal(alocacao.get(0), "3.0000");
  assert.equal(alocacao.get(2), "1.0000");
  assert.equal(alocacao.get(1), "2.0000");
});

test("soma das parcelas de valor fiscal é exata", () => {
  const parcelas = [
    calcularParcelaItemVenda("5", "3", "50.00"),
    calcularParcelaItemVenda("2", "0", "7.50"),
    calcularParcelaItemVenda("1", "1", "0.99"),
  ];
  assert.equal(somarValorFiscalParcelas(parcelas).toString(), "3099"); // 30.00 + 0.99 = 30.99
});

// ---------------------------------------------------------------------------
// Snapshot + composição fiscal com parcela parcial (cenários 10–11)
// ---------------------------------------------------------------------------
const paramsSnapshot = { empresaId: 7, vendaId: 31 };

function criarItemSnapshot(overrides = {}) {
  return {
    id: 51,
    itemIdSnapshot: 12,
    codigoSnapshot: "PAP-1",
    descricaoSnapshot: "Caderno",
    quantidadeSnapshot: 5,
    larguraSnapshot: null,
    alturaSnapshot: null,
    unidadeComercialSnapshot: "un",
    precoUnitarioSnapshot: 10,
    descontoSnapshot: 0,
    totalSnapshot: 50,
    ncmSnapshot: "48201000",
    cfopSnapshot: "5102",
    codigoServicoSnapshot: null,
    naturezaFiscalSnapshot: "mercadoria",
    fiscalParaPdvSnapshot: true,
    cstSnapshot: "00",
    csosnSnapshot: "102",
    origemMercadoriaSnapshot: "0",
    cestSnapshot: null,
    aliquotaIcmsSnapshot: null,
    aliquotaPisSnapshot: null,
    aliquotaCofinsSnapshot: null,
    cstIbsCbsSnapshot: null,
    cClassTribSnapshot: null,
    detalheCalculoSnapshot: { observacao: "pdv:produto_comercial" },
    ...overrides,
  };
}

function criarLeitura(itens, venda = {}) {
  return {
    venda: {
      id: 31, empresaId: 7, numeroVenda: 14, pedidoId: null, clienteId: 9,
      origem: "pdv", statusVenda: "confirmada", fiscalStatus: "pendente",
      clienteNomeSnapshot: "Consumidor", clienteDocumentoSnapshot: null,
      subtotalSnapshot: 50, descontoSnapshot: 0, acrescimoSnapshot: 0,
      totalSnapshot: 50, totalPagoSnapshot: 50, ...venda,
    },
    itens,
  };
}

const parcelaMista = {
  quantidadeFiscal: "3.0000",
  quantidadeNaoFiscal: "2.0000",
  valorFiscal: "30.00",
  valorNaoFiscal: "20.00",
};

test("item misto: snapshot carrega a parcela e composição emite só a parte fiscal", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(
    paramsSnapshot,
    criarLeitura([criarItemSnapshot({ detalheCalculoSnapshot: { observacao: "pdv:produto_comercial", parcelaVenda: parcelaMista } })]),
  );
  assert.equal(snapshot.itens.length, 1);
  const item = snapshot.itens[0];
  assert.equal(item.parcelaPersistida, true);
  assert.equal(item.quantidadeFiscal, 3);
  assert.equal(item.quantidadeNaoFiscal, 2);
  assert.equal(item.valorFiscal, 30);
  assert.equal(item.valorNaoFiscal, 20);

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
  assert.equal(composicao.itens.length, 1);
  assert.equal(composicao.itens[0].quantidade, 3);
  assert.equal(composicao.itens[0].total, 30);
  assert.equal(composicao.itens[0].precoUnitario, 10);
  assert.equal(composicao.valores.total, 30);
  assert.equal(composicao.valores.subtotal, 30);
  assert.equal(composicao.valores.totalPago, 30);
  assert.notEqual(composicao.valores.total, 50);
});

test("item 100% gerencial não compõe o documento fiscal", () => {
  // Nenhum item com parcela fiscal → o snapshot não produz conjunto fiscal.
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(
      paramsSnapshot,
      criarLeitura([
        criarItemSnapshot({
          detalheCalculoSnapshot: {
            observacao: "pdv:produto_comercial",
            parcelaVenda: { quantidadeFiscal: "0.0000", quantidadeNaoFiscal: "5.0000", valorFiscal: "0.00", valorNaoFiscal: "50.00" },
          },
        }),
      ]),
    ),
    (e) => e instanceof NfceVendaSnapshotError && e.codigo === "SEM_ITENS",
  );
});

test("divergência entre parcelas e movimentos/cabeçalho bloqueia a composição", () => {
  const snapshot = montarSnapshotFiscalVendaPdv(
    paramsSnapshot,
    criarLeitura([criarItemSnapshot({ detalheCalculoSnapshot: { observacao: "pdv:produto_comercial", parcelaVenda: parcelaMista } })]),
  );
  const base = {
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
  // movimento fiscal divergente da parcela
  assert.throws(
    () => validarElegibilidadeFiscalComposicao(snapshot, { ...base, quantidadeFiscalPorItem: { 12: "5.0000" } }),
    /não corresponde à parcela fiscal/,
  );
  // consumo gerencial divergente da parcela não fiscal
  assert.throws(
    () => validarElegibilidadeFiscalComposicao(snapshot, { ...base, consumoGerencialPorItem: { 12: "5.0000" } }),
    /diverge da parcela não fiscal/,
  );
  // cabeçalho divergente
  assert.throws(
    () => validarElegibilidadeFiscalComposicao(snapshot, { ...base, valorFiscalCabecalho: "25.00" }),
    /diverge do valor fiscal do cabeçalho/,
  );
});

test("parcela inconsistente no snapshot vira pendência e bloqueia", () => {
  assert.throws(
    () => montarSnapshotFiscalVendaPdv(
      paramsSnapshot,
      criarLeitura([criarItemSnapshot({
        detalheCalculoSnapshot: {
          observacao: "pdv:produto_comercial",
          parcelaVenda: { quantidadeFiscal: "3.0000", quantidadeNaoFiscal: "1.0000", valorFiscal: "30.00", valorNaoFiscal: "20.00" },
        },
      })]),
    ),
    (e) => e instanceof NfceVendaSnapshotError && /diverge do total vendido/.test(e.message),
  );
});

// ---------------------------------------------------------------------------
// Integridade estática: fim da classificação cadastral e origem pelo saldo
// ---------------------------------------------------------------------------
test("cadastro não possui mais Tratamento no PDV nem fiscal_para_pdv", async () => {
  for (const rel of [
    "src/app/(app)/produtos-comerciais/form.tsx",
    "src/app/(app)/produtos-servicos-graficos/form.tsx",
    "src/app/(app)/insumos/form.tsx",
    "src/app/(app)/itens/form.tsx",
  ]) {
    const fonte = await ler(rel);
    assert.doesNotMatch(fonte, /Tratamento no PDV|fiscalParaPdv/, rel);
  }
  const libs = await Promise.all([
    ler("src/lib/produtos-comerciais-cadastro.ts"),
    ler("src/lib/produtos-graficos-cadastro.ts"),
    ler("src/lib/insumos-cadastro.ts"),
    ler("src/lib/catalogo-produtos.ts"),
  ]);
  for (const fonte of libs) assert.doesNotMatch(fonte, /fiscalParaPdv|lerFiscalParaPdv/);
});

test("finalização deriva origem do saldo e persiste parcelas no snapshot", async () => {
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  assert.match(db, /livroPrioritario: f12AtivoOficial \? "fiscal" : "gerencial"/);
  assert.match(origem, /livroPrioritario/);
  assert.match(db, /calcularParcelaItemVenda/);
  assert.match(db, /parcelaVenda: parcela/);
  assert.match(db, /parcelas: parcelasCabecalho/);
  assert.doesNotMatch(db, /fiscalParaPdv !== true && fiscal\.fiscalParaPdv !== false/);
});

test("NFC-e recebe apenas a parcela fiscal e bloqueia divergências", async () => {
  const snapshot = await ler("src/lib/nfce-venda-snapshot-core.ts");
  const composicao = await ler("src/lib/nfce-composicao-core.ts");
  const elegibilidade = await ler("src/lib/nfce-elegibilidade-composicao-core.ts");
  const loader = await ler("src/lib/nfce-elegibilidade-composicao.ts");
  assert.match(snapshot, /parcelaVenda/);
  assert.match(snapshot, /diverge do total vendido/);
  assert.match(composicao, /item\.parcelaPersistida \? item\.quantidadeFiscal : item\.quantidade/);
  assert.match(elegibilidade, /quantidadeFiscalEsperada/);
  assert.match(elegibilidade, /valor fiscal do cabeçalho/);
  assert.match(loader, /finalizacao_comercial/);
  assert.match(loader, /estoqueGerencialMovimentos/);
});
