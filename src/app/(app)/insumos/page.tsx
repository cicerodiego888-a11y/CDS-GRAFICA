import Link from "next/link";
import { and, asc, count, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { materiais } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { calcularPaginacaoCadastro, lerPaginacaoCadastro } from "@/lib/cadastro-paginacao";
import { AcoesCadastro, CadastroFiltros, CadastroPaginacao, CadastroTabelaSecao, SituacaoCadastro, cadastroBusca, cadastroSelect } from "@/components/cadastro-lista";
import { Flash, PageHeader, Tabela, btn } from "@/components/ui";
import { fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function InsumosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; situacao?: string; pagina?: string; porPagina?: string; msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("estoque.consultar");
  const { q, situacao, pagina, porPagina, msg, erro } = await searchParams;
  const filtro = q?.trim() ? `%${q.trim()}%` : null;
  const situacaoFiltro = situacao === "inativos" ? "inativos" : situacao === "todos" ? "todos" : "ativos";
  const paginacaoLida = lerPaginacaoCadastro({ pagina, porPagina });

  const condicoes = [eq(materiais.empresaId, s.empresa.id)];
  if (situacaoFiltro === "ativos") condicoes.push(eq(materiais.ativo, true));
  if (situacaoFiltro === "inativos") condicoes.push(eq(materiais.ativo, false));
  if (filtro) {
    condicoes.push(or(
      ilike(materiais.nome, filtro),
      ilike(materiais.codigo, filtro),
      ilike(materiais.categoria, filtro),
    )!);
  }

  const where = and(...condicoes);
  const [totais, filtrados] = await Promise.all([
    db.select({ total: count() }).from(materiais).where(eq(materiais.empresaId, s.empresa.id)),
    db.select({ total: count() }).from(materiais).where(where),
  ]);
  const paginacao = calcularPaginacaoCadastro(Number(filtrados[0]?.total ?? 0), paginacaoLida.paginaSolicitada, paginacaoLida.porPagina);
  const lista = paginacao.limite === 0
    ? []
    : await db.select({
      id: materiais.id,
      codigo: materiais.codigo,
      nome: materiais.nome,
      categoria: materiais.categoria,
      unidade: materiais.unidade,
      estoqueMinimo: materiais.estoqueMinimo,
      ativo: materiais.ativo,
    }).from(materiais)
      .where(where)
      .orderBy(asc(materiais.categoria), asc(materiais.nome))
      .limit(paginacao.limite)
      .offset(paginacao.offset);

  const podeCadastrar = temPermissao(s, "estoque.ajustar");

  return (
    <>
      <PageHeader
        titulo="Insumos"
        subtitulo="Matérias-primas usadas exclusivamente na produção gráfica"
        acoes={
          <div className="flex flex-wrap gap-2">
            <Link href="/estoque-gerencial" className={btn.secondary}>Ver estoque gerencial</Link>
            {podeCadastrar && <Link href="/insumos/novo" className={btn.primary}>+ Novo insumo</Link>}
          </div>
        }
      />
      <Flash msg={msg} erro={erro} />

      <CadastroFiltros>
        <input type="hidden" name="porPagina" value={paginacao.porPagina} />
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, código ou categoria" className={cadastroBusca} />
        <select name="situacao" defaultValue={situacaoFiltro} className={cadastroSelect}>
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
        <button className={btn.secondary}>Pesquisar</button>
      </CadastroFiltros>

      <CadastroTabelaSecao
        rodape={
          lista.length === 0 ? (
            <p className="text-sm text-slate-500">
              Nenhum insumo encontrado{filtro ? " para esta busca" : ""}.
              {podeCadastrar ? " Use “Novo insumo” para cadastrar." : ""}
            </p>
          ) : (
            <CadastroPaginacao
              basePath="/insumos"
              pagina={paginacao.pagina}
              totalPaginas={paginacao.totalPaginas}
              porPagina={paginacao.porPagina}
              primeiro={paginacao.primeiro}
              ultimo={paginacao.primeiro + lista.length - 1}
              totalNavegavel={paginacao.totalNavegavel}
              totalEmpresaTexto={`Total na empresa: ${fmtNum(Number(totais[0]?.total ?? 0), 0)}.`}
              filtros={{ q: q?.trim() || undefined, situacao: situacaoFiltro }}
            />
          )
        }
      >
        <Tabela cabecalho={["Código", "Nome", "Categoria", "Unidade", "Est. mín.", "Situação", "Ações"]} vazio={lista.length === 0}>
          {lista.map((m) => (
            <tr key={m.id} className="hover:bg-slate-50">
              <td className="px-4 py-3 font-mono text-xs text-slate-500">{m.codigo}</td>
              <td className="px-4 py-3 text-sm font-medium">
                <Link href={`/insumos/${m.id}`} className="hover:text-indigo-600">{m.nome}</Link>
              </td>
              <td className="px-4 py-3 text-xs text-slate-600">{m.categoria ?? "—"}</td>
              <td className="px-4 py-3 text-xs">{m.unidade}</td>
              <td className="px-4 py-3 text-xs">{fmtNum(Number(m.estoqueMinimo ?? 0), 2)}</td>
              <td className="px-4 py-3">
                <SituacaoCadastro ativo={m.ativo} />
              </td>
              <td className="px-4 py-3">
                <AcoesCadastro href={`/insumos/${m.id}`} podeEditar={podeCadastrar} />
              </td>
            </tr>
          ))}
        </Tabela>
      </CadastroTabelaSecao>
    </>
  );
}
