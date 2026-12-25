import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  ErroPdvFinalizacao,
  finalizarVendaPdv,
  montarChaveImportacaoPdv,
  montarFingerprintFinalizacao,
  statusHttpErroPdvFinalizacao,
  validarPagamentosPdv,
  dadosHistoricosPagamentoPdv,
} from "../src/lib/pdv-venda-finalizar.ts";
import { centavosDeDecimal, formatarCentavos } from "../src/lib/pagamentos/core.ts";

class CarrinhoMemoria {
  rows = new Map();
  seed(row) {
    this.rows.set(row.id, {
      descricao: null,
      unidadeComercial: "un",
      precoVenda: "10.00",
      ativo: true,
      permiteVendaDireta: true,
      saldoGerencial: "100.0000",
      ...row,
    });
  }
  async buscarProdutosPorIds(empresaId, ids) {
    return ids
      .map((id) => this.rows.get(id))
      .filter((r) => r && r.empresaId === empresaId)
      .map((r) => ({ ...r }));
  }
}

class FinalizarMemoria {
  vendas = [];
  saldos = new Map(); // key empresa:origem:itemId -> number
  falharEm = null; // 'venda' | 'recebimento' | 'movimento' | 'estoque' | 'snapshot'
  proximoId = 1;

  seedSaldo(empresaId, origem, itemId, qtd) {
    this.saldos.set(`${empresaId}:${origem}:${itemId}`, Number(qtd));
  }

  saldoDe(empresaId, origem, itemId) {
    return this.saldos.get(`${empresaId}:${origem}:${itemId}`) ?? 0;
  }

  async buscarVendaPorIdempotencia(empresaId, idempotencyKey) {
    const v = this.vendas.find(
      (x) => x.empresaId === empresaId && x.idempotencyKey === idempotencyKey,
    );
    if (!v) return null;
    return {
      vendaId: v.vendaId,
      fingerprint: v.fingerprint,
      responseJson: v.responseJson,
    };
  }

  async finalizarAtomicamente(dados) {
    // Unidade atômica em memória: só persiste se todas as etapas ok.
    const staging = {
      vendaId: this.proximoId++,
      empresaId: dados.empresaId,
      idempotencyKey: dados.idempotencyKey,
      fingerprint: dados.fingerprint,
      chaveImportacao: dados.chaveImportacao,
      terminalId: dados.terminalId,
      caixaSessaoId: dados.caixaSessaoId,
      clienteId: dados.clienteId ?? null,
      caixaAberta: dados._caixaAberta !== false,
      terminalAtivo: dados._terminalAtivo !== false,
      recebimentos: [],
      movimentos: [],
      baixas: [],
      responseJson: null,
    };

    if (this.falharEm === "venda") throw new Error("falha induzida na venda");
    if (!staging.terminalAtivo) {
      throw new ErroPdvFinalizacao("TERMINAL_INATIVO", "Terminal inativo.");
    }
    if (!staging.caixaAberta) {
      throw new ErroPdvFinalizacao("SESSAO_CAIXA_FECHADA", "Caixa fechado.");
    }

    if (this.falharEm === "recebimento") throw new Error("falha induzida no recebimento");
    for (const pag of dados.pagamentos) {
      staging.recebimentos.push({
        id: this.proximoId++,
        formaPagamento: pag.formaPagamento,
        valor: pag.valor,
      });
    }

    if (this.falharEm === "movimento") throw new Error("falha induzida no movimento");
    for (const rec of staging.recebimentos) {
      staging.movimentos.push({
        id: this.proximoId++,
        tipo: "entrada",
        valor: rec.valor,
      });
    }

    if (this.falharEm === "estoque") throw new Error("falha induzida no estoque");
    const deltas = [];
    for (const linha of dados.carrinho.itens) {
      if (linha.origemCatalogo === "servico_grafico") continue;
      const key = `${dados.empresaId}:${linha.origemCatalogo}:${linha.produtoId}`;
      const atual = this.saldos.get(key) ?? 0;
      const qtd = Number(linha.quantidade);
      if (atual < qtd) {
        throw new ErroPdvFinalizacao("SALDO_INSUFICIENTE", "Saldo gerencial insuficiente.");
      }
      deltas.push({ key, qtd });
      staging.baixas.push({
        itemId: linha.produtoId,
        origemCatalogo: linha.origemCatalogo,
        quantidade: linha.quantidade,
      });
    }

    if (this.falharEm === "snapshot") throw new Error("falha induzida no snapshot");

    for (const d of deltas) {
      this.saldos.set(d.key, this.saldos.get(d.key) - d.qtd);
    }

    const resultado = {
      vendaId: staging.vendaId,
      numero: staging.vendaId,
      total: dados.carrinho.total,
      totalPago: dados.carrinho.total,
      chaveImportacao: dados.chaveImportacao,
      idempotencyKey: dados.idempotencyKey,
      origem: "pdv",
      status: "confirmada",
      fiscalStatus: "nao_emitido",
      fiscalPendencias: [],
      itens: dados.carrinho.itens,
      recebimentos: staging.recebimentos,
      movimentosCaixa: staging.movimentos,
      baixasEstoque: staging.baixas,
      troco: "0.00",
    };
    const trocoCentavos = dados.pagamentos.reduce(
      (acc, p) => acc + Math.round(Number(p.troco ?? "0") * 100),
      0,
    );
    resultado.troco = `${Math.trunc(trocoCentavos / 100)}.${String(trocoCentavos % 100).padStart(2, "0")}`;
    staging.responseJson = JSON.stringify(resultado);
    this.vendas.push(staging);
    return resultado;
  }
}

