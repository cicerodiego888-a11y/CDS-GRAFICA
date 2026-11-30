import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { estoqueGerencialMovimentos, estoqueGerencialSaldos, itens } from "@/db/schema";
import { ErroEstoqueGerencial } from "@/lib/estoque-gerencial";
import type {
  MovimentoGerencialComercial,
  RepositorioMovimentoComercialGerencial,
  SaldoGerencialComercial,
} from "@/lib/estoque-gerencial-movimentacao";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function q4(valor: string) {
  const m = String(valor).match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) throw new ErroEstoqueGerencial("DECIMAL_INVALIDO", "Valor numérico inválido no saldo gerencial.");
  return `${m[1]}.${(m[2] ?? "").padEnd(4, "0").slice(0, 4)}`;
}

function saldoDe(row: typeof estoqueGerencialSaldos.$inferSelect): SaldoGerencialComercial {
  return {
    id: row.id,
    empresaId: row.empresaId,
    itemId: row.itemId!,
    saldo: q4(row.saldo),
    saldoReservado: q4(row.saldoReservado),
    custoMedio: q4(row.custoMedio),
  };
}

function movimentoDe(row: typeof estoqueGerencialMovimentos.$inferSelect): MovimentoGerencialComercial {
  return {
    id: row.id,
    empresaId: row.empresaId,
    itemId: row.itemId!,
    tipoMovimento: row.tipoMovimento as MovimentoGerencialComercial["tipoMovimento"],
    quantidade: q4(row.quantidade),
    saldoAnterior: q4(row.saldoAnterior),
    saldoApos: q4(row.saldoApos),
    saldoReservadoAnterior: q4(row.saldoReservadoAnterior),
    saldoReservadoApos: q4(row.saldoReservadoApos),
    motivo: row.motivo ?? null,
    chaveIdempotencia: row.chaveIdempotencia,
    payloadCanonico: row.payloadCanonico,
    usuarioId: row.usuarioId,
  };
}

export function repositorioMovimentoComercialGerencialTx(tx: Tx): RepositorioMovimentoComercialGerencial {
  return {
    comTransacao: (acao) => acao(),
    async materialDaEmpresa() {
      return null;
    },
    async itemDaEmpresa(empresaId, itemId) {
      const [row] = await tx.select({
        id: itens.id,
        produtoRevenda: itens.produtoRevenda,
      }).from(itens).where(and(
        eq(itens.id, itemId),
        eq(itens.empresaId, empresaId),
      )).limit(1);
      return row ?? null;
    },
    async itemComercialAtivoDaEmpresa(empresaId, itemId) {
      const [row] = await tx.select({
        id: itens.id,
        ativo: itens.ativo,
        produtoRevenda: itens.produtoRevenda,
      }).from(itens).where(and(
        eq(itens.id, itemId),
        eq(itens.empresaId, empresaId),
      )).limit(1);
      return row ?? null;
    },
    async travarSaldoComercial(empresaId, itemId) {
      const [row] = await tx.select().from(estoqueGerencialSaldos).where(and(
        eq(estoqueGerencialSaldos.empresaId, empresaId),
        eq(estoqueGerencialSaldos.grupoCatalogo, "produto_comercial"),
        eq(estoqueGerencialSaldos.itemId, itemId),
        isNull(estoqueGerencialSaldos.materialId),
      )).for("update");
      return row ? saldoDe(row) : null;
    },
    async criarSaldoComercial(dados) {
      const [row] = await tx.insert(estoqueGerencialSaldos).values({
        empresaId: dados.empresaId,
        grupoCatalogo: "produto_comercial",
        materialId: null,
        itemId: dados.itemId,
        saldo: dados.saldo,
        saldoReservado: dados.saldoReservado,
        custoMedio: dados.custoMedio,
        atualizadoEm: new Date(),
      }).returning();
      return saldoDe(row);
    },
    async salvarSaldoComercial(saldo) {
      await tx.update(estoqueGerencialSaldos).set({
        saldo: saldo.saldo,
        saldoReservado: saldo.saldoReservado,
        custoMedio: saldo.custoMedio,
        atualizadoEm: new Date(),
      }).where(and(
        eq(estoqueGerencialSaldos.id, saldo.id),
        eq(estoqueGerencialSaldos.empresaId, saldo.empresaId),
      ));
    },
    async buscarMovimentoPorChave(empresaId, chave) {
      const [row] = await tx.select().from(estoqueGerencialMovimentos).where(and(
        eq(estoqueGerencialMovimentos.empresaId, empresaId),
        eq(estoqueGerencialMovimentos.chaveIdempotencia, chave),
      )).limit(1);
      return row ? movimentoDe(row) : null;
    },
    async criarMovimentoComercial(dados) {
      const [row] = await tx.insert(estoqueGerencialMovimentos).values({
        empresaId: dados.empresaId,
        grupoCatalogo: "produto_comercial",
        materialId: null,
        itemId: dados.itemId,
        tipoMovimento: dados.tipoMovimento,
        quantidade: dados.quantidade,
        saldoAnterior: dados.saldoAnterior,
        saldoApos: dados.saldoApos,
        saldoReservadoAnterior: dados.saldoReservadoAnterior,
        saldoReservadoApos: dados.saldoReservadoApos,
        motivo: dados.motivo,
        chaveIdempotencia: dados.chaveIdempotencia,
        payloadCanonico: dados.payloadCanonico,
        usuarioId: dados.usuarioId,
      }).returning();
      return movimentoDe(row);
    },
  };
}

export async function comTransacaoMovimentoComercialGerencial<T>(
  acao: (repo: RepositorioMovimentoComercialGerencial) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => acao(repositorioMovimentoComercialGerencialTx(tx)));
}
