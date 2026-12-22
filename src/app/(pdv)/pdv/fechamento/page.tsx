import Link from "next/link";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { CaixaFechamento } from "@/components/caixa-fechamento";
import { carregarResumoFechamentoCaixa } from "@/lib/caixa-fechamento-ui-db";

export const dynamic = "force-dynamic";

function parseId(valor: string | string[] | undefined): number | null {
  const bruto = Array.isArray(valor) ? valor[0] : valor;
  if (!bruto || !/^\d+$/.test(bruto)) return null;
  const id = Number(bruto);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export default async function FechamentoCaixaPage({
  searchParams,
}: {
  searchParams: Promise<{ terminalId?: string; caixaSessaoId?: string }>;
}) {
  const sessaoAuth = await exigirPermissao("pdv.visualizar");
  const params = await searchParams;
  const terminalId = parseId(params.terminalId);
  const caixaSessaoId = parseId(params.caixaSessaoId);

  if (!terminalId || !caixaSessaoId) {
    return (
      <div className="m-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Fechamento de Caixa</h1>
        <p className="mt-2 text-sm text-slate-600">
          Selecione o terminal e a sessão de caixa no PDV para abrir a conferência.
        </p>
        <Link href="/pdv" className="mt-4 inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
          Voltar ao PDV
        </Link>
      </div>
    );
  }

  const resumo = await carregarResumoFechamentoCaixa({
    empresaId: sessaoAuth.empresa.id,
    terminalId,
    caixaSessaoId,
  });

  if (!resumo) {
    return (
      <div className="m-6 rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-xl font-bold text-slate-900">Fechamento de Caixa</h1>
        <p className="mt-2 text-sm text-amber-950">
          A sessão de caixa informada não foi encontrada para este terminal.
        </p>
        <Link href="/pdv" className="mt-4 inline-flex rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
          Voltar ao PDV
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 p-6">
      <CaixaFechamento
        resumo={resumo}
        podeFechar={temPermissao(sessaoAuth, "caixa.fechar")}
        podeAutorizarDivergencia={temPermissao(sessaoAuth, "caixa.autorizar_divergencia")}
      />
    </div>
  );
}