function seedCatalogo(carrinho) {
  carrinho.seed({
    id: 1,
    empresaId: 1,
    nome: "Caneta",
    codigo: "PAP-1",
    produtoRevenda: true,
    tipo: "produto",
    precoVenda: "2.50",
    saldoGerencial: "40.0000",
  });
  carrinho.seed({
    id: 2,
    empresaId: 1,
    nome: "Banner",
    codigo: "GRAF-1",
    produtoRevenda: false,
    tipo: "produto_grafico",
    precoVenda: "80.00",
    saldoGerencial: "5.0000",
  });
  carrinho.seed({
    id: 3,
    empresaId: 1,
    nome: "Arte",
    codigo: "SRV-1",
    produtoRevenda: false,
    tipo: "servico",
    precoVenda: "100.00",
    unidadeComercial: "serv",
    saldoGerencial: null,
  });
  carrinho.seed({
    id: 99,
    empresaId: 1,
    nome: "Inativo",
    codigo: "OFF",
    produtoRevenda: true,
    tipo: "produto",
    ativo: false,
    precoVenda: "1.00",
  });
}

function deps(overrides = {}) {
  const carrinho = new CarrinhoMemoria();
  seedCatalogo(carrinho);
  const finalizar = new FinalizarMemoria();
  finalizar.seedSaldo(1, "produto_comercial", 1, 40);
  finalizar.seedSaldo(1, "produto_grafico", 2, 5);
  Object.assign(finalizar, overrides.finalizar ?? {});
  return { carrinho, finalizar };
}

function baseEntrada(extra = {}) {
  return {
    empresaId: 1,
    operadorId: 7,
    terminalId: 10,
    caixaSessaoId: 20,
    idempotencyKey: "pdv-key-001",
    itens: [{ produtoId: 1, quantidade: "2" }],
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00" }],
    ...extra,
  };
}

test("chave sintética empresa:{id}:pdv:{key}", () => {
  assert.equal(montarChaveImportacaoPdv(3, "abc"), "empresa:3:pdv:abc");
});

test("servidor calcula troco e nao grava valor recebido quando o operador nao o informa", () => {
  const comTroco = validarPagamentosPdv(
    [{ formaPagamento: "Dinheiro", valor: "25.00", valorEntregue: "30.00" }],
    centavosDeDecimal("25.00"),
  );
  assert.equal(comTroco[0].valorEntregue, "30.00");
  assert.equal(comTroco[0].troco, "5.00");

  const semRecebido = validarPagamentosPdv(
    [{ formaPagamento: "Dinheiro", valor: "25.00", troco: "9.00" }],
    centavosDeDecimal("25.00"),
  );
  assert.equal(semRecebido[0].valorEntregue, null);
  assert.equal(semRecebido[0].troco, "0.00");

  assert.deepEqual(dadosHistoricosPagamentoPdv(semRecebido[0], 1), {
    valorRecebido: null,
    troco: "0.00",
    ordem: 1,
  });
  assert.deepEqual(
    dadosHistoricosPagamentoPdv(
      { formaPagamento: "PIX", valor: "15.00", valorEntregue: null, troco: "0.00" },
      2,
    ),
    { valorRecebido: "15.00", troco: "0.00", ordem: 2 },
  );
});

