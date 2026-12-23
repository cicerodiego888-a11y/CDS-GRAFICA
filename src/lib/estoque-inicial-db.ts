import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  estoqueGerencialMovimentos,
  estoqueGerencialSaldos,
  estoqueMovimentos,
  estoqueSaldos,
} from "@/db/schema";
import {
  ErroEstoqueInicial,
  type IdentidadeEstoqueInicial,
  type MovimentoEstoqueInicial,
  type NovoMovimentoEstoqueInicial,
  type RepositorioEstoqueInicial,
  type RepositorioEstoqueInicialTx,
  type SaldoEstoqueInicial,
} from "@/lib/estoque-inicial";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function quatroCasas(valor: string): string {
  const m = String(valor).trim().match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) throw new ErroEstoqueInicial("QUANTIDADE_INVALIDA", "Saldo fora do formato numeric(14,4).");
  return `${m[1]}.${(m[2] ?? "").padEnd(4, "0").slice(0, 4)}`;
}

function filtroFiscal(empresaId: number, identidade: IdentidadeEstoqueInicial) {
  return and(
    eq(estoqueSaldos.empresaId, empresaId),
    eq(estoqueSaldos.tipoEstoque, identidade.tipoEstoque),
    eq(estoqueSaldos.contexto, "fiscal"),
    identidade.materialId == null ? isNull(estoqueSaldos.materialId) : eq(estoqueSaldos.materialId, identidade.materialId),
    identidade.itemId == null ? isNull(estoqueSaldos.itemId) : eq(estoqueSaldos.itemId, identidade.itemId),
  );
}

function filtroGerencial(empresaId: number, identidade: IdentidadeEstoqueInicial) {
  return and(
    eq(estoqueGerencialSaldos.empresaId, empresaId),
    eq(estoqueGerencialSaldos.grupoCatalogo, identidade.grupoCatalogo),
    identidade.materialId == null ? isNull(estoqueGerencialSaldos.materialId) : eq(estoqueGerencialSaldos.materialId, identidade.materialId),
    identidade.itemId == null ? isNull(estoqueGerencialSaldos.itemId) : eq(estoqueGerencialSaldos.itemId, identidade.itemId),
  );
}

function saldoFiscalDe(row: typeof estoqueSaldos.$inferSelect): SaldoEstoqueInicial {
  return {
    id: row.id,
    empresaId: row.empresaId,
    saldo: quatroCasas(row.saldo),
    saldoReservado: quatroCasas(row.saldoReservado),
    custoMedio: quatroCasas(row.custoMedio),
  };
}

function saldoGerencialDe(row: typeof estoqueGerencialSaldos.$inferSelect): SaldoEstoqueInicial {
  return {
    id: row.id,
    empresaId: row.empresaId,
    saldo: quatroCasas(row.saldo),
    saldoReservado: quatroCasas(row.saldoReservado),
    custoMedio: quatroCasas(row.custoMedio),
  };
}

function movimentoDe(row: {
  id: number;
  chaveIdempotencia: string;
  payloadCanonico: string;
  saldoApos: string;
}): MovimentoEstoqueInicial {
  return {
    id: row.id,
    chaveIdempotencia: row.chaveIdempotencia,
    payloadCanonico: row.payloadCanonico,
    saldoApos: quatroCasas(row.saldoApos),
  };
}

