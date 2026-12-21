import { and, count, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import type { ItemCatalogoPdvRow, RepositorioPdvProdutos } from "@/lib/pdv-produtos";

/**
 * Elegíveis no SQL (CG-PDV-07B):
 * - ativo + permite_venda_direta
 * - papelaria (produto_revenda), produto gráfico físico e serviço gráfico (tipos servico*)
 * Insumos (`materiais`) não entram nesta query.
 */
function condicaoElegivelPdv(empresaId: number) {
  return and(
    eq(itens.empresaId, empresaId),
    eq(itens.ativo, true),
    eq(itens.permiteVendaDireta, true),
  );
}

function mapRow(row: {
  id: number;
  nome: string;
  descricao: string | null;
  codigo: string;
  codigoBarras: string | null;
  unidadeComercial: string;
  precoVenda: number | string | null;
  produtoRevenda: boolean;
  tipo: string;
  ativo: boolean;
  permiteVendaDireta: boolean;
  saldoGerencial: string | number | null;
  saldoFiscalDisponivel: string | number | null;
  saldoGerencialDisponivel: string | number | null;
}): ItemCatalogoPdvRow {
  return {
    id: row.id,
    nome: row.nome,
    descricao: row.descricao,
    codigo: row.codigo,
    codigoBarras: row.codigoBarras,
    unidadeComercial: row.unidadeComercial,
    precoVenda: Number(row.precoVenda ?? 0),
    produtoRevenda: row.produtoRevenda,
    tipo: row.tipo,
    ativo: row.ativo,
    permiteVendaDireta: row.permiteVendaDireta,
    saldoGerencial: row.saldoGerencial == null ? null : Number(row.saldoGerencial),
    saldoFiscalDisponivel: row.saldoFiscalDisponivel == null ? 0 : Number(row.saldoFiscalDisponivel),
    saldoGerencialDisponivel:
      row.saldoGerencialDisponivel == null ? 0 : Number(row.saldoGerencialDisponivel),
  };
}

export function repositorioPdvProdutosDb(): RepositorioPdvProdutos {
  return {
    async listar({ empresaId, busca, pagina, limite }) {
      const filtros = [condicaoElegivelPdv(empresaId)];
      if (busca) {
        const like = `%${busca}%`;
        filtros.push(
          or(
            ilike(itens.nome, like),
            ilike(itens.descricao, like),
            ilike(itens.codigo, like),
            ilike(itens.codigoBarras, like),
          )!,
        );
      }
      const where = and(...filtros);

      // Saldo só do ledger gerencial (comercial/gráfico físico). Serviços: sem saldo.
      // As colunas externas são qualificadas com "itens". Dentro da subconsulta,
      // um nome sem qualificação como "id" seria resolvido pela tabela do saldo.
      const saldoExpr = sql<string | null>`(
        SELECT s.saldo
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

      const saldoGerencialDisponivelExpr = sql<string | null>`(
        SELECT GREATEST(s.saldo - s.saldo_reservado, 0)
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

      // Somente o livro fiscal oficial de produto acabado.
      // Não inclui estoque_saldos com contexto gerencial, saldos legados nem movimentacoes_estoque.
      const saldoFiscalDisponivelExpr = sql<string | null>`(
        SELECT GREATEST(s.saldo - s.saldo_reservado, 0)
        FROM estoque_saldos s
        WHERE s.empresa_id = "itens"."empresa_id"
          AND s.item_id = "itens"."id"
          AND s.material_id IS NULL
          AND s.tipo_estoque = 'produto_acabado'
          AND s.contexto = 'fiscal'
          AND "itens"."tipo" NOT IN ('servico', 'servico_impressao')
        LIMIT 1
      )`;

      const [totalRows, rows] = await Promise.all([
        db.select({ total: count() }).from(itens).where(where),
        db
        .select({
          id: itens.id,
          nome: itens.nome,
          descricao: itens.descricao,
          codigo: itens.codigo,
          codigoBarras: itens.codigoBarras,
          unidadeComercial: itens.unidadeComercial,
          precoVenda: itens.precoVenda,
          produtoRevenda: itens.produtoRevenda,
          tipo: itens.tipo,
          ativo: itens.ativo,
          permiteVendaDireta: itens.permiteVendaDireta,
          saldoGerencial: saldoExpr,
          saldoGerencialDisponivel: saldoGerencialDisponivelExpr,
          saldoFiscalDisponivel: saldoFiscalDisponivelExpr,
        })
        .from(itens)
        .where(where)
        .orderBy(itens.nome, itens.id)
        .limit(limite)
        .offset((pagina - 1) * limite),
      ]);

      return {
        itens: rows.map(mapRow),
        total: Number(totalRows[0]?.total ?? 0),
      };
    },
  };
}
