import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  clientes,
  estoqueGerencialSaldos,
  itens,
  movimentosCaixa,
  pagamentosRecebimentos,
  pdvCaixaSessoes,
  pdvTerminais,
  usuarios,
  vendaEventos,
  vendaItens,
  vendas,
} from "@/db/schema";
import { ErroEstoqueGerencial } from "@/lib/estoque-gerencial";
import { repositorioMovimentoComercialGerencialTx } from "@/lib/estoque-gerencial-comerciais-tx";
import { repositorioMovimentoGraficoGerencialTx } from "@/lib/estoque-gerencial-graficos-tx";
import {
  movimentarComercialGerencial,
  movimentarGraficoGerencial,
} from "@/lib/estoque-gerencial-movimentacao";
import { centavosDeDecimal, formatarCentavos } from "@/lib/pagamentos/core";
import {
  calcularCarrinhoPdv,
  type ProdutoCarrinhoRow,
  type RepositorioCarrinhoPdv,
} from "@/lib/pdv-carrinho";
import {
  ErroPdvFinalizacao,
  validarPagamentosPdv,
  type DadosPersistirFinalizacaoPdv,
  type RepositorioFinalizacaoPdv,
  type VendaPdvFinalizada,
} from "@/lib/pdv-venda-finalizar";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function isUnique(error: unknown, fragment: string) {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; constraint?: string; detail?: string; message?: string };
  if (e.code !== "23505") return false;
  return `${e.constraint ?? ""} ${e.detail ?? ""} ${e.message ?? ""}`.includes(fragment);
}

function moneyNumber(valor: string): number {
  return Number(valor);
}

function centavosTroco(valor: string): bigint {
  if (valor === "0.00" || valor === "0" || valor === "0.0") return BigInt(0);
  return centavosDeDecimal(valor);
}

function decimalString(valor: unknown): string {
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" && Number.isFinite(valor)) return valor.toFixed(2);
  return "0.00";
}

function saldoString(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" && Number.isFinite(valor)) return String(valor);
  return null;
}

function mapearErroCarrinho(error: unknown): never {
  if (error instanceof Error && error.name === "ErroPdvCarrinho") {
    const codigo =
      "codigo" in error && typeof (error as { codigo: unknown }).codigo === "string"
        ? (error as { codigo: string }).codigo
        : "CARRINHO_ERRO";
    throw new ErroPdvFinalizacao(codigo, error.message);
  }
  throw error;
}

/** Reconsulta `itens` na mesma TX. Não altera o serviço aprovado CG-PDV-08. */
function repositorioCarrinhoPdvTx(tx: Tx): RepositorioCarrinhoPdv {
  return {
    async buscarProdutosPorIds(empresaId, ids) {
      if (ids.length === 0) return [];

      const saldoExpr = sql<string | null>`(
        SELECT s.saldo::text
        FROM estoque_gerencial_saldos s
        WHERE s.empresa_id = ${itens.empresaId}
          AND s.item_id = ${itens.id}
          AND s.material_id IS NULL
          AND ${itens.tipo} NOT IN ('servico', 'servico_impressao')
          AND (
            (${itens.produtoRevenda} = true AND s.grupo_catalogo = 'produto_comercial')
            OR (${itens.produtoRevenda} = false AND s.grupo_catalogo = 'produto_grafico')
          )
        LIMIT 1
      )`;

      const rows = await tx
        .select({
          id: itens.id,
          nome: itens.nome,
          descricao: itens.descricao,
          codigo: itens.codigo,
          unidadeComercial: itens.unidadeComercial,
          precoVenda: itens.precoVenda,
          produtoRevenda: itens.produtoRevenda,
          tipo: itens.tipo,
          ativo: itens.ativo,
          permiteVendaDireta: itens.permiteVendaDireta,
          saldoGerencial: saldoExpr,
        })
        .from(itens)
        .where(and(eq(itens.empresaId, empresaId), inArray(itens.id, ids)));

      return rows.map(
        (row): ProdutoCarrinhoRow => ({
          id: row.id,
          nome: row.nome,
          descricao: row.descricao,
          codigo: row.codigo,
          unidadeComercial: row.unidadeComercial,
          precoVenda: decimalString(row.precoVenda),
          produtoRevenda: row.produtoRevenda,
          tipo: row.tipo,
          ativo: row.ativo,
          permiteVendaDireta: row.permiteVendaDireta,
          saldoGerencial: saldoString(row.saldoGerencial),
        }),
      );
    },
  };
}

