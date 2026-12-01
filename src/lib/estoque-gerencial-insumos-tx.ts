import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/index.ts";
import { estoqueGerencialMovimentos, estoqueGerencialSaldos, materiais } from "../db/schema.ts";
import { ErroEstoqueGerencial } from "./estoque-gerencial.ts";
import type {
  MovimentoGerencialInsumo,
  RepositorioMovimentoInsumoGerencial,
  SaldoGerencialInsumo,
} from "@/lib/estoque-gerencial-movimentacao";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function q4(valor: string) {
  const m = String(valor).match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) throw new ErroEstoqueGerencial("DECIMAL_INVALIDO", "Valor numérico inválido no saldo gerencial.");
  return `${m[1]}.${(m[2] ?? "").padEnd(4, "0").slice(0, 4)}`;
}

function saldoDe(row: typeof estoqueGerencialSaldos.$inferSelect): SaldoGerencialInsumo {
  return {
    id: row.id,
    empresaId: row.empresaId,
    materialId: row.materialId!,
    saldo: q4(row.saldo),
    saldoReservado: q4(row.saldoReservado),
    custoMedio: q4(row.custoMedio),
  };
}

function movimentoDe(row: typeof estoqueGerencialMovimentos.$inferSelect): MovimentoGerencialInsumo {
  return {
    id: row.id,
    empresaId: row.empresaId,
    materialId: row.materialId!,
    tipoMovimento: row.tipoMovimento as MovimentoGerencialInsumo["tipoMovimento"],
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

export function repositorioMovimentoInsumoGerencialTx(tx: Tx): RepositorioMovimentoInsumoGerencial {
  return {
    comTransacao: (acao) => acao(),
    async materialDaEmpresa(empresaId, materialId) {
      const [row] = await tx.select({ id: materiais.id }).from(materiais).where(and(
        eq(materiais.id, materialId),
        eq(materiais.empresaId, empresaId),
      )).limit(1);
      return row ?? null;
    },
    async materialAtivoDaEmpresa(empresaId, materialId) {
      const [row] = await tx.select({ id: materiais.id, ativo: materiais.ativo }).from(materiais).where(and(
        eq(materiais.id, materialId),
        eq(materiais.empresaId, empresaId),
      )).limit(1);
      return row ?? null;
    },
    async itemDaEmpresa() {
      return null;
    },
    async travarSaldoInsumo(empresaId, materialId) {
      const [row] = await tx.select().from(estoqueGerencialSaldos).where(and(
        eq(estoqueGerencialSaldos.empresaId, empresaId),
        eq(estoqueGerencialSaldos.grupoCatalogo, "insumo"),
        eq(estoqueGerencialSaldos.materialId, materialId),
        isNull(estoqueGerencialSaldos.itemId),
      )).for("update");
      return row ? saldoDe(row) : null;
    },
    async criarSaldoInsumo(dados) {
      const [row] = await tx.insert(estoqueGerencialSaldos).values({
        empresaId: dados.empresaId,
        grupoCatalogo: "insumo",
        materialId: dados.materialId,
        itemId: null,
        saldo: dados.saldo,
        saldoReservado: dados.saldoReservado,
        custoMedio: dados.custoMedio,
        atualizadoEm: new Date(),
      }).returning();
      return saldoDe(row);
    },
    async salvarSaldoInsumo(saldo) {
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
    async criarMovimento(dados) {
      const [row] = await tx.insert(estoqueGerencialMovimentos).values({
        empresaId: dados.empresaId,
        grupoCatalogo: "insumo",
        materialId: dados.materialId,
        itemId: null,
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

export async function comTransacaoMovimentoInsumoGerencial<T>(
  acao: (repo: RepositorioMovimentoInsumoGerencial) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => acao(repositorioMovimentoInsumoGerencialTx(tx)));
}
