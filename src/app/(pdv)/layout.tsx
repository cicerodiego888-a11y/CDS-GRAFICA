import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSessao, temPermissao } from "@/lib/auth";
import { garantirDadosIniciais } from "@/db/seed";

export const dynamic = "force-dynamic";

export default async function PdvShellLayout({ children }: { children: ReactNode }) {
  await garantirDadosIniciais();
  const sessao = await getSessao();
  if (!sessao) redirect("/login");
  if (!temPermissao(sessao, "pdv.visualizar")) redirect("/");

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="border-b border-slate-200 bg-white px-6 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">CDS Gráfica</p>
        <h1 className="text-lg font-bold text-slate-900">PDV</h1>
        <p className="text-xs text-slate-500">{sessao.usuario.nome}</p>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
