import Link from "next/link";
import { and, asc, count, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { calcularPaginacaoCadastro, lerPaginacaoCadastro } from "@/lib/cadastro-paginacao";
import { AcoesCadastro, CadastroFiltros, CadastroPaginacao, CadastroTabelaSecao, SituacaoCadastro, cadastroBusca, cadastroSelect } from "@/components/cadastro-lista";
import { Flash, PageHeader, Tabela, btn } from "@/components/ui";
import { fmtMoeda, fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProdutosComerciaisPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; situacao?: string; pagina?: string; porPagina?: string; msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("catalogo.visualizar");
  const { q, situacao, pagina, porPagina, msg, erro } = await searchParams;
  const filtroTexto = q?.trim() ? `%${q.trim()}%` : null;
  const situacaoFiltro = situacao === "inativos" ? "inativos" : situacao === "todos" ? "todos" : "ativos";
  const paginacaoLida = lerPaginacaoCadastro({ pagina, porPagina });

  const base = [eq(itens.empresaId, s.empresa.id), eq(itens.produtoRevenda, true)];
  if (situacaoFiltro === "ativos") base.push(eq(itens.ativo, true));
  if (situacaoFiltro === "inativos") base.push(eq(itens.ativo, false));
  if (filtroTexto) {
    base.push(or(
      ilike(itens.nome, filtroTexto),
      ilike(itens.codigo, filtroTexto),
      ilike(itens.codigoBarras, filtroTexto),
      ilike(itens.categoria, filtroTexto),
    )!);
  }

  const where = and(...base);
  const [totais, filtrados] = await Promise.all([
    db.select({ total: count() }).from(itens).where(and(eq(itens.empresaId, s.empresa.id), eq(itens.produtoRevenda, true))),
    db.select({ total: count() }).from(itens).where(where),
  ]);
  const paginacao = calcularPaginacaoCadastro(Number(filtrados[0]?.total ?? 0), paginacaoLida.paginaSolicitada, paginacaoLida.porPagina);
  const lista = paginacao.limite === 0
    ? []
    : await db.select({
      id: itens.id,
      codigo: itens.codigo,
      codigoBarras: itens.codigoBarras,
      nome: itens.nome,
      categoria: itens.categoria,
      unidadeComercial: itens.unidadeComercial,
      precoVenda: itens.precoVenda,
      ativo: itens.ativo,
    }).from(itens).where(where).orderBy(asc(itens.categoria), asc(itens.nome)).limit(paginacao.limite).offset(paginacao.offset);

  const podeCriar = temPermissao(s, "catalogo.criar");
  const podeEditar = temPermissao(s, "catalogo.editar");

  return (
    <>
      <PageHeader
        titulo="Produtos comerciais"
        subtitulo="Itens comprados prontos para revenda (papelaria e afins)"
        acoes={
          <div className="flex flex-wrap gap-2">
            <Link href="/itens" className={btn.secondary}>Catálogo legado</Link>
            {podeCriar && <Link href="/produtos-comerciais/novo" className={btn.primary}>+ Novo produto comercial</Link>}
          </div>
        }
      />
      <Flash msg={msg} erro={erro} />

      <CadastroFiltros>
        <input type="hidden" name="porPagina" value={paginacao.porPagina} />
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, código, barras ou categoria" className={cadastroBusca} />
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
              Nenhum produto comercial encontrado{filtroTexto ? " para esta busca" : ""}.
              {podeCriar ? " Use “Novo produto comercial” para cadastrar." : ""}
            </p>
          ) : (
            <CadastroPaginacao
              basePath="/produtos-comerciais"
              pagina={paginacao.pagina}
              totalPaginas={paginacao.totalPaginas}
              porPagina={paginacao.porPagina}
              primeiro={paginacao.primeiro}
              ultimo={paginacao.primeiro + lista.length - 1}
              totalNavegavel={paginacao.totalNavegavel}
              totalEmpresaTexto={`Total de revenda na empresa: ${fmtNum(Number(totais[0]?.total ?? 0), 0)}.`}
              filtros={{ q: q?.trim() || undefined, situacao: situacaoFiltro }}
            />
          )
        }
      >
        <Tabela cabecalho={["Código", "Produto", "Categoria", "Unidade", "Preço", "Situação", "Ações"]} vazio={lista.length === 0}>
          {lista.map((item) => (
            <tr key={item.id} className="hover:bg-slate-50">
              <td className="px-4 py-3 font-mono text-xs text-slate-500">
                {item.codigo}
                {item.codigoBarras && <p className="mt-1 text-[10px] text-slate-400">{item.codigoBarras}</p>}
              </td>
              <td className="px-4 py-3 text-sm font-medium">
                <Link href={`/produtos-comerciais/${item.id}`} className="hover:text-indigo-600">{item.nome}</Link>
              </td>
              <td className="px-4 py-3 text-xs text-slate-600">{item.categoria ?? "—"}</td>
              <td className="px-4 py-3 text-xs">{item.unidadeComercial}</td>
              <td className="px-4 py-3 text-sm">{fmtMoeda(item.precoVenda)}</td>
              <td className="px-4 py-3">
                <SituacaoCadastro ativo={item.ativo} />
              </td>
              <td className="px-4 py-3">
                <AcoesCadastro href={`/produtos-comerciais/${item.id}`} podeEditar={podeEditar} />
              </td>
            </tr>
          ))}
        </Tabela>
      </CadastroTabelaSecao>
    </>
  );
}
