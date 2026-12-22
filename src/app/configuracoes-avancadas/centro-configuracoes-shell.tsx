"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

const CATEGORIAS = [
  { id: "empresa", titulo: "Empresa", detalhe: "Cadastro e preferências" },
  { id: "fiscal", titulo: "Plataforma Fiscal", detalhe: "NF-e, NFC-e, NFS-e e segurança" },
] as const;

function normalizarBusca(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR").trim();
}

export function CentroConfiguracoesShell({
  empresa,
  cnpj,
  painelExecutivo,
  empresaPane,
  fiscalPane,
  categoriaInicial = "empresa",
}: {
  empresa: string;
  cnpj: string;
  painelExecutivo: ReactNode;
  empresaPane: ReactNode;
  fiscalPane: ReactNode;
  categoriaInicial?: (typeof CATEGORIAS)[number]["id"];
}) {
  const inicial = CATEGORIAS.some((item) => item.id === categoriaInicial) ? categoriaInicial : "empresa";
  const [categoriaAtiva, setCategoriaAtiva] = useState<(typeof CATEGORIAS)[number]["id"]>(inicial);
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState(0);

  function pesquisar(value: string) {
    setBusca(value);
    const consulta = normalizarBusca(value);
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-config-card]"));
    const categoriasComResultado = new Set<string>();
    let encontrados = 0;

    for (const card of cards) {
      const texto = normalizarBusca(`${card.dataset.search ?? ""} ${card.textContent ?? ""}`);
      const corresponde = !consulta || texto.includes(consulta);
      card.hidden = !corresponde;
      if (corresponde) {
        encontrados += 1;
        const categoria = card.closest<HTMLElement>("[data-config-pane]")?.dataset.configPane;
        if (categoria) categoriasComResultado.add(categoria);
      }
    }

    setResultados(encontrados);
    if (consulta) {
      const primeiraCategoria = CATEGORIAS.find((item) => categoriasComResultado.has(item.id));
      if (primeiraCategoria) setCategoriaAtiva(primeiraCategoria.id);
    }
  }

  return (
    <div className="space-y-5">
      <header className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-900 p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">Centro de Configurações</p>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg border border-white/20 bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100"
          >
            Voltar para o ERP
          </Link>
        </div>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Configurações oficiais da empresa</h1>
            <p className="mt-1 text-sm text-slate-200">Cadastro central e plataforma fiscal da CDS Gráfica.</p>
          </div>
          <div className="rounded-lg border border-white/15 bg-white/10 px-4 py-2 text-sm">
            <p className="font-semibold">{empresa || "Empresa"}</p>
            <p className="text-slate-200">CNPJ {cnpj || "—"}</p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-[minmax(240px,1fr)_auto] md:items-center">
          <label className="relative block">
            <span className="sr-only">Pesquisar configuração</span>
            <span aria-hidden="true" className="pointer-events-none absolute left-3 top-2.5 text-slate-400">⌕</span>
            <input
              type="search"
              value={busca}
              onChange={(event) => pesquisar(event.target.value)}
              placeholder="Pesquisar configuração..."
              className="w-full rounded-lg border border-white/20 bg-white px-9 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </label>
          <p aria-live="polite" className="text-xs text-slate-200">
            {busca ? `${resultados} cartão(ões) correspondente(s)` : "Busca por campo ou assunto"}
          </p>
        </div>
      </header>

      <section aria-label="Painel executivo da empresa">{painelExecutivo}</section>

      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="h-fit rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Navegação</p>
          <nav aria-label="Categorias de configuração" className="space-y-1">
            {CATEGORIAS.map((categoria) => (
              <button
                key={categoria.id}
                type="button"
                aria-current={categoriaAtiva === categoria.id ? "page" : undefined}
                onClick={() => setCategoriaAtiva(categoria.id)}
                className={`w-full rounded-lg px-3 py-2.5 text-left transition ${
                  categoriaAtiva === categoria.id
                    ? "bg-indigo-50 text-indigo-800 ring-1 ring-inset ring-indigo-100"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="block text-sm font-semibold">{categoria.titulo}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{categoria.detalhe}</span>
              </button>
            ))}
          </nav>
          <p className="mt-4 border-t border-slate-100 px-3 pt-3 text-xs leading-5 text-slate-500">
            Acesso restrito ao Super Administrador com reautenticação recente.
          </p>
        </aside>

        <main className="min-w-0 space-y-4">
          {busca && resultados === 0 && (
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Nenhuma configuração corresponde à busca.
            </p>
          )}
          <section data-config-pane="empresa" hidden={categoriaAtiva !== "empresa"} className="space-y-4">
            {empresaPane}
          </section>
          <section data-config-pane="fiscal" hidden={categoriaAtiva !== "fiscal"} className="space-y-4">
            {fiscalPane}
          </section>
        </main>
      </div>
    </div>
  );
}
