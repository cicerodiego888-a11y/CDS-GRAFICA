import Link from "next/link";
import { and, asc, count, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { AreaIntro, AreaRecursos, AreaResumo } from "@/components/area-modulo";
import { Badge, Flash, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { ehTipoServicoGrafico } from "@/lib/produtos-graficos-cadastro";
import { TIPOS_ITEM, fmtMoeda, fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProdutosServicosGraficosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; familia?: string; situacao?: string; msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("catalogo.visualizar");
  const { q, familia, situacao, msg, erro } = await searchParams;
  const filtroTexto = q?.trim() ? `%${q.trim()}%` : null;
  const situacaoFiltro = situacao === "inativos" ? "inativos" : situacao === "todos" ? "todos" : "ativos";
  const familiaFiltro = familia === "servicos" ? "servicos" : familia === "produtos" ? "produtos" : "todos";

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
  const [totais, produtos, servicos, lista] = await Promise.all([
    db.select({ total: count() }).from(itens).where(filtroEmpresa),
    db.select({ total: count() }).from(itens).where(and(filtroEmpresa, sql`${itens.tipo} not in ('servico', 'servico_impressao')`)),
    db.select({ total: count() }).from(itens).where(and(filtroEmpresa, or(eq(itens.tipo, "servico"), eq(itens.tipo, "servico_impressao")))),
    db.select({
      id: itens.id,
      codigo: itens.codigo,
      nome: itens.nome,
      tipo: itens.tipo,
      categoria: itens.categoria,
      naturezaFiscal: itens.naturezaFiscal,
      precoVenda: itens.precoVenda,
      ativo: itens.ativo,
    }).from(itens).where(where).orderBy(asc(itens.tipo), asc(itens.nome)).limit(300),
  ]);

  const podeCriar = temPermissao(s, "catalogo.criar");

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

      <AreaIntro
        finalidade="Uma única área para o catálogo gráfico. O usuário escolhe se o registro é produto gráfico ou serviço gráfico; cada tipo terá funções específicas (ficha, produção, precificação, fiscal). Não inclui insumos nem produtos de revenda."
        fronteiras={[
          "Fonte: itens com produto_revenda = false.",
          "Produto gráfico e serviço gráfico compartilham a área, com seleção explícita de tipo.",
          "naturezaFiscal (NF-e/NFS-e) é informação fiscal, distinta da finalidade operacional.",
          "Produtos comerciais (revenda) e insumos ficam em outras áreas.",
        ]}
      />

      <AreaResumo>
        <Stat rotulo="Itens gráficos" valor={Number(totais[0]?.total ?? 0)} detalhe="Sem flag de revenda" />
        <Stat rotulo="Produtos" valor={Number(produtos[0]?.total ?? 0)} detalhe="Tipos não serviço" />
        <Stat rotulo="Serviços" valor={Number(servicos[0]?.total ?? 0)} detalhe="servico / servico_impressao" />
        <Stat rotulo="Listados" valor={lista.length} detalhe={filtroTexto ? `Busca: ${q}` : "Até 300"} />
      </AreaResumo>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <AreaRecursos
          recursos={[
            {
              titulo: "Seleção produto gráfico × serviço gráfico",
              descricao: "Cadastro com campos específicos por tipo nesta área.",
              status: "disponivel",
              href: "/produtos-servicos-graficos/novo",
              acao: "Novo item",
            },
            {
              titulo: "Ficha técnica de insumos",
              descricao: "No detalhe do item gráfico, associação somente a materiais da empresa.",
              status: "disponivel",
            },
            {
              titulo: "Orçamentos e pedidos",
              descricao: "Continuam usando o catálogo gráfico nas rotas existentes.",
              status: "parcial",
              href: "/orcamentos",
              acao: "Abrir orçamentos",
            },
          ]}
        />
        <AreaRecursos
          recursos={[
            {
              titulo: "Consulta e busca",
              descricao: "Listagem real excluindo revenda, com filtro por família e situação.",
              status: "disponivel",
            },
            {
              titulo: "Bloqueio de revenda nesta área",
              descricao: "Backend força produtoRevenda = false e rejeita edição de comercial.",
              status: "disponivel",
            },
            {
              titulo: "PDV / OP / estoque nesta sprint",
              descricao: "Fora do escopo. Não há movimento de saldo nesta tela.",
              status: "pendente",
            },
          ]}
        />
      </div>

      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, código ou categoria" className={`${input} max-w-md`} />
        <select name="familia" defaultValue={familiaFiltro} className={`${input} w-auto`}>
          <option value="todos">Produtos e serviços</option>
          <option value="produtos">Só produtos</option>
          <option value="servicos">Só serviços</option>
        </select>
        <select name="situacao" defaultValue={situacaoFiltro} className={`${input} w-auto`}>
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
        <button className={btn.secondary}>Pesquisar</button>
      </form>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Catálogo gráfico</h2>
        </header>
        <div className="p-5">
          <Tabela cabecalho={["Código", "Nome", "Tipo", "Natureza fiscal", "Preço", "Situação"]} vazio={lista.length === 0}>
            {lista.map((item) => {
              const familiaItem = ehTipoServicoGrafico(item.tipo) ? "Serviço gráfico" : "Produto gráfico";
              return (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-mono text-xs text-slate-500">{item.codigo}</td>
                  <td className="px-4 py-2 text-sm font-medium">
                    <Link href={`/produtos-servicos-graficos/${item.id}`} className="hover:text-indigo-600">{item.nome}</Link>
                    {item.categoria && <p className="text-xs text-slate-500">{item.categoria}</p>}
                  </td>
                  <td className="px-4 py-2 text-xs">
                    <div className="flex flex-wrap gap-1">
                      <Badge cor={familiaItem === "Serviço gráfico" ? "bg-violet-100 text-violet-800" : "bg-sky-100 text-sky-800"}>{familiaItem}</Badge>
                      <span className="text-slate-500">{TIPOS_ITEM[item.tipo] ?? item.tipo}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-xs">{item.naturezaFiscal === "servico" ? "NFS-e" : "NF-e"}</td>
                  <td className="px-4 py-2 text-sm">{fmtMoeda(item.precoVenda)}</td>
                  <td className="px-4 py-2">
                    <Badge cor={item.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>
                      {item.ativo ? "Ativo" : "Inativo"}
                    </Badge>
                  </td>
                </tr>
              );
            })}
          </Tabela>
          {lista.length === 0 && (
            <p className="mt-3 text-sm text-slate-500">
              Nenhum item gráfico encontrado{filtroTexto ? " para esta busca" : ""}.
              {podeCriar ? " Use “Novo item gráfico” para cadastrar." : ""}
            </p>
          )}
          {lista.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              Exibindo {lista.length} registro(s). Total gráfico na empresa: {fmtNum(Number(totais[0]?.total ?? 0), 0)}.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
