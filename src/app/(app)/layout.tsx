import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { notificacoes } from "@/db/schema";
import { getSessao, PERFIS, temPermissao } from "@/lib/auth";
import { Sidebar } from "@/components/sidebar";
import { sairAction } from "@/app/login/actions";
import { Notificacoes } from "@/components/notificacoes";
import { F12Controle, F12Provider } from "@/components/f12-contexto";
import { garantirDadosIniciais } from "@/db/garantir-dados-iniciais";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await garantirDadosIniciais();
  const sessao = await getSessao();
  if (!sessao) redirect("/login");

  const avisos = await db
    .select()
    .from(notificacoes)
    .where(and(eq(notificacoes.empresaId, sessao.empresa.id), eq(notificacoes.lida, false), or(isNull(notificacoes.usuarioId), eq(notificacoes.usuarioId, sessao.usuario.id))))
    .orderBy(desc(notificacoes.criadoEm))
    .limit(10);

  return (
    <F12Provider
      empresaId={sessao.empresa.id}
      empresaNome={sessao.empresa.nomeFantasia ?? sessao.empresa.razaoSocial}
      podeConsultarF12={temPermissao(sessao, "configuracoes.consultar")}
      podeAlterarF12={temPermissao(sessao, "configuracoes.alterar")}
    >
      <div className="flex min-h-screen">
        <Sidebar permissoes={sessao.usuario.permissoes} perfil={sessao.usuario.perfil} empresa={sessao.empresa.nomeFantasia ?? sessao.empresa.razaoSocial} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
            <form action="/pesquisa" className="flex items-center gap-2">
              <input name="q" placeholder="Pesquisar clientes, orçamentos, pedidos..." className="w-80 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none" />
            </form>
            <div className="flex items-center gap-4">
              <F12Controle />
              <Notificacoes itens={avisos.map((a) => ({ id: a.id, titulo: a.titulo, mensagem: a.mensagem, link: a.link, criadoEm: a.criadoEm.toISOString() }))} />
              <div className="text-right">
                <p className="text-sm font-semibold text-slate-800">{sessao.usuario.nome}</p>
                <p className="text-xs text-slate-500">{PERFIS[sessao.usuario.perfil]?.nome ?? sessao.usuario.perfil}</p>
              </div>
              <form action={sairAction}>
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">Sair</button>
              </form>
            </div>
          </header>
          <main className="flex-1 p-6">{children}</main>
        </div>
      </div>
    </F12Provider>
  );
}