function qtdNumerica(valor: string): number {
  return Number(valor);
}

async function validarEstoqueGerencialTx(
  tx: Tx,
  empresaId: number,
  linhas: { produtoId: number; origemCatalogo: string; quantidade: string; codigo: string }[],
) {
  for (const linha of linhas) {
    if (linha.origemCatalogo === "servico_grafico") continue;
    if (linha.origemCatalogo !== "produto_comercial" && linha.origemCatalogo !== "produto_grafico") {
      throw new ErroPdvFinalizacao("ORIGEM_INVALIDA", "Origem de catálogo não permitida.");
    }
    const grupo = linha.origemCatalogo;
    const [saldo] = await tx
      .select({
        saldo: estoqueGerencialSaldos.saldo,
        saldoReservado: estoqueGerencialSaldos.saldoReservado,
      })
      .from(estoqueGerencialSaldos)
      .where(
        and(
          eq(estoqueGerencialSaldos.empresaId, empresaId),
          eq(estoqueGerencialSaldos.grupoCatalogo, grupo),
          eq(estoqueGerencialSaldos.itemId, linha.produtoId),
          isNull(estoqueGerencialSaldos.materialId),
        ),
      )
      .for("update");
    if (!saldo) {
      throw new ErroPdvFinalizacao(
        "SALDO_INSUFICIENTE",
        `Saldo gerencial insuficiente para ${linha.codigo}.`,
      );
    }
    const disponivel = Number(saldo.saldo) - Number(saldo.saldoReservado);
    if (qtdNumerica(linha.quantidade) > disponivel + 1e-12) {
      throw new ErroPdvFinalizacao(
        "SALDO_INSUFICIENTE",
        `Saldo gerencial insuficiente para ${linha.codigo}.`,
      );
    }
  }
}

export function repositorioFinalizacaoPdvDb(): RepositorioFinalizacaoPdv {
  return {
    async buscarVendaPorIdempotencia(empresaId, idempotencyKey) {
      const [row] = await db
        .select({
          vendaId: vendas.id,
          fingerprint: vendas.idempotencyFingerprint,
          responseJson: vendas.idempotencyResponseJson,
        })
        .from(vendas)
        .where(and(eq(vendas.empresaId, empresaId), eq(vendas.idempotencyKey, idempotencyKey)))
        .limit(1);
      if (!row) return null;
      return {
        vendaId: row.vendaId,
        fingerprint: row.fingerprint,
        responseJson: row.responseJson,
      };
    },

    async finalizarAtomicamente(dados) {
      try {
        return await db.transaction(async (tx) => persistirFinalizacao(tx, dados));
      } catch (error) {
        if (error instanceof ErroPdvFinalizacao) throw error;
        if (error instanceof ErroEstoqueGerencial) throw error;
        if (isUnique(error, "vendas_empresa_idempotency") || isUnique(error, "vendas_chave_importacao")) {
          const err = Object.assign(new Error("unique_idempotency"), { code: "23505" });
          throw err;
        }
        throw error;
      }
    },
  };
}

