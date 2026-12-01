import Link from "next/link";
import { and, asc, count, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { AreaIntro, AreaRecursos, AreaResumo } from "@/components/area-modulo";
import { Badge, Flash, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { fmtMoeda, fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProdutosComerciaisPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; situacao?: string; msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("catalogo.visualizar");
  const { q, situacao, msg, erro } = await searchParams;
  const filtroTexto = q?.trim() ? `%${q.trim()}%` : null;
  const situacaoFiltro = situacao === "inativos" ? "inativos" : situacao === "todos" ? "todos" : "ativos";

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
  const [totais, ativos, lista] = await Promise.all([
    db.select({ total: count() }).from(itens).where(and(eq(itens.empresaId, s.empresa.id), eq(itens.produtoRevenda, true))),
    db.select({ total: count() }).from(itens).where(and(
      eq(itens.empresaId, s.empresa.id),
      eq(itens.produtoRevenda, true),
      eq(itens.ativo, true),
    )),
    db.select({
      id: itens.id,
      codigo: itens.codigo,
      codigoBarras: itens.codigoBarras,
      nome: itens.nome,
      categoria: itens.categoria,
      unidadeComercial: itens.unidadeComercial,
      precoVenda: itens.precoVenda,
      ativo: itens.ativo,
    }).from(itens).where(where).orderBy(asc(itens.categoria), asc(itens.nome)).limit(300),
  ]);

  const podeCriar = temPermissao(s, "catalogo.criar");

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

      <AreaIntro
        finalidade="Área exclusiva para produtos comerciais de revenda. São itens do catálogo com finalidade de papelaria/revenda, separados dos insumos de produção e dos produtos ou serviços gráficos."
        fronteiras={[
          "Fonte de dados: itens com produto_revenda = true.",
          "Finalidade comercial não é determinada por naturezaFiscal.",
          "Não se misturam com insumos (materiais).",
          "Esta tela não movimenta estoque nem integra PDV.",
        ]}
      />

      <AreaResumo>
        <Stat rotulo="Produtos comerciais" valor={Number(totais[0]?.total ?? 0)} detalhe="Marcados como revenda" />
        <Stat rotulo="Ativos" valor={Number(ativos[0]?.total ?? 0)} detalhe="Disponíveis para venda futura" />
        <Stat rotulo="Listados" valor={lista.length} detalhe={filtroTexto ? `Busca: ${q}` : "Até 300 registros"} />
      </AreaResumo>

      <div className="mb-6">
        <AreaRecursos
          recursos={[
            {
              titulo: "Cadastro exclusivo de produtos comerciais",
              descricao: "Criar, editar, visualizar e ativar/inativar somente itens com finalidade de revenda.",
              status: "disponivel",
              href: "/produtos-comerciais/novo",
              acao: "Novo produto",
            },
            {
              titulo: "Consulta e busca",
              descricao: "Listagem real filtrada por produto_revenda = true, com pesquisa por código, barras, nome e categoria.",
              status: "disponivel",
            },
            {
              titulo: "Catálogo legado unificado",
              descricao: "O cadastro genérico em /itens permanece para compatibilidade; esta área é a entrada preferencial de revenda.",
              status: "parcial",
              href: "/itens",
              acao: "Abrir catálogo",
            },
            {
              titulo: "PDV e baixa automática na venda",
              descricao: "Não implementados. Não há tela de balcão nesta sprint.",
              status: "pendente",
            },
            {
              titulo: "Integração com estoque gerencial",
              descricao: "Movimentação e saldo gerencial de revenda ficam para sprints futuras.",
              status: "pendente",
            },
          ]}
        />
      </div>

      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, código, barras ou categoria" className={`${input} max-w-md`} />
        <select name="situacao" defaultValue={situacaoFiltro} className={`${input} w-auto`}>
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
        <button className={btn.secondary}>Pesquisar</button>
      </form>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Produtos comerciais</h2>
        </header>
        <div className="p-5">
          <Tabela cabecalho={["Código", "Produto", "Categoria", "Unidade", "Preço", "Situação"]} vazio={lista.length === 0}>
            {lista.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50">
                <td className="px-4 py-2 font-mono text-xs text-slate-500">
                  {item.codigo}
                  {item.codigoBarras && <p className="mt-1 text-[10px] text-slate-400">{item.codigoBarras}</p>}
                </td>
                <td className="px-4 py-2 text-sm font-medium">
                  <Link href={`/produtos-comerciais/${item.id}`} className="hover:text-indigo-600">{item.nome}</Link>
                </td>
                <td className="px-4 py-2 text-xs text-slate-600">{item.categoria ?? "—"}</td>
                <td className="px-4 py-2 text-xs">{item.unidadeComercial}</td>
                <td className="px-4 py-2 text-sm">{fmtMoeda(item.precoVenda)}</td>
                <td className="px-4 py-2">
                  <Badge cor={item.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>
                    {item.ativo ? "Ativo" : "Inativo"}
                  </Badge>
                </td>
              </tr>
            ))}
          </Tabela>
          {lista.length === 0 && (
            <p className="mt-3 text-sm text-slate-500">
              Nenhum produto comercial encontrado{filtroTexto ? " para esta busca" : ""}.
              {podeCriar ? " Use “Novo produto comercial” para cadastrar." : ""}
            </p>
          )}
          {lista.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              Exibindo {lista.length} registro(s). Total de revenda na empresa: {fmtNum(Number(totais[0]?.total ?? 0), 0)}.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