test("pagamentos: soma deve fechar; troco só em dinheiro", () => {
  const total = centavosDeDecimal("15.00");
  const ok = validarPagamentosPdv(
    [
      { formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "20.00" },
      { formaPagamento: "PIX", valor: "5.00" },
    ],
    total,
  );
  assert.equal(ok.length, 2);
  assert.equal(ok[0].troco, "10.00");
  assert.throws(
    () =>
      validarPagamentosPdv(
        [{ formaPagamento: "Dinheiro", valor: "15.00", valorEntregue: "10.00" }],
        total,
      ),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "TROCO_INVALIDO",
  );
  assert.throws(
    () =>
      validarPagamentosPdv(
        [{ formaPagamento: "PIX", valor: "15.00", valorEntregue: "20.00" }],
        total,
      ),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "TROCO_SOMENTE_DINHEIRO",
  );
  assert.throws(
    () => validarPagamentosPdv([{ formaPagamento: "PIX", valor: "10.00" }], total),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "PAGAMENTOS_DIVERGENTES",
  );
});

test("venda à vista sem cliente é aceita no domínio", async () => {
  const d = deps();
  const { resultado } = await finalizarVendaPdv(d, {
    ...baseEntrada({
      idempotencyKey: "sem-cliente-1",
      clienteId: null,
    }),
  });
  assert.equal(resultado.total, "5.00");
  assert.equal(d.finalizar.vendas.length, 1);
  assert.equal(d.finalizar.vendas[0].clienteId, null);
});

test("confirmação incompleta é recusada e não persiste venda", async () => {
  const d = deps();
  await assert.rejects(
    () =>
      finalizarVendaPdv(d, {
        ...baseEntrada({
          idempotencyKey: "incompleta-1",
          pagamentos: [{ formaPagamento: "Dinheiro", valor: "2.00" }],
        }),
      }),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "PAGAMENTOS_DIVERGENTES",
  );
  assert.equal(d.finalizar.vendas.length, 0);
});

test("pagamento e troco em dinheiro", async () => {
  const d = deps();
  const { resultado } = await finalizarVendaPdv(d, {
    ...baseEntrada({
      idempotencyKey: "troco-ok",
      pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00", valorEntregue: "10.00" }],
    }),
  });
  assert.equal(resultado.total, "5.00");
  assert.equal(resultado.troco, "5.00");
});

test("venda papelaria recalcula preço no servidor", async () => {
  const d = deps();
  const { resultado } = await finalizarVendaPdv(d, {
    ...baseEntrada(),
    // cliente tenta mentir preço — ignorado
    itens: [{ produtoId: 1, quantidade: "2", precoUnitario: "0.01", total: "0.02" }],
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00" }],
  });
  assert.equal(resultado.total, "5.00");
  assert.equal(resultado.itens[0].precoUnitario, "2.50");
  assert.equal(resultado.itens[0].origemCatalogo, "produto_comercial");
  assert.equal(resultado.baixasEstoque.length, 1);
  assert.equal(d.finalizar.saldoDe(1, "produto_comercial", 1), 38);
  assert.equal(resultado.fiscalStatus, "nao_emitido");
});

test("venda produto gráfico físico", async () => {
  const d = deps();
  const { resultado } = await finalizarVendaPdv(d, {
    ...baseEntrada({
      idempotencyKey: "graf-1",
      itens: [{ produtoId: 2, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "PIX", valor: "80.00" }],
    }),
  });
  assert.equal(resultado.itens[0].origemCatalogo, "produto_grafico");
  assert.equal(resultado.baixasEstoque[0].origemCatalogo, "produto_grafico");
  assert.equal(d.finalizar.saldoDe(1, "produto_grafico", 2), 4);
});

test("venda serviço gráfico sem movimentar estoque", async () => {
  const d = deps();
  const { resultado } = await finalizarVendaPdv(d, {
    ...baseEntrada({
      idempotencyKey: "srv-1",
      itens: [{ produtoId: 3, quantidade: "1" }],
      pagamentos: [{ formaPagamento: "Cartão de débito", valor: "100.00" }],
    }),
  });
  assert.equal(resultado.itens[0].origemCatalogo, "servico_grafico");
  assert.equal(resultado.baixasEstoque.length, 0);
  assert.equal(resultado.recebimentos.length, 1);
  assert.equal(resultado.movimentosCaixa.length, 1);
});