async function persistirFinalizacao(
  tx: Tx,
  dados: DadosPersistirFinalizacaoPdv,
): Promise<VendaPdvFinalizada> {
  const [existente] = await tx
    .select({
      fingerprint: vendas.idempotencyFingerprint,
      responseJson: vendas.idempotencyResponseJson,
    })
    .from(vendas)
    .where(and(eq(vendas.empresaId, dados.empresaId), eq(vendas.idempotencyKey, dados.idempotencyKey)))
    .limit(1);
  if (existente) {
    throw Object.assign(new Error("unique_idempotency"), { code: "23505" });
  }

  const [operador] = await tx
    .select({ id: usuarios.id, ativo: usuarios.ativo, empresaId: usuarios.empresaId })
    .from(usuarios)
    .where(and(eq(usuarios.id, dados.operadorId), eq(usuarios.empresaId, dados.empresaId)))
    .limit(1);
  if (!operador) {
    throw new ErroPdvFinalizacao("OPERADOR_INVALIDO", "Operador não encontrado nesta instalação.");
  }
  if (!operador.ativo) {
    throw new ErroPdvFinalizacao("OPERADOR_INATIVO", "Operador inativo. Não é possível finalizar a venda.");
  }

  const [terminal] = await tx
    .select()
    .from(pdvTerminais)
    .where(and(eq(pdvTerminais.id, dados.terminalId), eq(pdvTerminais.empresaId, dados.empresaId)))
    .for("update");
  if (!terminal) {
    throw new ErroPdvFinalizacao("TERMINAL_AUSENTE", "Terminal não encontrado nesta instalação.");
  }
  if (!terminal.ativo) {
    throw new ErroPdvFinalizacao("TERMINAL_INATIVO", "Terminal inativo. Não é possível finalizar a venda.");
  }

  const [sessao] = await tx
    .select()
    .from(pdvCaixaSessoes)
    .where(
      and(
        eq(pdvCaixaSessoes.id, dados.caixaSessaoId),
        eq(pdvCaixaSessoes.empresaId, dados.empresaId),
      ),
    )
    .for("update");
  if (!sessao) {
    throw new ErroPdvFinalizacao("CAIXA_AUSENTE", "Sessão de caixa não encontrada.");
  }
  if (sessao.status !== "aberta") {
    throw new ErroPdvFinalizacao("SESSAO_CAIXA_FECHADA", "Caixa não está aberto neste terminal.");
  }
  if (sessao.terminalId !== dados.terminalId) {
    throw new ErroPdvFinalizacao(
      "CAIXA_TERMINAL_DIVERGENTE",
      "Sessão de caixa não pertence ao terminal informado.",
    );
  }

  // F12-02: modo oficial lido da sessão já bloqueada (FOR UPDATE). Ignora body.f12Ativo.
  const f12AtivoOficial = sessao.f12Ativo === true;
  if (f12AtivoOficial) {
    throw new ErroPdvFinalizacao(
      "F12_MOTOR_FISCAL_PENDENTE",
      "F12 fiscal está ligado nesta sessão de caixa. O motor fiscal ainda não está integrado ao PDV.",
    );
  }

  let clienteId = dados.clienteId;
  if (clienteId == null) {
    const [padrao] = await tx
      .select({ id: clientes.id, nome: clientes.nome, documento: clientes.documento })
      .from(clientes)
      .where(and(eq(clientes.empresaId, dados.empresaId), eq(clientes.ehConsumidorPadrao, true)))
      .limit(1);
    if (!padrao) {
      throw new ErroPdvFinalizacao(
        "CLIENTE_AUSENTE",
        "Informe clienteId ou cadastre o consumidor padrão da instalação.",
      );
    }
    clienteId = padrao.id;
  }
  const [cliente] = await tx
    .select({ id: clientes.id, nome: clientes.nome, documento: clientes.documento })
    .from(clientes)
    .where(and(eq(clientes.id, clienteId), eq(clientes.empresaId, dados.empresaId)))
    .limit(1);
  if (!cliente) {
    throw new ErroPdvFinalizacao("CLIENTE_AUSENTE", "Cliente não encontrado nesta instalação.");
  }

  let carrinho;
  try {
    carrinho = await calcularCarrinhoPdv(repositorioCarrinhoPdvTx(tx), {
      empresaId: dados.empresaId,
      itens: dados.itensEntrada,
    });
  } catch (error) {
    mapearErroCarrinho(error);
  }

  const pagamentos = validarPagamentosPdv(
    dados.pagamentosRaw,
    centavosDeDecimal(carrinho.total),
  );

  await validarEstoqueGerencialTx(tx, dados.empresaId, carrinho.itens);

  const itemIds = [...new Set(carrinho.itens.map((i) => i.produtoId))];
  const rowsItens = await tx
    .select({
      id: itens.id,
      ncm: itens.ncm,
      cfop: itens.cfop,
      codigoServico: itens.codigoServico,
      naturezaFiscal: itens.naturezaFiscal,
      ativo: itens.ativo,
      permiteVendaDireta: itens.permiteVendaDireta,
    })
    .from(itens)
    .where(and(eq(itens.empresaId, dados.empresaId), inArray(itens.id, itemIds)));
  const fiscalPorId = new Map(rowsItens.map((r) => [r.id, r]));
  for (const linha of carrinho.itens) {
    const fiscal = fiscalPorId.get(linha.produtoId);
    if (!fiscal || !fiscal.ativo || !fiscal.permiteVendaDireta) {
      throw new ErroPdvFinalizacao("PRODUTO_INDISPONIVEL", `Produto ${linha.codigo} indisponível.`);
    }
  }

  const numRes = await tx.execute(
    sql`select coalesce(max(numero), 0) + 1 as n from vendas where empresa_id = ${dados.empresaId}`,
  );
  const numero = Number((numRes.rows[0] as { n: string | number }).n);

  const totalNum = moneyNumber(carrinho.total);
  const trocoTotal = pagamentos.reduce((acc, p) => acc + centavosTroco(p.troco), BigInt(0));
  const trocoFormatado = formatarCentavos(trocoTotal);

  const [venda] = await tx
    .insert(vendas)
    .values({
      empresaId: dados.empresaId,
      pedidoId: null,
      numero,
      clienteId: cliente.id,
      usuarioId: dados.operadorId,
      origem: "pdv",
      status: "confirmada",
      pedidoNumeroSnapshot: 0,
      pedidoOrigemSnapshot: "pdv",
      pedidoStatusSnapshot: "n/a",
      clienteNomeSnapshot: cliente.nome,
      clienteDocumentoSnapshot: cliente.documento,
      pedidoPrazoEntregaSnapshot: null,
      pedidoObservacoesSnapshot: null,
      subtotalSnapshot: totalNum,
      descontoSnapshot: 0,
      acrescimoSnapshot: 0,
      totalSnapshot: totalNum,
      totalPagoSnapshot: totalNum,
      saldoPendenteSnapshot: 0,
      chaveImportacao: dados.chaveImportacao,
      caixaSessaoId: dados.caixaSessaoId,
      terminalId: dados.terminalId,
      idempotencyKey: dados.idempotencyKey,
      idempotencyFingerprint: dados.fingerprint,
      fiscalStatus: "nao_emitido",
      emitirFiscal: false,
      f12AtivoSnapshot: false,
    })
    .returning({ id: vendas.id });

  await tx.insert(vendaItens).values(
    carrinho.itens.map((linha) => {
      const fiscal = fiscalPorId.get(linha.produtoId)!;
      return {
        vendaId: venda.id,
        pedidoItemId: null,
        itemId: linha.produtoId,
        codigoSnapshot: linha.codigo,
        descricaoSnapshot: linha.descricao,
        quantidadeSnapshot: Number(linha.quantidade),
        larguraSnapshot: null,
        alturaSnapshot: null,
        unidadeComercialSnapshot: linha.unidade,
        precoUnitarioSnapshot: moneyNumber(linha.precoUnitario),
        descontoSnapshot: 0,
        totalSnapshot: moneyNumber(linha.subtotal),
        acabamentosSnapshot: null,
        detalheCalculoSnapshot: {
          modalidade: "unidade" as const,
          observacao: `pdv:${linha.origemCatalogo}`,
        },
        ncmSnapshot: fiscal.ncm,
        cfopSnapshot: fiscal.cfop,
        codigoServicoSnapshot: fiscal.codigoServico,
        naturezaFiscalSnapshot: fiscal.naturezaFiscal,
      };
    }),
  );

  const recebimentosOut: VendaPdvFinalizada["recebimentos"] = [];
  const movimentosOut: VendaPdvFinalizada["movimentosCaixa"] = [];

  for (let i = 0; i < pagamentos.length; i += 1) {
    const pag = pagamentos[i];
    const chaveRec = `${dados.chaveImportacao}:pag:${i + 1}`;
    const [rec] = await tx
      .insert(pagamentosRecebimentos)
      .values({
        empresaId: dados.empresaId,
        pedidoId: null,
        vendaId: venda.id,
        valor: pag.valor,
        formaPagamento: pag.formaPagamento,
        status: "CONFIRMADO",
        chaveIdempotencia: chaveRec,
        usuarioId: dados.operadorId,
        origem: "pdv",
        confirmadoEm: new Date(),
      })
      .returning({ id: pagamentosRecebimentos.id });

    recebimentosOut.push({ id: rec.id, formaPagamento: pag.formaPagamento, valor: pag.valor });

    const [mov] = await tx
      .insert(movimentosCaixa)
      .values({
        empresaId: dados.empresaId,
        tipo: "entrada",
        valor: moneyNumber(pag.valor),
        formaPagamento: pag.formaPagamento,
        descricao: `PDV venda #${numero} — ${pag.formaPagamento}`,
        recebimentoId: rec.id,
        usuarioId: dados.operadorId,
        caixaSessaoId: dados.caixaSessaoId,
        vendaId: venda.id,
      })
      .returning({ id: movimentosCaixa.id, tipo: movimentosCaixa.tipo, valor: movimentosCaixa.valor });

    movimentosOut.push({
      id: mov.id,
      tipo: mov.tipo,
      valor: formatarCentavos(BigInt(Math.round(Number(mov.valor) * 100))),
    });
  }

  const baixas: VendaPdvFinalizada["baixasEstoque"] = [];
  const repoComercial = repositorioMovimentoComercialGerencialTx(tx);
  const repoGrafico = repositorioMovimentoGraficoGerencialTx(tx);

  for (const linha of carrinho.itens) {
    if (linha.origemCatalogo === "servico_grafico") continue;

    const chaveEstoque = `empresa:${dados.empresaId}:pdv-venda:${venda.id}:item:${linha.produtoId}`;
    const motivo = `Baixa PDV venda #${numero}`;
    const sessaoMov = { empresaId: dados.empresaId, usuarioId: dados.operadorId };

    if (linha.origemCatalogo === "produto_comercial") {
      await movimentarComercialGerencial(repoComercial, sessaoMov, "saida", {
        itemId: linha.produtoId,
        quantidade: linha.quantidade,
        motivo,
        chaveIdempotencia: chaveEstoque,
      });
    } else if (linha.origemCatalogo === "produto_grafico") {
      await movimentarGraficoGerencial(repoGrafico, sessaoMov, "saida", {
        itemId: linha.produtoId,
        quantidade: linha.quantidade,
        motivo,
        chaveIdempotencia: chaveEstoque,
      });
    } else {
      throw new ErroPdvFinalizacao("ORIGEM_INVALIDA", "Origem de catálogo não permitida.");
    }
    baixas.push({
      itemId: linha.produtoId,
      origemCatalogo: linha.origemCatalogo,
      quantidade: linha.quantidade,
    });
  }

  await tx.insert(vendaEventos).values({
    empresaId: dados.empresaId,
    vendaId: venda.id,
    usuarioId: dados.operadorId,
    tipo: "finalizacao_comercial",
    descricao: `Venda PDV #${numero} confirmada`,
    payload: {
      fingerprint: dados.fingerprint,
      total: carrinho.total,
      troco: trocoFormatado,
      fiscalStatus: "nao_emitido",
    },
  });

  const resultado: VendaPdvFinalizada = {
    vendaId: venda.id,
    numero,
    total: carrinho.total,
    totalPago: carrinho.total,
    chaveImportacao: dados.chaveImportacao,
    idempotencyKey: dados.idempotencyKey,
    origem: "pdv",
    status: "confirmada",
    fiscalStatus: "nao_emitido",
    itens: carrinho.itens,
    recebimentos: recebimentosOut,
    movimentosCaixa: movimentosOut,
    baixasEstoque: baixas,
    troco: trocoFormatado,
  };

  await tx
    .update(vendas)
    .set({
      idempotencyResponseJson: JSON.stringify(resultado),
      atualizadoEm: new Date(),
    })
    .where(eq(vendas.id, venda.id));

  return resultado;
}
