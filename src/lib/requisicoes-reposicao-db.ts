import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  estoqueMovimentos,
  itens,
  pdvTerminais,
  requisicoesReposicao,
  requisicoesReposicaoEventos,
  usuarios,
  vendas,
} from "@/db/schema";
import {
  anexarEventosDaEmpresa,
  type EventoReposicaoConsulta,
  type RequisicaoReposicaoConsulta,
} from "@/lib/requisicoes-reposicao-consulta";

const PAGE_SIZE = 50;

export async function consultarRequisicoesReposicao(empresaId: number, paginaSolicitada: number) {
  const [totalRow] = await db
    .select({ total: count() })
    .from(requisicoesReposicao)
    .where(eq(requisicoesReposicao.empresaId, empresaId));
  const total = Number(totalRow?.total ?? 0);
  const totalPaginas = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pagina = Math.min(Math.max(1, paginaSolicitada), totalPaginas);

  const rows = await db
    .select({
      requisicao: requisicoesReposicao,
      produto: {
        codigo: itens.codigo,
        nome: itens.nome,
      },
      venda: {
        numero: vendas.numero,
        origem: vendas.origem,
      },
      movimento: {
        tipoEstoque: estoqueMovimentos.tipoEstoque,
        contexto: estoqueMovimentos.contexto,
        tipoMovimento: estoqueMovimentos.tipoMovimento,
      },
      terminal: {
        codigo: pdvTerminais.codigo,
        nome: pdvTerminais.nome,
      },
    })
    .from(requisicoesReposicao)
    .leftJoin(itens, and(
      eq(itens.id, requisicoesReposicao.produtoId),
      eq(itens.empresaId, requisicoesReposicao.empresaId),
    ))
    .leftJoin(vendas, and(
      eq(vendas.id, requisicoesReposicao.vendaId),
      eq(vendas.empresaId, requisicoesReposicao.empresaId),
    ))
    .leftJoin(estoqueMovimentos, and(
      eq(estoqueMovimentos.id, requisicoesReposicao.movimentoEstoqueId),
      eq(estoqueMovimentos.empresaId, requisicoesReposicao.empresaId),
    ))
    .leftJoin(pdvTerminais, and(
      eq(pdvTerminais.id, requisicoesReposicao.terminalId),
      eq(pdvTerminais.empresaId, requisicoesReposicao.empresaId),
    ))
    .where(eq(requisicoesReposicao.empresaId, empresaId))
    .orderBy(desc(requisicoesReposicao.criadoEm), desc(requisicoesReposicao.id))
    .limit(PAGE_SIZE)
    .offset((pagina - 1) * PAGE_SIZE);

  const ids = rows.map(({ requisicao }) => requisicao.id);
  const eventosRows = ids.length === 0
    ? []
    : await db
      .select({
        evento: requisicoesReposicaoEventos,
        usuarioNome: usuarios.nome,
      })
      .from(requisicoesReposicaoEventos)
      .leftJoin(usuarios, and(
        eq(usuarios.id, requisicoesReposicaoEventos.usuarioId),
        eq(usuarios.empresaId, requisicoesReposicaoEventos.empresaId),
      ))
      .where(and(
        eq(requisicoesReposicaoEventos.empresaId, empresaId),
        inArray(requisicoesReposicaoEventos.requisicaoId, ids),
      ))
      .orderBy(asc(requisicoesReposicaoEventos.criadoEm), asc(requisicoesReposicaoEventos.id));

  const requisicoes: RequisicaoReposicaoConsulta[] = rows.map((row) => ({
    ...row.requisicao,
    produto: row.produto,
    venda: row.venda,
    movimento: row.movimento,
    terminal: row.terminal,
  }));
  const eventos: EventoReposicaoConsulta[] = eventosRows.map(({ evento, usuarioNome }) => ({
    ...evento,
    usuarioNome,
  }));

  return {
    requisicoes: anexarEventosDaEmpresa(empresaId, requisicoes, eventos),
    total,
    pagina,
    totalPaginas,
    pageSize: PAGE_SIZE,
  };
}
