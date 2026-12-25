import Link from "next/link";
import { and, asc, count, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { calcularPaginacaoCadastro, lerPaginacaoCadastro } from "@/lib/cadastro-paginacao";
import { AcoesCadastro, CadastroFiltros, CadastroPaginacao, CadastroTabelaSecao, SituacaoCadastro, cadastroBusca, cadastroSelect } from "@/components/cadastro-lista";
import { Badge, Flash, PageHeader, Tabela, btn } from "@/components/ui";
import { ehTipoServicoGrafico } from "@/lib/produtos-graficos-cadastro";
import { TIPOS_ITEM, fmtMoeda, fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProdutosServicosGraficosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; familia?: string; situacao?: string; pagina?: string; porPagina?: string; msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("catalogo.visualizar");
  const { q, familia, situacao, pagina, porPagina, msg, erro } = await searchParams;
  const filtroTexto = q?.trim() ? `%${q.trim()}%` : null;
  const situacaoFiltro = situacao === "inativos" ? "inativos" : situacao === "todos" ? "todos" : "ativos";
  const familiaFiltro = familia === "servicos" ? "servicos" : familia === "produtos" ? "produtos" : "todos";
  const paginacaoLida = lerPaginacaoCadastro({ pagina, porPagina });

  const base = [eq(itens.empresaId, s.empresa.id), eq(itens.produtoRevenda, false)];
  if (situacaoFiltro === "ativos") base.push(eq(itens.ativo, true));
  if (situacaoFiltro === "inativos") base.push(eq(itens.ativo, false));
  if (familiaFiltro === "servicos") base.push(or(eq(itens.tipo, "servico"), eq(itens.tipo, "servico_impressao"))!);
  if (familiaFiltro === "produtos") base.push(sql`${itens.tipo} not in ('servico', 'servico_impressao')`);
  if (filtroTexto) {
    base.push(or(
      ilike(itens.nome, filtroTexto),
      ilike(itens.codigo, filtroTexto),
      ilike(itens.categoria, filtroTexto),
    )!);
  }

  const where = and(...base);
  const filtroEmpresa = and(eq(itens.empresaId, s.empresa.id), eq(itens.produtoRevenda, false));
  const [totais, filtrados] = await Promise.all([
    db.select({ total: count() }).from(itens).where(filtroEmpresa),
    db.select({ total: count() }).from(itens).where(where),
  ]);
  const paginacao = calcularPaginacaoCadastro(Number(filtrados[0]?.total ?? 0), paginacaoLida.paginaSolicitada, paginacaoLida.porPagina);
  const lista = paginacao.limite === 0
    ? []
    : await db.select({
      id: itens.id,
      codigo: itens.codigo,
      nome: itens.nome,
      tipo: itens.tipo,
      categoria: itens.categoria,
      naturezaFiscal: itens.naturezaFiscal,
      precoVenda: itens.precoVenda,
      ativo: itens.ativo,
    }).from(itens).where(where).orderBy(asc(itens.tipo), asc(itens.nome)).limit(paginacao.limite).offset(paginacao.offset);

  const podeCriar = temPermissao(s, "catalogo.criar");
  const podeEditar = temPermissao(s, "catalogo.editar");

  return (
    <>
      <PageHeader
        titulo="Produtos e serviços gráficos"
        subtitulo="Cadastro unificado da operação gráfica, com distinção entre produto e serviço"
        acoes={
          <div className="flex flex-wrap gap-2">
            <Link href="/itens" className={btn.secondary}>Catálogo legado</Link>
            {podeCriar && <Link href="/produtos-servicos-graficos/novo" className={btn.primary}>+ Novo item gráfico</Link>}
          </div>
        }
      />
      <Flash msg={msg} erro={erro} />

      <CadastroFiltros>
        <input type="hidden" name="porPagina" value={paginacao.porPagina} />
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, código ou categoria" className={cadastroBusca} />
        <select name="familia" defaultValue={familiaFiltro} className={cadastroSelect}>
          <option value="todos">Produtos e serviços</option>
          <option value="produtos">Só produtos</option>
          <option value="servicos">Só serviços</option>
        </select>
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
              Nenhum item gráfico encontrado{filtroTexto ? " para esta busca" : ""}.
              {podeCriar ? " Use “Novo item gráfico” para cadastrar." : ""}
            </p>
          ) : (
            <CadastroPaginacao
              basePath="/produtos-servicos-graficos"
              pagina={paginacao.pagina}
              totalPaginas={paginacao.totalPaginas}
              porPagina={paginacao.porPagina}
              primeiro={paginacao.primeiro}
              ultimo={paginacao.primeiro + lista.length - 1}
              totalNavegavel={paginacao.totalNavegavel}
              totalEmpresaTexto={`Total gráfico na empresa: ${fmtNum(Number(totais[0]?.total ?? 0), 0)}.`}
              filtros={{ q: q?.trim() || undefined, familia: familiaFiltro, situacao: situacaoFiltro }}
            />
          )
        }
      >
        <Tabela cabecalho={["Código", "Nome", "Tipo", "Natureza fiscal", "Preço", "Situação", "Ações"]} vazio={lista.length === 0}>
          {lista.map((item) => {
            const familiaItem = ehTipoServicoGrafico(item.tipo) ? "Serviço gráfico" : "Produto gráfico";
            return (
              <tr key={item.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-xs text-slate-500">{item.codigo}</td>
                <td className="px-4 py-3 text-sm font-medium">
                  <Link href={`/produtos-servicos-graficos/${item.id}`} className="hover:text-indigo-600">{item.nome}</Link>
                  {item.categoria && <p className="text-xs text-slate-500">{item.categoria}</p>}
                </td>
                <td className="px-4 py-3 text-xs">
                  <div className="flex flex-wrap gap-1">
                    <Badge cor={familiaItem === "Serviço gráfico" ? "bg-violet-100 text-violet-800" : "bg-sky-100 text-sky-800"}>{familiaItem}</Badge>
                    <span className="text-slate-500">{TIPOS_ITEM[item.tipo] ?? item.tipo}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-xs">{item.naturezaFiscal === "servico" ? "NFS-e" : "NF-e"}</td>
                <td className="px-4 py-3 text-sm">{fmtMoeda(item.precoVenda)}</td>
                <td className="px-4 py-3">
                  <SituacaoCadastro ativo={item.ativo} />
                </td>
                <td className="px-4 py-3">
                  <AcoesCadastro href={`/produtos-servicos-graficos/${item.id}`} podeEditar={podeEditar} />
                </td>
              </tr>
            );
          })}
        </Tabela>
      </CadastroTabelaSecao>
    </>
  );
}
