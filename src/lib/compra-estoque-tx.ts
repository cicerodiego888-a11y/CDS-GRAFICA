import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { compraItens, compras, contasPagar } from "@/db/schema";
import type { CompraEstoque, CompraItemEstoque, ContaPagarRecebimento, RepositorioCompraEstoque } from "@/lib/compra-estoque";
import { ErroEstoque } from "@/lib/estoque-operacao";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function quatroCasas(valor: string) {
  const encontrado = String(valor).match(/^(\d+)(?:\.(\d+))?$/);
  if (!encontrado) throw new ErroEstoque("DECIMAL_INVALIDO", "Quantidade da compra fora do formato numeric.");
  return `${encontrado[1]}.${(encontrado[2] ?? "").padEnd(4, "0").slice(0, 4)}`;
}

function duasCasas(valor: string) {
  const encontrado = String(valor).match(/^(\d+)(?:\.(\d+))?$/);
  if (!encontrado) throw new ErroEstoque("DECIMAL_INVALIDO", "Valor da compra fora do formato numeric.");
  return `${encontrado[1]}.${(encontrado[2] ?? "").padEnd(2, "0").slice(0, 2)}`;
}

export function repositorioCompraTx(tx: Tx): RepositorioCompraEstoque {
  return {
    comTransacao: (acao) => acao(),
    async travarCompra(empresaId, compraId) {
      const [row] = await tx.select({
        id: compras.id,
        empresaId: compras.empresaId,
        fornecedorId: compras.fornecedorId,
        status: compras.status,
        total: sql<string>`total::text`,
        chaveRecebimento: compras.chaveRecebimento,
        payloadRecebimento: compras.payloadRecebimento,
      }).from(compras).where(and(eq(compras.id, compraId), eq(compras.empresaId, empresaId))).for("update");
      if (!row) return null;
      return {
        id: row.id,
        empresaId: row.empresaId,
        fornecedorId: row.fornecedorId,
        status: row.status,
        total: duasCasas(row.total),
        chaveRecebimento: row.chaveRecebimento,
        payloadRecebimento: row.payloadRecebimento,
      } satisfies CompraEstoque;
    },
    async listarItens(compraId) {
      const rows = await tx.select({
        id: compraItens.id,
        compraId: compraItens.compraId,
        materialId: compraItens.materialId,
        quantidade: sql<string>`quantidade::text`,
        custoUnitario: sql<string>`custo_unitario::text`,
      }).from(compraItens).where(eq(compraItens.compraId, compraId));
      return rows.map((row): CompraItemEstoque => ({
        id: row.id,
        compraId: row.compraId,
        materialId: row.materialId,
        quantidade: quatroCasas(row.quantidade),
        custoUnitario: quatroCasas(row.custoUnitario),
      }));
    },
    async marcarRecebida(entrada) {
      const [row] = await tx.update(compras).set({
        status: "recebida",
        recebidaEm: new Date(),
        chaveRecebimento: entrada.chaveRecebimento,
        payloadRecebimento: entrada.payloadRecebimento,
      }).where(and(eq(compras.id, entrada.compraId), eq(compras.empresaId, entrada.empresaId))).returning({
        id: compras.id,
        empresaId: compras.empresaId,
        fornecedorId: compras.fornecedorId,
        status: compras.status,
        total: sql<string>`total::text`,
        chaveRecebimento: compras.chaveRecebimento,
        payloadRecebimento: compras.payloadRecebimento,
      });
      if (!row) throw new ErroEstoque("EMPRESA_INVALIDA", "Compra nao encontrada na empresa da sessao.");
      return {
        id: row.id,
        empresaId: row.empresaId,
        fornecedorId: row.fornecedorId,
        status: row.status,
        total: duasCasas(row.total),
        chaveRecebimento: row.chaveRecebimento,
        payloadRecebimento: row.payloadRecebimento,
      };
    },
    async criarContaPagar(entrada) {
      const [row] = await tx.insert(contasPagar).values({
        empresaId: entrada.empresaId,
        fornecedorId: entrada.fornecedorId,
        compraId: entrada.compraId,
        descricao: entrada.descricao,
        categoria: entrada.categoria,
        valor: Number(entrada.valor),
        vencimento: entrada.vencimento,
      }).returning({
        id: contasPagar.id,
        empresaId: contasPagar.empresaId,
        fornecedorId: contasPagar.fornecedorId,
        compraId: contasPagar.compraId,
        descricao: contasPagar.descricao,
        categoria: contasPagar.categoria,
        valor: sql<string>`valor::text`,
        vencimento: contasPagar.vencimento,
      });
      return {
        id: row.id,
        empresaId: row.empresaId,
        fornecedorId: row.fornecedorId ?? 0,
        compraId: row.compraId ?? entrada.compraId,
        descricao: row.descricao,
        categoria: row.categoria ?? entrada.categoria,
        valor: duasCasas(row.valor),
        vencimento: String(row.vencimento),
      } satisfies ContaPagarRecebimento;
    },
  };
}
