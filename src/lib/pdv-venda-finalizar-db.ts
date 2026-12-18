import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  clientes,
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
import { formatarCentavos } from "@/lib/pagamentos/core";
import {
  ErroPdvFinalizacao,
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
        if (isUnique(error, "vendas_empresa_idempotency")) {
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
  // 1) Operador ativo da empresa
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

  // 2) Terminal ativo
  const [terminal] = await tx
    .select()
    .from(pdvTerminais)
    .where(and(eq(pdvTerminais.id, dados.terminalId), eq(pdvTerminais.empresaId, dados.empresaId)))
    .limit(1);
  if (!terminal) {
    throw new ErroPdvFinalizacao("TERMINAL_AUSENTE", "Terminal não encontrado nesta instalação.");
  }
  if (!terminal.ativo) {
    throw new ErroPdvFinalizacao("TERMINAL_INATIVO", "Terminal inativo. Não é possível finalizar a venda.");
  }

  // 3) Sessão de caixa aberta (lock)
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

  // 4) Cliente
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

  // 5) Snapshot fiscal dos itens (rebusca no banco)
  const itemIds = [...new Set(dados.carrinho.itens.map((i) => i.produtoId))];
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
  for (const linha of dados.carrinho.itens) {
    const fiscal = fiscalPorId.get(linha.produtoId);
    if (!fiscal || !fiscal.ativo || !fiscal.permiteVendaDireta) {
      throw new ErroPdvFinalizacao("PRODUTO_INDISPONIVEL", `Produto ${linha.codigo} indisponível.`);
    }
  }

  // 6) Número da venda
  const numRes = await tx.execute(
    sql`select coalesce(max(numero), 0) + 1 as n from vendas where empresa_id = ${dados.empresaId}`,
  );
  const numero = Number((numRes.rows[0] as { n: string | number }).n);

  const totalNum = moneyNumber(dados.carrinho.total);

  // 7) Insert venda (snapshot comercial)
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
    })
    .returning({ id: vendas.id });

  // 8) Itens (snapshot imutável)
  await tx.insert(vendaItens).values(
    dados.carrinho.itens.map((linha) => {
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

  // 9) Recebimentos + movimentos de caixa
  const recebimentosOut: VendaPdvFinalizada["recebimentos"] = [];
  const movimentosOut: VendaPdvFinalizada["movimentosCaixa"] = [];

  for (let i = 0; i < dados.pagamentos.length; i += 1) {
    const pag = dados.pagamentos[i];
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

  // 10) Baixas estoque gerencial (mercadorias apenas)
  const baixas: VendaPdvFinalizada["baixasEstoque"] = [];
  const repoComercial = repositorioMovimentoComercialGerencialTx(tx);
  const repoGrafico = repositorioMovimentoGraficoGerencialTx(tx);

  for (const linha of dados.carrinho.itens) {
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

  // 11) Evento auditável + snapshot de resposta idempotente
  await tx.insert(vendaEventos).values({
    empresaId: dados.empresaId,
    vendaId: venda.id,
    usuarioId: dados.operadorId,
    tipo: "finalizacao_comercial",
    descricao: `Venda PDV #${numero} confirmada`,
    payload: {
      fingerprint: dados.fingerprint,
      total: dados.carrinho.total,
      fiscalStatus: "nao_emitido",
    },
  });

  const resultado: VendaPdvFinalizada = {
    vendaId: venda.id,
    numero,
    total: dados.carrinho.total,
    totalPago: dados.carrinho.total,
    chaveImportacao: dados.chaveImportacao,
    idempotencyKey: dados.idempotencyKey,
    origem: "pdv",
    status: "confirmada",
    fiscalStatus: "nao_emitido",
    itens: dados.carrinho.itens,
    recebimentos: recebimentosOut,
    movimentosCaixa: movimentosOut,
    baixasEstoque: baixas,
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
