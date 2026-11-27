import { redirect } from "next/navigation";
import { getSessao } from "@/lib/auth";
import { garantirDadosIniciais } from "@/db/seed";
import { entrarAction } from "./actions";
import { btn, input, label } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  await garantirDadosIniciais();
  const s = await getSessao();
  if (s) redirect("/");
  const { erro } = await searchParams;

  return (
    <div className="flex min-h-screen">
      <div className="hidden w-1/2 flex-col justify-between bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-800 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500 text-2xl font-black">C</span>
          <div>
            <p className="text-xl font-bold">CDS Gráfica</p>
            <p className="text-xs text-indigo-200">Plataforma Inteligente de Gestão para Gráficas e Comunicação Visual</p>
          </div>
        </div>
        <div className="space-y-6">
          <h2 className="text-4xl font-bold leading-tight">Do primeiro contato à emissão fiscal, em um único fluxo.</h2>
          <ul className="grid grid-cols-2 gap-3 text-sm text-indigo-100">
            {["Orçamentos com link de aprovação", "Motor de precificação por m², faixa e composição", "Produção em Kanban com histórico por etapa", "Artes versionadas e aprovação independente", "Financeiro: receber, pagar e caixa", "NF-e e NFS-e com motores próprios", "Estoque, ficha técnica e compras", "API de integração com CDS Sistemas"].map((t) => (
              <li key={t} className="flex items-start gap-2 rounded-lg bg-white/5 px-3 py-2">
                <span className="text-emerald-300">✓</span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-indigo-300">Produto independente • Operação em rede local • Multiempresa</p>
      </div>
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold text-slate-900">Acessar o sistema</h1>
          <p className="mt-1 text-sm text-slate-500">Informe suas credenciais para continuar.</p>
          {erro && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}
          <form action={entrarAction} className="mt-6 space-y-4">
            <div>
              <label className={label}>E-mail</label>
              <input name="email" type="email" required defaultValue="admin@cdsgrafica.com.br" className={input} />
            </div>
            <div>
              <label className={label}>Senha</label>
              <input name="senha" type="password" required defaultValue="admin123" className={input} />
            </div>
            <button className={`${btn.primary} w-full`}>Entrar</button>
          </form>
          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            <p className="font-semibold text-slate-700">Usuários de demonstração (senha: admin123)</p>
            <ul className="mt-2 space-y-1">
              <li>admin@cdsgrafica.com.br — Administrador</li>
              <li>comercial@cdsgrafica.com.br — Comercial</li>
              <li>producao@cdsgrafica.com.br — Produção</li>
              <li>financeiro@cdsgrafica.com.br — Financeiro</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
