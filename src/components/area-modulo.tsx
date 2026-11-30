import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Card, btn } from "@/components/ui";

export type RecursoArea = {
  titulo: string;
  descricao: string;
  status: "disponivel" | "parcial" | "pendente";
  href?: string;
  acao?: string;
};

const STATUS_COR: Record<RecursoArea["status"], string> = {
  disponivel: "bg-emerald-100 text-emerald-800",
  parcial: "bg-amber-100 text-amber-800",
  pendente: "bg-slate-200 text-slate-700",
};

const STATUS_NOME: Record<RecursoArea["status"], string> = {
  disponivel: "Disponível",
  parcial: "Parcial",
  pendente: "Pendente",
};

export function AreaIntro({
  finalidade,
  fronteiras,
}: {
  finalidade: string;
  fronteiras: string[];
}) {
  return (
    <Card titulo="Finalidade desta área" className="mb-6">
      <p className="text-sm leading-relaxed text-slate-700">{finalidade}</p>
      <ul className="mt-4 space-y-1.5">
        {fronteiras.map((item) => (
          <li key={item} className="flex gap-2 text-sm text-slate-600">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function AreaRecursos({ recursos }: { recursos: RecursoArea[] }) {
  return (
    <Card titulo="Recursos">
      <ul className="divide-y divide-slate-100">
        {recursos.map((recurso) => (
          <li key={recurso.titulo} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-900">{recurso.titulo}</p>
                <Badge cor={STATUS_COR[recurso.status]}>{STATUS_NOME[recurso.status]}</Badge>
              </div>
              <p className="mt-1 text-sm text-slate-600">{recurso.descricao}</p>
            </div>
            {recurso.href && recurso.status !== "pendente" ? (
              <Link href={recurso.href} className={btn.smallPrimary}>{recurso.acao ?? "Abrir"}</Link>
            ) : recurso.status === "pendente" ? (
              <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Aguardando sprint</span>
            ) : (
              <span className="text-xs font-medium uppercase tracking-wide text-emerald-700">Nesta página</span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function AreaResumo({ children }: { children: ReactNode }) {
  return <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}
