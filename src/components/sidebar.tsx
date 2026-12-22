"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MENU: { href: string; nome: string; icone: string; permissao: string }[] = [
  { href: "/", nome: "Dashboard", icone: "▦", permissao: "dashboard.visualizar" },
  { href: "/clientes", nome: "Clientes", icone: "👥", permissao: "clientes.visualizar" },
  { href: "/produtos-servicos-graficos", nome: "Produtos e serviços gráficos", icone: "🏷️", permissao: "catalogo.visualizar" },
  { href: "/produtos-comerciais", nome: "Produtos comerciais", icone: "🏪", permissao: "catalogo.visualizar" },
  { href: "/insumos", nome: "Insumos", icone: "🧪", permissao: "estoque.consultar" },
  { href: "/estoque-gerencial", nome: "Estoque gerencial", icone: "📒", permissao: "estoque.consultar" },
  { href: "/requisicoes-reposicao", nome: "Requisições de reposição", icone: "📋", permissao: "estoque.consultar" },
  { href: "/precificacao", nome: "Precificação", icone: "🧮", permissao: "catalogo.visualizar" },
  { href: "/orcamentos", nome: "Orçamentos", icone: "📝", permissao: "orcamentos.visualizar" },
  { href: "/pedidos", nome: "Pedidos", icone: "📦", permissao: "pedidos.visualizar" },
  { href: "/pdv", nome: "PDV", icone: "▦", permissao: "pdv.visualizar" },
  { href: "/gerenciamento-caixa", nome: "Gerenciamento de Caixa", icone: "🏧", permissao: "pdv.visualizar" },
  { href: "/producao", nome: "Produção", icone: "🖨️", permissao: "producao.visualizar" },
  { href: "/arquivos", nome: "Artes e arquivos", icone: "🎨", permissao: "arquivos.visualizar" },
  { href: "/compras", nome: "Compras e fornecedores", icone: "🛒", permissao: "compras.visualizar" },
  { href: "/central-entradas-nfe", nome: "Central de Entradas NF-e", icone: "📥", permissao: "fiscal.consultar" },
  { href: "/financeiro", nome: "Financeiro", icone: "💰", permissao: "financeiro.visualizar" },
  { href: "/fiscal", nome: "Fiscal — NF-e / NFS-e", icone: "🧾", permissao: "fiscal.consultar" },
  { href: "/relatorios", nome: "Relatórios", icone: "📊", permissao: "relatorios.visualizar" },
  { href: "/usuarios", nome: "Usuários e permissões", icone: "🔐", permissao: "usuarios.visualizar" },
  { href: "/configuracoes", nome: "Configurações", icone: "⚙️", permissao: "configuracoes.consultar" },
  { href: "/integracoes", nome: "Integrações", icone: "🔗", permissao: "integracoes.visualizar" },
];

export function Sidebar({ permissoes, empresa, perfil }: { permissoes: string[]; empresa: string; perfil: string }) {
  const pathname = usePathname();
  return (
    <aside className="flex w-64 shrink-0 flex-col bg-slate-900 text-slate-200">
      <div className="border-b border-slate-800 px-5 py-5">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500 text-lg font-black text-white">C</span>
          <div>
            <p className="text-base font-bold leading-tight text-white">CDS Gráfica</p>
            <p className="text-[11px] text-slate-400">ERP vertical • v1.0</p>
          </div>
        </div>
        <p className="mt-3 truncate text-xs text-slate-400" title={empresa}>
          {empresa}
        </p>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
        {MENU.filter((m) => permissoes.includes(m.permissao)).map((m) => {
          const ativo = m.href === "/" ? pathname === "/" : pathname.startsWith(m.href);
          return (
            <Link
              key={m.href}
              href={m.href}
              prefetch={false}
              onClick={(evento) => {
                if (m.href !== "/pdv") return;
                if (typeof window === "undefined" || typeof window.cdsDesktop?.abrirPdv !== "function") return;
                evento.preventDefault();
                void window.cdsDesktop.abrirPdv();
              }}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${ativo ? "bg-indigo-600 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}
            >
              <span className="w-5 text-center text-base">{m.icone}</span>
              <span>{m.nome}</span>
            </Link>
          );
        })}
        {perfil === "super_admin" && (
          <Link
            href="/configuracoes-avancadas"
            prefetch={false}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${pathname.startsWith("/configuracoes-avancadas") ? "bg-indigo-600 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"}`}
          >
            <span className="w-5 text-center text-base">▣</span>
            <span>Centro de Configurações</span>
          </Link>
        )}
      </nav>
    </aside>
  );
}
