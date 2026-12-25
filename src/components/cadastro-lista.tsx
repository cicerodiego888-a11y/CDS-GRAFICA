import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, btn } from "@/components/ui";
import {
  CADASTRO_TAMANHOS_PAGINA,
  hrefCadastro,
  numerosPaginaCadastro,
} from "@/lib/cadastro-paginacao";

const cadastroCampo = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200";
export const cadastroBusca = `${cadastroCampo} min-w-[16rem] max-w-md flex-1`;
export const cadastroSelect = `${cadastroCampo} min-w-[10rem]`;

export function CadastroFiltros({ children }: { children: ReactNode }) {
  return (
    <form className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      {children}
    </form>
  );
}

export function CadastroTabelaSecao({
  children,
  rodape,
}: {
  children: ReactNode;
  rodape?: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {children}
      {rodape ? <div className="border-t border-slate-100 px-5 py-3">{rodape}</div> : null}
    </section>
  );
}

export function SituacaoCadastro({ ativo }: { ativo: boolean }) {
  return (
    <Badge cor={ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>
      {ativo ? "Ativo" : "Inativo"}
    </Badge>
  );
}

export function AcoesCadastro({ href, podeEditar }: { href: string; podeEditar: boolean }) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Link
        href={href}
        title="Visualizar"
        aria-label="Visualizar"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </Link>
      {podeEditar ? (
        <Link
          href={href}
          title="Editar"
          aria-label="Editar"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </Link>
      ) : null}
    </div>
  );
}

export function CadastroPaginacao({
  basePath,
  pagina,
  totalPaginas,
  porPagina,
  primeiro,
  ultimo,
  totalNavegavel,
  totalEmpresaTexto,
  filtros,
}: {
  basePath: string;
  pagina: number;
  totalPaginas: number;
  porPagina: number;
  primeiro: number;
  ultimo: number;
  totalNavegavel: number;
  totalEmpresaTexto: string;
  filtros: Record<string, string | undefined>;
}) {
  const hrefPagina = (destino: number) => hrefCadastro(basePath, { ...filtros, pagina: destino, porPagina });
  const paginas = numerosPaginaCadastro(pagina, totalPaginas);

  return (
    <div className="flex flex-col gap-3 text-sm text-slate-600">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {totalNavegavel === 0
            ? "Nenhum registro nesta consulta."
            : `Exibindo ${primeiro}–${ultimo} de ${totalNavegavel} registro(s). ${totalEmpresaTexto}`}
        </p>
        <form className="flex flex-wrap items-center gap-2">
          {Object.entries(filtros).map(([nome, valor]) => (
            valor ? <input key={nome} type="hidden" name={nome} value={valor} /> : null
          ))}
          <input type="hidden" name="pagina" value="1" />
          <label className="text-xs text-slate-500" htmlFor="porPagina">Itens por página</label>
          <select id="porPagina" name="porPagina" defaultValue={String(porPagina)} className={cadastroSelect}>
            {CADASTRO_TAMANHOS_PAGINA.map((tamanho) => (
              <option key={tamanho} value={tamanho}>{tamanho}</option>
            ))}
          </select>
          <button className={btn.small}>Aplicar</button>
        </form>
      </div>
      <nav aria-label="Paginação da listagem" className="flex flex-wrap items-center justify-end gap-1">
        {pagina > 1 ? (
          <Link href={hrefPagina(pagina - 1)} className={btn.small}>Anterior</Link>
        ) : (
          <span className={`${btn.small} pointer-events-none opacity-50`}>Anterior</span>
        )}
        <span className="px-2 text-xs text-slate-500">Página {pagina} de {totalPaginas}</span>
        {paginas.map((item, indice) => (
          item === "ellipsis" ? (
            <span key={`e-${indice}`} className="px-1 text-xs text-slate-400">…</span>
          ) : item === pagina ? (
            <span key={item} className="inline-flex h-7 min-w-7 items-center justify-center rounded-md bg-indigo-600 px-2 text-xs font-semibold text-white">
              {item}
            </span>
          ) : (
            <Link key={item} href={hrefPagina(item)} className={btn.small}>{item}</Link>
          )
        ))}
        {pagina < totalPaginas ? (
          <Link href={hrefPagina(pagina + 1)} className={btn.small}>Próxima</Link>
        ) : (
          <span className={`${btn.small} pointer-events-none opacity-50`}>Próxima</span>
        )}
      </nav>
    </div>
  );
}
