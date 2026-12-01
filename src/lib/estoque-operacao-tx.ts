import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  estoqueMovimentos,
  estoqueReservas,
  estoqueSaldos,
  itens,
  materiais,
  ordensProducao,
} from "@/db/schema";
import { ErroEstoque, type AutorizacaoProdutoAcabado, type MovimentoEstoque, type RepositorioEstoqueOperacao, type ReservaEstoque, type SaldoEstoque } from "@/lib/estoque-operacao";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function quatroCasas(valor: string) {
  const encontrado = String(valor).match(/^(\d+)(?:\.(\d+))?$/);
  if (!encontrado) throw new ErroEstoque("DECIMAL_INVALIDO", "Saldo persistido fora do formato numeric(14,4).");
  return `${encontrado[1]}.${(encontrado[2] ?? "").padEnd(4, "0").slice(0, 4)}`;
}

function saldoDe(row: typeof estoqueSaldos.$inferSelect): SaldoEstoque {
  return {
    id: row.id,
    empresaId: row.empresaId,
    tipoEstoque: row.tipoEstoque as SaldoEstoque["tipoEstoque"],
    contexto: row.contexto as SaldoEstoque["contexto"],
    materialId: row.materialId,
    itemId: row.itemId,
    saldo: quatroCasas(row.saldo),
    saldoReservado: quatroCasas(row.saldoReservado),
    custoMedio: quatroCasas(row.custoMedio ?? "0"),
    fonteClassificacao: "explicita",
  };
}

function reservaDe(row: typeof estoqueReservas.$inferSelect): ReservaEstoque {
  return {
    id: row.id,
    empresaId: row.empresaId,
    contexto: row.contexto as ReservaEstoque["contexto"],
    materialId: row.materialId ?? 0,
    quantidade: quatroCasas(row.quantidade),
    quantidadeRestante: quatroCasas(row.quantidadeRestante),
    status: row.status as ReservaEstoque["status"],
    origemTipo: row.origemTipo,
    origemId: row.origemId,
    chave: row.chaveIdempotencia,
    payload: row.payloadCanonico,
    usuarioId: row.usuarioId,
  };
}

function movimentoDe(row: typeof estoqueMovimentos.$inferSelect): MovimentoEstoque {
  return {
    id: row.id,
    empresaId: row.empresaId,
    tipoEstoque: row.tipoEstoque as MovimentoEstoque["tipoEstoque"],
    contexto: row.contexto as MovimentoEstoque["contexto"],
    materialId: row.materialId,
    itemId: row.itemId,
    tipoMovimento: row.tipoMovimento as MovimentoEstoque["tipoMovimento"],
    quantidade: quatroCasas(row.quantidade),
    saldoAnterior: quatroCasas(row.saldoAnterior),
    saldoApos: quatroCasas(row.saldoApos),
    saldoReservadoAnterior: quatroCasas(row.saldoReservadoAnterior),
    saldoReservadoApos: quatroCasas(row.saldoReservadoApos),
    reservaId: row.reservaId,
    autorizacaoId: row.autorizacaoId,
    ordemProducaoId: row.ordemProducaoId,
    compraId: row.compraId ?? null,
    motivo: row.motivo ?? null,
    referencia: row.referencia ?? null,
    custoUnitario: row.custoUnitario == null ? null : quatroCasas(row.custoUnitario),
    custoMedioAnterior: row.custoMedioAnterior == null ? null : quatroCasas(row.custoMedioAnterior),
    custoMedioApos: row.custoMedioApos == null ? null : quatroCasas(row.custoMedioApos),
    chave: row.chaveIdempotencia,
    payload: row.payloadCanonico,
    fonteAutorizacao: row.fonteAutorizacao as MovimentoEstoque["fonteAutorizacao"],
    usuarioId: row.usuarioId,
  };
}

