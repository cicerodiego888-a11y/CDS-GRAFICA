import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  estoqueGerencialMovimentos,
  estoqueGerencialSaldos,
  estoqueMovimentos,
  estoqueSaldos,
  itens,
} from "@/db/schema";
import { ErroPdvFinalizacao } from "@/lib/pdv-venda-finalizar";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const ESCALA = BigInt(10000);

export type LivroOrigemPdv = "fiscal" | "gerencial";

export type LinhaEstoquePdv = {
  produtoId: number;
  origemCatalogo: string;
  quantidade: string;
  codigo: string;
  livroObrigatorio?: LivroOrigemPdv;
  /**
   * CG-F12-POLITICA-01 — livro prioritário da divisão automática:
   * "fiscal" no modo F (F12 ON), "gerencial" no modo G (F12 OFF).
   * O livro prioritário cobre até o disponível; o restante sai do outro.
   */
  livroPrioritario?: LivroOrigemPdv;
};

export type OpcoesPlanejamentoEstoquePdv = {
  /**
   * CG-F12-POLITICA-01 — configuração avançada "Permitir venda com estoque
   * negativo". Quando true, a baixa cobre somente o disponível dos livros e
   * a quantidade não coberta fica sem movimento (registrada nas parcelas).
   * Quando false (padrão), saldo insuficiente bloqueia a finalização.
   */
  permitirSemCobertura?: boolean;
};

export type PlanoBaixaPdv = {
  produtoId: number;
  origemCatalogo: "produto_comercial" | "produto_grafico";
  quantidade: bigint;
  livro: LivroOrigemPdv;
  fiscal: SaldoTravado | null;
  gerencial: SaldoTravado | null;
};

type SaldoTravado = {
  id: number;
  saldo: bigint;
  reservado: bigint;
  custoMedio: string;
};

function decimal4(valor: string): bigint {
  const texto = String(valor).trim();
  const negativo = texto.startsWith("-");
  const limpo = negativo ? texto.slice(1) : texto;
  if (!/^\d+(?:\.\d+)?$/.test(limpo)) {
    throw new ErroPdvFinalizacao("QUANTIDADE_INVALIDA", "Quantidade de estoque inválida.");
  }
  const [inteiro, frac = ""] = limpo.split(".");
  const valorEscalado = BigInt(inteiro) * ESCALA + BigInt((frac + "0000").slice(0, 4));
  return negativo ? -valorEscalado : valorEscalado;
}

export function formatarDecimal4(valor: bigint): string {
  const negativo = valor < BigInt(0);
  const absoluto = negativo ? -valor : valor;
  const inteiro = absoluto / ESCALA;
  const frac = (absoluto % ESCALA).toString().padStart(4, "0");
  return `${negativo ? "-" : ""}${inteiro}.${frac}`;
}

function disponivel(saldo: SaldoTravado | null): bigint {
  if (!saldo) return BigInt(0);
  const valor = saldo.saldo - saldo.reservado;
  return valor > BigInt(0) ? valor : BigInt(0);
}

async function mensagemSaldoInsuficienteAtual(
  tx: Tx,
  empresaId: number,
  produtoId: number,
  origemCatalogo: "produto_comercial" | "produto_grafico",
): Promise<string> {
  const fiscal = await lerFiscal(tx, empresaId, produtoId);
  const gerencial = await lerGerencial(tx, empresaId, produtoId, origemCatalogo);
  const total = disponivel(fiscal) + disponivel(gerencial);
  return `Saldo insuficiente. Disponível: ${formatarDecimal4(total)}.`;
}

