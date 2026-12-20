import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import type { ProdutoCarrinhoRow, RepositorioCarrinhoPdv } from "@/lib/pdv-carrinho";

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

/**
 * Read-only. Só `itens` da empresa.
 * Saldo: exclusivamente `estoque_gerencial_saldos` para não-serviço.
 * Sem materiais / saldo fiscal / itens.saldo_estoque.
 */
export function repositorioCarrinhoPdvDb(): RepositorioCarrinhoPdv {
  return {
    async buscarProdutosPorIds(empresaId, ids) {
      if (ids.length === 0) return [];

      const saldoExpr = sql<string | null>`(
        SELECT s.saldo::text
        FROM estoque_gerencial_saldos s
        WHERE s.empresa_id = "itens"."empresa_id"
          AND s.item_id = "itens"."id"
          AND s.material_id IS NULL
          AND "itens"."tipo" NOT IN ('servico', 'servico_impressao')
          AND (
            ("itens"."produto_revenda" = true AND s.grupo_catalogo = 'produto_comercial')
            OR ("itens"."produto_revenda" = false AND s.grupo_catalogo = 'produto_grafico')
          )
        LIMIT 1
      )`;

      const rows = await db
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
