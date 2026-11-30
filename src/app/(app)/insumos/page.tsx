import Link from "next/link";
import { and, asc, count, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { materiais } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { AreaIntro, AreaRecursos, AreaResumo } from "@/components/area-modulo";
import { Badge, Flash, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function InsumosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; situacao?: string; msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("estoque.consultar");
  const { q, situacao, msg, erro } = await searchParams;
  const filtro = q?.trim() ? `%${q.trim()}%` : null;
  const situacaoFiltro = situacao === "inativos" ? "inativos" : situacao === "todos" ? "todos" : "ativos";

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
  const [totais, ativos, lista] = await Promise.all([
    db.select({ total: count() }).from(materiais).where(eq(materiais.empresaId, s.empresa.id)),
    db.select({ total: count() }).from(materiais).where(and(eq(materiais.empresaId, s.empresa.id), eq(materiais.ativo, true))),
    db.select({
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
      .limit(300),
  ]);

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

      <AreaIntro
        finalidade="Esta área concentra o cadastro e o acompanhamento de insumos (papel, lona, tinta, bobina e afins). Insumos não são vendidos no PDV e não se misturam com produtos comerciais nem com o catálogo gráfico."
        fronteiras={[
          "Pertence à tabela materiais.",
          "Não aparece como produto de balcão ou revenda.",
          "Consumo ocorre na produção, via ficha técnica e reservas.",
          "Este cadastro não altera saldo nem estoque fiscal.",
          "Controle gerencial de saldo fica no módulo Estoque gerencial (contexto gerencial).",
        ]}
      />

      <AreaResumo>
        <Stat rotulo="Insumos na empresa" valor={Number(totais[0]?.total ?? 0)} detalhe="Cadastros em materiais" />
        <Stat rotulo="Ativos" valor={Number(ativos[0]?.total ?? 0)} detalhe="Disponíveis para produção" />
        <Stat rotulo="Listados" valor={lista.length} detalhe={filtro ? `Busca: ${q}` : "Até 300 registros"} />
      </AreaResumo>

      <div className="mb-6">
        <AreaRecursos
          recursos={[
            {
              titulo: "Cadastro exclusivo de insumos",
              descricao: "Criar, editar, visualizar e ativar/inativar insumos em materiais, sem gravar em itens.",
              status: "disponivel",
              href: "/insumos/novo",
              acao: "Novo insumo",
            },
            {
              titulo: "Consulta e busca",
              descricao: "Listagem real com pesquisa por código, nome e categoria.",
              status: "disponivel",
            },
            {
              titulo: "Movimentação e inventário gerencial",
              descricao: "Entradas, saídas e inventário no contexto gerencial serão operados pelo Estoque gerencial.",
              status: "parcial",
              href: "/estoque-gerencial",
              acao: "Ir ao estoque",
            },
            {
              titulo: "Compras de insumos",
              descricao: "Pedidos de compra e recebimento já existentes continuam em Compras e fornecedores.",
              status: "parcial",
              href: "/compras",
              acao: "Abrir compras",
            },
            {
              titulo: "Integração automática com estoque gerencial",
              descricao: "Saldo inicial e sincronização automática com estoque_saldos ficam para sprints futuras.",
              status: "pendente",
            },
          ]}
        />
      </div>

      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Pesquisar por nome, código ou categoria" className={`${input} max-w-md`} />
        <select name="situacao" defaultValue={situacaoFiltro} className={`${input} w-auto`}>
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
        <button className={btn.secondary}>Pesquisar</button>
      </form>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Insumos cadastrados</h2>
        </header>
        <div className="p-5">
          <Tabela cabecalho={["Código", "Nome", "Categoria", "Unidade", "Est. mín.", "Situação"]} vazio={lista.length === 0}>
            {lista.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="px-4 py-2 font-mono text-xs text-slate-500">{m.codigo}</td>
                <td className="px-4 py-2 text-sm font-medium">
                  <Link href={`/insumos/${m.id}`} className="hover:text-indigo-600">{m.nome}</Link>
                </td>
                <td className="px-4 py-2 text-xs text-slate-600">{m.categoria ?? "—"}</td>
                <td className="px-4 py-2 text-xs">{m.unidade}</td>
                <td className="px-4 py-2 text-xs">{fmtNum(Number(m.estoqueMinimo ?? 0), 2)}</td>
                <td className="px-4 py-2">
                  <Badge cor={m.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>
                    {m.ativo ? "Ativo" : "Inativo"}
                  </Badge>
                </td>
              </tr>
            ))}
          </Tabela>
          {lista.length === 0 && (
            <p className="mt-3 text-sm text-slate-500">
              Nenhum insumo encontrado{filtro ? " para esta busca" : ""}.
              {podeCadastrar ? " Use “Novo insumo” para cadastrar." : ""}
            </p>
          )}
          {lista.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              Exibindo {lista.length} registro(s). Total na empresa: {fmtNum(Number(totais[0]?.total ?? 0), 0)}.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