async function travarIdentidade(tx: Tx, empresaId: number, itemId: number) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('cg-estoque-09-pdv'), hashtext(${`${empresaId}:${itemId}`}))`,
  );
}

async function lerFiscal(tx: Tx, empresaId: number, itemId: number): Promise<SaldoTravado | null> {
  const [row] = await tx
    .select({
      id: estoqueSaldos.id,
      saldo: estoqueSaldos.saldo,
      reservado: estoqueSaldos.saldoReservado,
      custoMedio: estoqueSaldos.custoMedio,
    })
    .from(estoqueSaldos)
    .where(
      and(
        eq(estoqueSaldos.empresaId, empresaId),
        eq(estoqueSaldos.tipoEstoque, "produto_acabado"),
        eq(estoqueSaldos.contexto, "fiscal"),
        eq(estoqueSaldos.itemId, itemId),
        isNull(estoqueSaldos.materialId),
      ),
    )
    .for("update");
  if (!row) return null;
  return {
    id: row.id,
    saldo: decimal4(row.saldo),
    reservado: decimal4(row.reservado),
    custoMedio: String(row.custoMedio),
  };
}

async function lerGerencial(
  tx: Tx,
  empresaId: number,
  itemId: number,
  grupo: "produto_comercial" | "produto_grafico",
): Promise<SaldoTravado | null> {
  const [row] = await tx
    .select({
      id: estoqueGerencialSaldos.id,
      saldo: estoqueGerencialSaldos.saldo,
      reservado: estoqueGerencialSaldos.saldoReservado,
      custoMedio: estoqueGerencialSaldos.custoMedio,
    })
    .from(estoqueGerencialSaldos)
    .where(
      and(
        eq(estoqueGerencialSaldos.empresaId, empresaId),
        eq(estoqueGerencialSaldos.grupoCatalogo, grupo),
        eq(estoqueGerencialSaldos.itemId, itemId),
        isNull(estoqueGerencialSaldos.materialId),
      ),
    )
    .for("update");
  if (!row) return null;
  return {
    id: row.id,
    saldo: decimal4(row.saldo),
    reservado: decimal4(row.reservado),
    custoMedio: String(row.custoMedio),
  };
}

/**
 * Define a origem física da baixa de venda (CG-F12-POLITICA-01).
 * - livroObrigatorio: força um único livro (legado/testes).
 * - livroPrioritario: divisão automática — o livro prioritário (F→fiscal,
 *   G→gerencial) cobre até o disponível e o restante sai do outro livro.
 * - permitirSemCobertura: com estoque negativo autorizado, a baixa cobre só
 *   o disponível; a diferença fica sem movimento (não coberta por estoque).
 * Não há FIFO nem rateio além da prioridade do modo F/G.
 */
export async function planejarBaixasPorOrigem(
  tx: Tx,
  empresaId: number,
  linhas: LinhaEstoquePdv[],
  opcoes: OpcoesPlanejamentoEstoquePdv = {},
): Promise<PlanoBaixaPdv[]> {
  const agregadas = new Map<
    number,
    {
      produtoId: number;
      origemCatalogo: "produto_comercial" | "produto_grafico";
      quantidade: bigint;
      codigo: string;
      livroObrigatorio?: LivroOrigemPdv;
      livroPrioritario?: LivroOrigemPdv;
    }
  >();

  for (const linha of linhas) {
    if (linha.origemCatalogo === "servico_grafico") continue;
    if (linha.origemCatalogo !== "produto_comercial" && linha.origemCatalogo !== "produto_grafico") {
      throw new ErroPdvFinalizacao("ORIGEM_INVALIDA", "Origem de catálogo não permitida.");
    }
    const atual = agregadas.get(linha.produtoId);
    const quantidade = decimal4(linha.quantidade);
    if (atual) {
      if (atual.livroObrigatorio !== linha.livroObrigatorio) {
        throw new ErroPdvFinalizacao(
          "CLASSIFICACAO_FISCAL_DIVERGENTE",
          `Tratamento fiscal inconsistente para ${linha.codigo}.`,
        );
      }
      if (atual.livroPrioritario !== linha.livroPrioritario) {
        throw new ErroPdvFinalizacao(
          "CLASSIFICACAO_FISCAL_DIVERGENTE",
          `Tratamento fiscal inconsistente para ${linha.codigo}.`,
        );
      }
      atual.quantidade += quantidade;
    } else {
      agregadas.set(linha.produtoId, {
        produtoId: linha.produtoId,
        origemCatalogo: linha.origemCatalogo,
        quantidade,
        codigo: linha.codigo,
        livroObrigatorio: linha.livroObrigatorio,
        livroPrioritario: linha.livroPrioritario,
      });
    }
  }

  const planos: PlanoBaixaPdv[] = [];
  const produtos = [...agregadas.values()].sort((a, b) => a.produtoId - b.produtoId);

  for (const produto of produtos) {
    await travarIdentidade(tx, empresaId, produto.produtoId);
    // O bloqueio do item conflita com o bloqueio de chave das inclusões que referenciam o item.
    // Assim, a criação de um saldo que ainda não existia também aguarda esta transação.
    await tx
      .select({ id: itens.id })
      .from(itens)
      .where(and(eq(itens.id, produto.produtoId), eq(itens.empresaId, empresaId)))
      .for("update");
    const fiscal = await lerFiscal(tx, empresaId, produto.produtoId);
    const gerencial = await lerGerencial(tx, empresaId, produto.produtoId, produto.origemCatalogo);

    const disponivelFiscal = disponivel(fiscal);
    const disponivelGerencial = disponivel(gerencial);
    const permitirSemCobertura = opcoes.permitirSemCobertura === true;

    // CG-F12-POLITICA-01 — divisão automática por livro prioritário:
    // modo F prioriza o fiscal; modo G prioriza o gerencial. O restante
    // sai do outro livro. Nunca há terceiro estoque nem escolha manual.
    const prioridade = produto.livroPrioritario ?? "fiscal";
    const primeiro = prioridade === "fiscal" ? "fiscal" : "gerencial";
    const segundo = primeiro === "fiscal" ? "gerencial" : "fiscal";
    const dispPrimeiro = primeiro === "fiscal" ? disponivelFiscal : disponivelGerencial;
    const dispSegundo = segundo === "fiscal" ? disponivelFiscal : disponivelGerencial;

    if (produto.livroObrigatorio == null) {
      const partePrimeiro = produto.quantidade < dispPrimeiro ? produto.quantidade : dispPrimeiro;
      const restante = produto.quantidade - partePrimeiro;
      const cobertaSegundo = restante < dispSegundo ? restante : dispSegundo;
      if (restante > dispSegundo && !permitirSemCobertura) {
        const disponivelTotal = dispPrimeiro + dispSegundo;
        throw new ErroPdvFinalizacao(
          "SALDO_INSUFICIENTE",
          `Saldo insuficiente para ${produto.codigo}. Disponível: ${formatarDecimal4(disponivelTotal)}.`,
        );
      }
      if (partePrimeiro > BigInt(0)) {
        planos.push({
          produtoId: produto.produtoId,
          origemCatalogo: produto.origemCatalogo,
          quantidade: partePrimeiro,
          livro: primeiro,
          fiscal,
          gerencial,
        });
      }
      if (cobertaSegundo > BigInt(0)) {
        planos.push({
          produtoId: produto.produtoId,
          origemCatalogo: produto.origemCatalogo,
          quantidade: cobertaSegundo,
          livro: segundo,
          fiscal,
          gerencial,
        });
      }
      continue;
    }

    // livroObrigatorio (legado/testes): livro único forçado.
    const livro = produto.livroObrigatorio;
    const disponivelOrigem = livro === "fiscal" ? disponivelFiscal : disponivelGerencial;
    if (produto.quantidade > disponivelOrigem && !permitirSemCobertura) {
      throw new ErroPdvFinalizacao(
        "SALDO_INSUFICIENTE",
        `Saldo insuficiente para ${produto.codigo}. Disponível: ${formatarDecimal4(disponivelFiscal + disponivelGerencial)}.`,
      );
    }
    const quantidadeBaixa = produto.quantidade < disponivelOrigem ? produto.quantidade : disponivelOrigem;
    if (quantidadeBaixa > BigInt(0)) {
      planos.push({
        produtoId: produto.produtoId,
        origemCatalogo: produto.origemCatalogo,
        quantidade: quantidadeBaixa,
        livro,
        fiscal,
        gerencial,
      });
    }
  }

  return planos;
}

export async function aplicarBaixasPorOrigem(
  tx: Tx,
  entrada: {
    empresaId: number;
    usuarioId: number;
    vendaId: number;
    numero: number;
    planos: PlanoBaixaPdv[];
  },
) {
  const baixas: {
    itemId: number;
    origemCatalogo: string;
    quantidade: string;
    livroOrigem: LivroOrigemPdv;
    movimentoFiscalId: number | null;
    quantidadeFiscal: string | null;
  }[] = [];

  for (const plano of entrada.planos) {
    const quantidade = formatarDecimal4(plano.quantidade);
    const chave = `empresa:${entrada.empresaId}:pdv-venda:${entrada.vendaId}:item:${plano.produtoId}:livro:${plano.livro}`;
    const motivo = `Baixa PDV venda #${entrada.numero}`;
    const referencia = `pdv-venda:${entrada.vendaId}:origem:${plano.livro}`;
    let movimentoFiscal: { id: number; quantidade: string } | null = null;

    if (plano.livro === "fiscal") {
      const saldo = plano.fiscal;
      if (!saldo) {
        throw new ErroPdvFinalizacao(
          "SALDO_INSUFICIENTE",
          await mensagemSaldoInsuficienteAtual(tx, entrada.empresaId, plano.produtoId, plano.origemCatalogo),
        );
      }
      const saldoApos = saldo.saldo - plano.quantidade;
      if (saldoApos < saldo.reservado || saldoApos < BigInt(0)) {
        throw new ErroPdvFinalizacao(
          "SALDO_INSUFICIENTE",
          await mensagemSaldoInsuficienteAtual(tx, entrada.empresaId, plano.produtoId, plano.origemCatalogo),
        );
      }
      await tx
        .update(estoqueSaldos)
        .set({ saldo: formatarDecimal4(saldoApos) })
        .where(and(eq(estoqueSaldos.id, saldo.id), eq(estoqueSaldos.empresaId, entrada.empresaId)));

      const [movimento] = await tx
        .insert(estoqueMovimentos)
        .values({
          empresaId: entrada.empresaId,
          tipoEstoque: "produto_acabado",
          contexto: "fiscal",
          materialId: null,
          itemId: plano.produtoId,
          tipoMovimento: "saida",
          quantidade,
          saldoAnterior: formatarDecimal4(saldo.saldo),
          saldoApos: formatarDecimal4(saldoApos),
          saldoReservadoAnterior: formatarDecimal4(saldo.reservado),
          saldoReservadoApos: formatarDecimal4(saldo.reservado),
          vendaId: entrada.vendaId,
          motivo,
          referencia,
          custoMedioAnterior: saldo.custoMedio,
          custoMedioApos: saldo.custoMedio,
          chaveIdempotencia: chave,
          payloadCanonico: JSON.stringify({
            operacao: "saida",
            origem: "pdv",
            livro: "fiscal",
            vendaId: entrada.vendaId,
            itemId: plano.produtoId,
            quantidade,
          }),
          fonteAutorizacao: "explicita",
          usuarioId: entrada.usuarioId,
        })
        .returning({
          id: estoqueMovimentos.id,
          quantidade: estoqueMovimentos.quantidade,
        });
      movimentoFiscal = movimento;
    } else {
      const saldo = plano.gerencial;
      if (!saldo) {
        throw new ErroPdvFinalizacao(
          "SALDO_INSUFICIENTE",
          await mensagemSaldoInsuficienteAtual(tx, entrada.empresaId, plano.produtoId, plano.origemCatalogo),
        );
      }
      const saldoApos = saldo.saldo - plano.quantidade;
      if (saldoApos < saldo.reservado || saldoApos < BigInt(0)) {
        throw new ErroPdvFinalizacao(
          "SALDO_INSUFICIENTE",
          await mensagemSaldoInsuficienteAtual(tx, entrada.empresaId, plano.produtoId, plano.origemCatalogo),
        );
      }
      await tx
        .update(estoqueGerencialSaldos)
        .set({ saldo: formatarDecimal4(saldoApos), atualizadoEm: new Date() })
        .where(
          and(
            eq(estoqueGerencialSaldos.id, saldo.id),
            eq(estoqueGerencialSaldos.empresaId, entrada.empresaId),
          ),
        );

      await tx.insert(estoqueGerencialMovimentos).values({
        empresaId: entrada.empresaId,
        grupoCatalogo: plano.origemCatalogo,
        materialId: null,
        itemId: plano.produtoId,
        tipoMovimento: "saida",
        quantidade,
        saldoAnterior: formatarDecimal4(saldo.saldo),
        saldoApos: formatarDecimal4(saldoApos),
        saldoReservadoAnterior: formatarDecimal4(saldo.reservado),
        saldoReservadoApos: formatarDecimal4(saldo.reservado),
        custoMedioAnterior: saldo.custoMedio,
        custoMedioApos: saldo.custoMedio,
        motivo,
        referencia,
        origemTipo: "pdv_venda",
        origemId: entrada.vendaId,
        chaveIdempotencia: chave,
        payloadCanonico: JSON.stringify({
          operacao: "saida",
          origem: "pdv",
          livro: "gerencial",
          vendaId: entrada.vendaId,
          itemId: plano.produtoId,
          quantidade,
        }),
        usuarioId: entrada.usuarioId,
      });
    }

    baixas.push({
      itemId: plano.produtoId,
      origemCatalogo: plano.origemCatalogo,
      quantidade,
      livroOrigem: plano.livro,
      movimentoFiscalId: movimentoFiscal?.id ?? null,
      quantidadeFiscal: movimentoFiscal?.quantidade ?? null,
    });
  }

  return baixas;
}