export function repositorioEstoqueTx(tx: Tx): RepositorioEstoqueOperacao {
  return {
    comTransacao: (acao) => acao(),
    async travarSaldo(identidade) {
      const filtro = [
        eq(estoqueSaldos.empresaId, identidade.empresaId),
        eq(estoqueSaldos.tipoEstoque, identidade.tipoEstoque),
        eq(estoqueSaldos.contexto, identidade.contexto),
        identidade.materialId == null ? isNull(estoqueSaldos.materialId) : eq(estoqueSaldos.materialId, identidade.materialId),
        identidade.itemId == null ? isNull(estoqueSaldos.itemId) : eq(estoqueSaldos.itemId, identidade.itemId),
      ];
      const [row] = await tx.select().from(estoqueSaldos).where(and(...filtro)).for("update");
      return row ? saldoDe(row) : null;
    },
    async criarSaldo() {
      throw new ErroEstoque("OPERACAO_NAO_SUPORTADA", "A producao nao abre saldo inicial.");
    },
    async salvarSaldo(saldo) {
      await tx.update(estoqueSaldos).set({
        saldo: saldo.saldo,
        saldoReservado: saldo.saldoReservado,
        custoMedio: saldo.custoMedio,
      }).where(eq(estoqueSaldos.id, saldo.id));
    },
    async buscarReservaPorChave(empresaId, chave) {
      const [row] = await tx.select().from(estoqueReservas).where(and(eq(estoqueReservas.empresaId, empresaId), eq(estoqueReservas.chaveIdempotencia, chave)));
      return row ? reservaDe(row) : null;
    },
    async travarReserva(empresaId, reservaId) {
      const [row] = await tx.select().from(estoqueReservas).where(and(eq(estoqueReservas.empresaId, empresaId), eq(estoqueReservas.id, reservaId))).for("update");
      return row ? reservaDe(row) : null;
    },
    async criarReserva(reserva) {
      const [row] = await tx.insert(estoqueReservas).values({
        empresaId: reserva.empresaId,
        tipoEstoque: "materia_prima",
        contexto: reserva.contexto,
        materialId: reserva.materialId,
        quantidade: reserva.quantidade,
        quantidadeRestante: reserva.quantidadeRestante,
        status: reserva.status,
        origemTipo: reserva.origemTipo,
        origemId: reserva.origemId,
        chaveIdempotencia: reserva.chave,
        payloadCanonico: reserva.payload,
        usuarioId: reserva.usuarioId,
      }).returning();
      return reservaDe(row);
    },
    async salvarReserva(reserva) {
      await tx.update(estoqueReservas).set({ quantidadeRestante: reserva.quantidadeRestante, status: reserva.status }).where(eq(estoqueReservas.id, reserva.id));
    },
    async buscarMovimentoPorChave(empresaId, chave) {
      const [row] = await tx.select().from(estoqueMovimentos).where(and(eq(estoqueMovimentos.empresaId, empresaId), eq(estoqueMovimentos.chaveIdempotencia, chave)));
      return row ? movimentoDe(row) : null;
    },
    async criarMovimento(movimento) {
      const [row] = await tx.insert(estoqueMovimentos).values({
        empresaId: movimento.empresaId,
        tipoEstoque: movimento.tipoEstoque,
        contexto: movimento.contexto,
        materialId: movimento.materialId,
        itemId: movimento.itemId,
        tipoMovimento: movimento.tipoMovimento,
        quantidade: movimento.quantidade,
        saldoAnterior: movimento.saldoAnterior,
        saldoApos: movimento.saldoApos,
        saldoReservadoAnterior: movimento.saldoReservadoAnterior,
        saldoReservadoApos: movimento.saldoReservadoApos,
        reservaId: movimento.reservaId,
        autorizacaoId: movimento.autorizacaoId,
        ordemProducaoId: movimento.ordemProducaoId,
        compraId: movimento.compraId,
        motivo: movimento.motivo,
        referencia: movimento.referencia,
        custoUnitario: movimento.custoUnitario,
        custoMedioAnterior: movimento.custoMedioAnterior,
        custoMedioApos: movimento.custoMedioApos,
        chaveIdempotencia: movimento.chave,
        payloadCanonico: movimento.payload,
        fonteAutorizacao: movimento.fonteAutorizacao,
        usuarioId: movimento.usuarioId,
      }).returning();
      return movimentoDe(row);
    },
    async existeEntradaProduto() {
      return false;
    },
    async materialDaEmpresa(empresaId, materialId) {
      const [row] = await tx.select({ id: materiais.id }).from(materiais).where(and(eq(materiais.id, materialId), eq(materiais.empresaId, empresaId)));
      return Boolean(row);
    },
    async itemDaEmpresa(empresaId, itemId) {
      const [row] = await tx.select({ id: itens.id }).from(itens).where(and(eq(itens.id, itemId), eq(itens.empresaId, empresaId)));
      return Boolean(row);
    },
    async ordemDaEmpresa(empresaId, ordemProducaoId) {
      const [row] = await tx.select({ id: ordensProducao.id }).from(ordensProducao).where(and(eq(ordensProducao.id, ordemProducaoId), eq(ordensProducao.empresaId, empresaId)));
      return Boolean(row);
    },
    async travarAutorizacao(): Promise<AutorizacaoProdutoAcabado | null> {
      return null;
    },
    async criarAutorizacao(): Promise<AutorizacaoProdutoAcabado> {
      throw new ErroEstoque("OPERACAO_NAO_SUPORTADA", "A producao nao autoriza entrada de produto acabado.");
    },
    async salvarAutorizacao() {
      throw new ErroEstoque("OPERACAO_NAO_SUPORTADA", "A producao nao autoriza entrada de produto acabado.");
    },
    async listarReservasPorOrigem(empresaId, origemTipo, origemId) {
      const rows = await tx.select().from(estoqueReservas).where(and(
        eq(estoqueReservas.empresaId, empresaId),
        eq(estoqueReservas.origemTipo, origemTipo),
        eq(estoqueReservas.origemId, origemId),
      ));
      return rows.map(reservaDe);
    },
  };
}