export function repositorioEstoqueInicialTx(tx: Tx): RepositorioEstoqueInicialTx {
  return {
    async travarSaldo(ledger, empresaId, identidade) {
      if (ledger === "fiscal") {
        const [row] = await tx.select().from(estoqueSaldos)
          .where(filtroFiscal(empresaId, identidade)).for("update");
        return row ? saldoFiscalDe(row) : null;
      }
      const [row] = await tx.select().from(estoqueGerencialSaldos)
        .where(filtroGerencial(empresaId, identidade)).for("update");
      return row ? saldoGerencialDe(row) : null;
    },

    async criarSaldo(ledger, dados) {
      if (ledger === "fiscal") {
        const [row] = await tx.insert(estoqueSaldos).values({
          empresaId: dados.empresaId,
          tipoEstoque: dados.identidade.tipoEstoque,
          contexto: "fiscal",
          materialId: dados.identidade.materialId,
          itemId: dados.identidade.itemId,
          saldo: dados.saldo,
          saldoReservado: "0.0000",
          custoMedio: dados.custoMedio,
          fonteClassificacao: "explicita",
        }).returning();
        return saldoFiscalDe(row);
      }
      const [row] = await tx.insert(estoqueGerencialSaldos).values({
        empresaId: dados.empresaId,
        grupoCatalogo: dados.identidade.grupoCatalogo,
        materialId: dados.identidade.materialId,
        itemId: dados.identidade.itemId,
        saldo: dados.saldo,
        saldoReservado: "0.0000",
        custoMedio: dados.custoMedio,
      }).returning();
      return saldoGerencialDe(row);
    },

    async salvarSaldo(ledger, saldo) {
      if (ledger === "fiscal") {
        await tx.update(estoqueSaldos).set({ saldo: saldo.saldo })
          .where(and(eq(estoqueSaldos.id, saldo.id), eq(estoqueSaldos.empresaId, saldo.empresaId)));
        return;
      }
      await tx.update(estoqueGerencialSaldos)
        .set({ saldo: saldo.saldo, atualizadoEm: new Date() })
        .where(and(eq(estoqueGerencialSaldos.id, saldo.id), eq(estoqueGerencialSaldos.empresaId, saldo.empresaId)));
    },

    async buscarMovimentoPorChave(ledger, empresaId, chave) {
      if (ledger === "fiscal") {
        const [row] = await tx.select({
          id: estoqueMovimentos.id,
          chaveIdempotencia: estoqueMovimentos.chaveIdempotencia,
          payloadCanonico: estoqueMovimentos.payloadCanonico,
          saldoApos: estoqueMovimentos.saldoApos,
        }).from(estoqueMovimentos).where(and(
          eq(estoqueMovimentos.empresaId, empresaId),
          eq(estoqueMovimentos.chaveIdempotencia, chave),
        )).limit(1);
        return row ? movimentoDe(row) : null;
      }
      const [row] = await tx.select({
        id: estoqueGerencialMovimentos.id,
        chaveIdempotencia: estoqueGerencialMovimentos.chaveIdempotencia,
        payloadCanonico: estoqueGerencialMovimentos.payloadCanonico,
        saldoApos: estoqueGerencialMovimentos.saldoApos,
      }).from(estoqueGerencialMovimentos).where(and(
        eq(estoqueGerencialMovimentos.empresaId, empresaId),
        eq(estoqueGerencialMovimentos.chaveIdempotencia, chave),
      )).limit(1);
      return row ? movimentoDe(row) : null;
    },

    async criarMovimento(ledger, mov: NovoMovimentoEstoqueInicial) {
      if (ledger === "fiscal") {
        const [row] = await tx.insert(estoqueMovimentos).values({
          empresaId: mov.empresaId,
          tipoEstoque: mov.identidade.tipoEstoque,
          contexto: "fiscal",
          materialId: mov.identidade.materialId,
          itemId: mov.identidade.itemId,
          tipoMovimento: mov.tipoMovimento,
          quantidade: mov.quantidade,
          saldoAnterior: mov.saldoAnterior,
          saldoApos: mov.saldoApos,
          saldoReservadoAnterior: mov.saldoReservadoAnterior,
          saldoReservadoApos: mov.saldoReservadoApos,
          motivo: mov.motivo,
          referencia: mov.referencia,
          custoUnitario: null,
          custoMedioAnterior: mov.custoMedioAnterior,
          custoMedioApos: mov.custoMedioApos,
          chaveIdempotencia: mov.chaveIdempotencia,
          payloadCanonico: mov.payloadCanonico,
          fonteAutorizacao: "explicita",
          usuarioId: mov.usuarioId,
        }).returning({
          id: estoqueMovimentos.id,
          chaveIdempotencia: estoqueMovimentos.chaveIdempotencia,
          payloadCanonico: estoqueMovimentos.payloadCanonico,
          saldoApos: estoqueMovimentos.saldoApos,
        });
        return movimentoDe(row);
      }
      const [row] = await tx.insert(estoqueGerencialMovimentos).values({
        empresaId: mov.empresaId,
        grupoCatalogo: mov.identidade.grupoCatalogo,
        materialId: mov.identidade.materialId,
        itemId: mov.identidade.itemId,
        tipoMovimento: mov.tipoMovimento,
        quantidade: mov.quantidade,
        saldoAnterior: mov.saldoAnterior,
        saldoApos: mov.saldoApos,
        saldoReservadoAnterior: mov.saldoReservadoAnterior,
        saldoReservadoApos: mov.saldoReservadoApos,
        custoUnitario: null,
        custoMedioAnterior: mov.custoMedioAnterior,
        custoMedioApos: mov.custoMedioApos,
        motivo: mov.motivo,
        referencia: mov.referencia,
        origemTipo: "cadastro_catalogo",
        origemId: mov.origemId,
        chaveIdempotencia: mov.chaveIdempotencia,
        payloadCanonico: mov.payloadCanonico,
        usuarioId: mov.usuarioId,
      }).returning({
        id: estoqueGerencialMovimentos.id,
        chaveIdempotencia: estoqueGerencialMovimentos.chaveIdempotencia,
        payloadCanonico: estoqueGerencialMovimentos.payloadCanonico,
        saldoApos: estoqueGerencialMovimentos.saldoApos,
      });
      return movimentoDe(row);
    },
  };
}

export function repositorioEstoqueInicialDb(): RepositorioEstoqueInicial {
  return {
    comTransacao: (acao) => db.transaction((tx) => acao(repositorioEstoqueInicialTx(tx))),
  };
}

/** Lê os saldos atuais dos dois estoques para pré-preencher a edição do cadastro. */
export async function consultarSaldosEstoqueInicialCatalogo(
  empresaId: number,
  alvo:
    | { tipo: "item"; itemId: number; produtoRevenda: boolean }
    | { tipo: "material"; materialId: number },
): Promise<{ fiscal: string; gerencial: string }> {
  const identidade: IdentidadeEstoqueInicial =
    alvo.tipo === "material"
      ? { tipoEstoque: "materia_prima", grupoCatalogo: "insumo", materialId: alvo.materialId, itemId: null }
      : {
          tipoEstoque: "produto_acabado",
          grupoCatalogo: alvo.produtoRevenda ? "produto_comercial" : "produto_grafico",
          materialId: null,
          itemId: alvo.itemId,
        };

  const [fiscal] = await db.select({ saldo: estoqueSaldos.saldo }).from(estoqueSaldos)
    .where(filtroFiscal(empresaId, identidade)).limit(1);
  const [gerencial] = await db.select({ saldo: estoqueGerencialSaldos.saldo }).from(estoqueGerencialSaldos)
    .where(filtroGerencial(empresaId, identidade)).limit(1);

  return {
    fiscal: fiscal ? quatroCasas(fiscal.saldo) : "0.0000",
    gerencial: gerencial ? quatroCasas(gerencial.saldo) : "0.0000",
  };
}