test("venda mista com três origens", async () => {
  const d = deps();
  // 2*2.50 + 1*80 + 1*100 = 185
  const { resultado } = await finalizarVendaPdv(d, {
    ...baseEntrada({
      idempotencyKey: "mista-1",
      itens: [
        { produtoId: 1, quantidade: "2" },
        { produtoId: 2, quantidade: "1" },
        { produtoId: 3, quantidade: "1" },
      ],
      pagamentos: [
        { formaPagamento: "Dinheiro", valor: "85.00" },
        { formaPagamento: "PIX", valor: "100.00" },
      ],
    }),
  });
  assert.equal(resultado.total, "185.00");
  assert.equal(resultado.baixasEstoque.length, 2);
  assert.equal(resultado.itens.length, 3);
});

test("rejeita produto inativo / não vendável", async () => {
  const d = deps();
  await assert.rejects(
    () =>
      finalizarVendaPdv(d, {
        ...baseEntrada({
          idempotencyKey: "inat",
          itens: [{ produtoId: 99, quantidade: "1" }],
          pagamentos: [{ formaPagamento: "PIX", valor: "1.00" }],
        }),
      }),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "PRODUTO_INDISPONIVEL",
  );
});

test("insumos não entram no catálogo itens — produto ausente", async () => {
  const d = deps();
  await assert.rejects(
    () =>
      finalizarVendaPdv(d, {
        ...baseEntrada({
          idempotencyKey: "insumo",
          itens: [{ produtoId: 777, quantidade: "1" }],
          pagamentos: [{ formaPagamento: "PIX", valor: "1.00" }],
        }),
      }),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "PRODUTO_AUSENTE",
  );
});

test("saldo insuficiente bloqueia mercadoria", async () => {
  const d = deps();
  d.finalizar.seedSaldo(1, "produto_comercial", 1, 1);
  await assert.rejects(
    () =>
      finalizarVendaPdv(d, {
        ...baseEntrada({
          idempotencyKey: "saldo-baixo",
          itens: [{ produtoId: 1, quantidade: "2" }],
          pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00" }],
        }),
      }),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "SALDO_INSUFICIENTE",
  );
  assert.equal(d.finalizar.vendas.length, 0);
  assert.equal(d.finalizar.saldoDe(1, "produto_comercial", 1), 1);
});

test("caixa fechado / terminal inativo bloqueiam", async () => {
  const d1 = deps();
  const original = d1.finalizar.finalizarAtomicamente.bind(d1.finalizar);
  d1.finalizar.finalizarAtomicamente = async (dados) =>
    original({ ...dados, _caixaAberta: false });
  await assert.rejects(
    () => finalizarVendaPdv(d1, baseEntrada({ idempotencyKey: "cx-fech" })),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "SESSAO_CAIXA_FECHADA",
  );

  const d2 = deps();
  const original2 = d2.finalizar.finalizarAtomicamente.bind(d2.finalizar);
  d2.finalizar.finalizarAtomicamente = async (dados) =>
    original2({ ...dados, _terminalAtivo: false });
  await assert.rejects(
    () => finalizarVendaPdv(d2, baseEntrada({ idempotencyKey: "term-off" })),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "TERMINAL_INATIVO",
  );
});

test("idempotência: mesma chave + mesmo payload retorna a mesma venda", async () => {
  const d = deps();
  const entrada = baseEntrada({ idempotencyKey: "idem-ok" });
  const a = await finalizarVendaPdv(d, entrada);
  const b = await finalizarVendaPdv(d, entrada);
  assert.equal(a.idempotente, false);
  assert.equal(b.idempotente, true);
  assert.equal(a.resultado.vendaId, b.resultado.vendaId);
  assert.equal(d.finalizar.vendas.length, 1);
  assert.equal(d.finalizar.saldoDe(1, "produto_comercial", 1), 38);
});

test("conflito: mesma chave + payload diferente", async () => {
  const d = deps();
  await finalizarVendaPdv(d, baseEntrada({ idempotencyKey: "idem-cf" }));
  await assert.rejects(
    () =>
      finalizarVendaPdv(d, {
        ...baseEntrada({
          idempotencyKey: "idem-cf",
          itens: [{ produtoId: 1, quantidade: "1" }],
          pagamentos: [{ formaPagamento: "Dinheiro", valor: "2.50" }],
        }),
      }),
    (e) => e instanceof ErroPdvFinalizacao && e.codigo === "IDEMPOTENCY_CONFLITO",
  );
  assert.equal(statusHttpErroPdvFinalizacao(new ErroPdvFinalizacao("IDEMPOTENCY_CONFLITO", "x")), 409);
});

test("falha em etapa crítica não persiste venda/recebimento/estoque", async () => {
  for (const etapa of ["recebimento", "movimento", "estoque", "snapshot"]) {
    const d = deps();
    d.finalizar.falharEm = etapa;
    await assert.rejects(() =>
      finalizarVendaPdv(d, baseEntrada({ idempotencyKey: `fail-${etapa}` })),
    );
    assert.equal(d.finalizar.vendas.length, 0, `etapa ${etapa}`);
    assert.equal(d.finalizar.saldoDe(1, "produto_comercial", 1), 40, `etapa ${etapa}`);
  }
});

test("concorrência em memória: duas vendas não deixam saldo negativo", async () => {
  const d = deps();
  d.finalizar.seedSaldo(1, "produto_comercial", 1, 3);
  const run = (key) =>
    finalizarVendaPdv(d, {
      ...baseEntrada({
        idempotencyKey: key,
        itens: [{ produtoId: 1, quantidade: "2" }],
        pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00" }],
      }),
    });
  // Sequencial concorrente-safe no repo memória (sem oversell)
  await run("c1");
  await assert.rejects(() => run("c2"), (e) => e.codigo === "SALDO_INSUFICIENTE");
  assert.equal(d.finalizar.saldoDe(1, "produto_comercial", 1), 1);
});

test("fingerprint muda com payload", () => {
  const a = montarFingerprintFinalizacao({
    terminalId: 1,
    caixaSessaoId: 2,
    clienteId: null,
    total: "10.00",
    itens: [{ produtoId: 1, quantidade: "1" }],
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00", valorEntregue: null }],
  });
  const b = montarFingerprintFinalizacao({
    terminalId: 1,
    caixaSessaoId: 2,
    clienteId: null,
    total: "10.00",
    itens: [{ produtoId: 1, quantidade: "2" }],
    pagamentos: [{ formaPagamento: "PIX", valor: "10.00", valorEntregue: null }],
  });
  assert.notEqual(a, b);
  assert.match(a, /^[a-f0-9]{64}$/);
});

test("rota exige pdv.vender e não usa empresa do body", async () => {
  const codigo = await readFile(
    new URL("../src/app/api/pdv/vendas/finalizar/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(codigo, /pdv\.vender/);
  assert.match(codigo, /sessao\.empresa\.id/);
  assert.match(codigo, /sessao\.usuario\.id/);
  assert.match(codigo, /finalizarVendaPdv/);
  assert.equal(/sefaz|autorizarFiscal|iniciarTef/i.test(codigo), false);
  assert.match(codigo, /Sem NFC-e\/TEF/);
  assert.match(codigo, /transmitirParteFiscalAposPagamentoPdv/);
});

test("adapter usa db.transaction e estoque gerencial", async () => {
  const codigo = await readFile(
    new URL("../src/lib/pdv-venda-finalizar-db.ts", import.meta.url),
    "utf8",
  );
  assert.match(codigo, /db\.transaction/);
  assert.match(codigo, /planejarBaixasPorOrigem/);
  assert.match(codigo, /aplicarBaixasPorOrigem/);
  assert.match(codigo, /pagamentosRecebimentos/);
  assert.match(codigo, /valorFiscal/);
  assert.match(codigo, /dividirPagamentosPdv/);
  assert.match(codigo, /movimentosCaixa/);
  assert.match(codigo, /for\("update"\)/);
  assert.match(codigo, /calcularCarrinhoPdv/);
  assert.equal(codigo.includes("saldo_estoque"), false);
  const origem = await readFile(
    new URL("../src/lib/pdv-estoque-origem.ts", import.meta.url),
    "utf8",
  );
  assert.match(origem, /pdv-venda:/);
  assert.match(origem, /livroPrioritario/);
  assert.match(origem, /SALDO_INSUFICIENTE/);
  assert.match(origem, /for\("update"\)/);
  assert.equal(origem.includes("saldo_estoque"), false);
});
